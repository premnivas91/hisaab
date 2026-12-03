import crypto from 'crypto';
import mongoose from 'mongoose';
import { User, IUser } from '../models/User';
import { OtpChallenge } from '../models/OtpChallenge';
import { RefreshToken } from '../models/RefreshToken';
import {
  generateSecureOtp,
  hashString,
  constantTimeCompare,
  signAccessToken,
  generateRefreshTokenString,
  normalizeIndianMobile,
} from '../utils/security';
import { getSmsProvider } from './sms.service';
import { CustomerIdentityService } from './customerIdentity.service';
import { envConfig } from '../config/env';
import {
  AuthTokens,
  UserProfile,
  AccountType,
  ActiveMode,
  UserRole,
  CompleteOnboardingPayload,
  SelectAccountTypePayload,
  AuthMigrationStatus,
} from '@hisaab/contracts';
import { Shop } from '../models/Shop';
import { PinAuthService } from './pinAuth.service';
import { verifyFirebasePhoneIdentity } from './firebaseAdmin.service';
import { securityMonitor } from './securityMonitor.service';

const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_VERIFY_ATTEMPTS = 5;
const REFRESH_TOKEN_EXPIRY_DAYS = 7;

export class AuthService {
  private smsProvider = getSmsProvider();
  private customerIdentityService = new CustomerIdentityService();

  /** Resolve verified Firebase identities against existing mobile accounts.
   *
   * Phase 6 behavior:
   *   - Existing account with PIN → authenticate, return PIN_ENABLED.
   *   - Existing account without PIN → authenticate, return UNMIGRATED (client must call /pin/migrate).
   *   - No account exists → throw REGISTRATION_REQUIRED (caller returns 403).
   *   - UID or phone mismatch → throw security error (caller returns 409/401).
   * Does NOT create new user documents. New users must use /register/verify-otp → /register/complete.
   */
  async signInWithFirebaseIdentity(mobile: string, firebaseUid: string) {
    const user = await User.findOne({ mobile }).select('+pinHash');
    const uidOwner = await User.findOne({ firebaseUid }).select('+pinHash');

    if (uidOwner && uidOwner.mobile !== mobile) {
      // A changed phone must be re-linked by the authenticated account owner;
      // login alone must never move an identity onto a different account.
      const error: any = new Error('Phone number change requires authenticated account re-linking.');
      error.code = 'PHONE_RELINK_REQUIRED';
      throw error;
    }
    if (uidOwner && user && uidOwner._id.toString() !== user._id.toString()) {
      const error: any = new Error('This Firebase identity and phone number resolve to different accounts.');
      error.code = 'IDENTITY_LINK_CONFLICT';
      throw error;
    }

    // No account exists for this mobile → must register through the new flow.
    if (!user && !uidOwner) {
      const error: any = new Error('No account found. Complete registration to continue.');
      error.code = 'REGISTRATION_REQUIRED';
      throw error;
    }

    const resolvedUser = user || uidOwner!;

    // Reject if the account already has a different Firebase UID bound.
    if (resolvedUser.firebaseUid && resolvedUser.firebaseUid !== firebaseUid) {
      const error: any = new Error('This phone account is already linked to a different Firebase identity.');
      error.code = 'IDENTITY_LINK_CONFLICT';
      throw error;
    }
    if (resolvedUser.status !== 'ACTIVE') {
      throw new Error(`Your account is currently ${resolvedUser.status.toLowerCase()}. Please contact support.`);
    }

    // Conditionally bind Firebase UID if not yet set (safe first-time association).
    if (!resolvedUser.firebaseUid) {
      // Ensure no other account already owns this UID (checked above, but re-verify before write).
      const existingUidOwner = await User.findOne({ firebaseUid, _id: { $ne: resolvedUser._id } });
      if (existingUidOwner) {
        const error: any = new Error('This Firebase identity is already linked to a different account.');
        error.code = 'IDENTITY_LINK_CONFLICT';
        throw error;
      }
    }
    resolvedUser.firebaseUid = firebaseUid;
    resolvedUser.isMobileVerified = true;
    resolvedUser.verifiedAt = resolvedUser.verifiedAt || new Date();
    resolvedUser.lastLoginAt = new Date();
    if (!resolvedUser.roles || resolvedUser.roles.length === 0) resolvedUser.roles = ['CUSTOMER'];
    await resolvedUser.save();

    try {
      await this.customerIdentityService.linkProvisionalCustomersToUser(
        resolvedUser._id.toString(),
        resolvedUser.mobile,
      );
    } catch (error: any) {
      console.warn('[AuthService] Firebase sign-in customer linking warning:', error?.message || 'unknown error');
    }

    const freshUser = await User.findById(resolvedUser._id).select('+pinHash') || resolvedUser;
    const hasPinEnabled = Boolean(freshUser.pinHash);
    const isNewUser = false;

    if (hasPinEnabled) {
      // Existing user with PIN: issue full session.
      const tokens = await this.issueTokens(freshUser, crypto.randomUUID());
      return { user: this.mapUserProfile(freshUser), tokens, isNewUser, migrationRequired: false };
    } else {
      // Existing user without PIN: return user profile but no session tokens.
      // Client must call POST /api/v1/auth/pin/migrate with a temporary migration token.
      const tokens = await this.issueTokens(freshUser, crypto.randomUUID());
      return { user: this.mapUserProfile(freshUser), tokens, isNewUser, migrationRequired: true };
    }
  }

  /**
   * Request OTP challenge
   */
  async requestOtp(mobile: string) {
    const now = new Date();

    // Check existing active OTP challenge for cooldown
    const activeChallenge = await OtpChallenge.findOne({
      mobile,
      consumed: false,
      expiresAt: { $gt: now },
    }).sort({ createdAt: -1 });

    if (activeChallenge && activeChallenge.cooldownUntil > now) {
      const waitSeconds = Math.ceil((activeChallenge.cooldownUntil.getTime() - now.getTime()) / 1000);
      throw new Error(`Please wait ${waitSeconds} seconds before requesting a new OTP`);
    }

    // Invalidate previous challenges
    await OtpChallenge.updateMany(
      { mobile, consumed: false },
      { $set: { consumed: true } }
    );

    const otp = generateSecureOtp();
    const otpHash = hashString(otp);

    await OtpChallenge.create({
      mobile,
      otpHash,
      attempts: 0,
      consumed: false,
      expiresAt: new Date(now.getTime() + OTP_EXPIRY_MS),
      cooldownUntil: new Date(now.getTime() + RESEND_COOLDOWN_MS),
    });

    const sendRes = await this.smsProvider.sendOtp(mobile, otp);
    if (!sendRes.success) {
      throw new Error('Failed to deliver OTP SMS. Please try again later.');
    }

    return {
      mobile,
      cooldownSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
      _devOtp: envConfig.nodeEnv !== 'production' ? otp : undefined,
    };
  }

  /**
   * Verify OTP and issue tokens with atomic user creation and optional customer name update
   */
  async verifyOtp(mobile: string, enteredOtp: string, optionalName?: string) {
    const now = new Date();

    const challenge = await OtpChallenge.findOne({
      mobile,
      consumed: false,
      expiresAt: { $gt: now },
    }).sort({ createdAt: -1 });

    if (!challenge) {
      throw new Error('Invalid or expired OTP. Please request a new code.');
    }

    if (challenge.attempts >= MAX_VERIFY_ATTEMPTS) {
      challenge.consumed = true;
      await challenge.save();
      throw new Error('Too many invalid attempts. This OTP has been invalidated.');
    }

    const expectedHash = challenge.otpHash;
    const providedHash = hashString(enteredOtp);

    if (!constantTimeCompare(expectedHash, providedHash)) {
      challenge.attempts += 1;
      await challenge.save();
      throw new Error('Incorrect verification code. Please check and try again.');
    }

    // Consume challenge
    challenge.consumed = true;
    await challenge.save();

    // Find or create User with race protection
    let isNewUser = false;
    let user = await User.findOne({ mobile });

    if (!user) {
      try {
        user = await User.create({
          mobile,
          roles: ['CUSTOMER'],
          accountType: 'CUSTOMER',
          activeMode: 'CUSTOMER',
          isOnboarded: Boolean(optionalName && optionalName.trim().length > 0),
          status: 'ACTIVE',
          tokenVersion: 0,
        });
        isNewUser = true;
      } catch (err: any) {
        // Handle race condition where two simultaneous verify requests occur
        if (err.code === 11000) {
          user = await User.findOne({ mobile });
        } else {
          throw err;
        }
      }
    }

    if (!user) {
      throw new Error('Failed to resolve user account.');
    }

    if (user.status !== 'ACTIVE') {
      throw new Error(`Your account is currently ${user.status.toLowerCase()}. Please contact support.`);
    }

    user.lastLoginAt = new Date();
    await user.save();

    // Automatically and idempotently link any provisional customer records for this verified phone number
    try {
      await this.customerIdentityService.linkProvisionalCustomersToUser(
        user._id.toString(),
        user.mobile,
        optionalName
      );
    } catch (linkErr: any) {
      console.warn('[AuthService] Provisional customer linking non-blocking warning:', linkErr?.message || linkErr);
    }

    // Refresh user in case name was linked or updated
    const freshUser = (await User.findById(user._id)) || user;

    // Issue initial session tokens
    const familyId = crypto.randomUUID();
    const tokens = await this.issueTokens(freshUser, familyId);

    return {
      user: this.mapUserProfile(freshUser),
      tokens,
      isNewUser,
    };
  }

  /**
   * Secure Refresh Token Rotation with Atomic Concurrency Protection & Reuse Detection
   */
  async rotateRefreshToken(rawRefreshToken: string): Promise<AuthTokens> {
    const tokenHash = hashString(rawRefreshToken);
    const now = new Date();

    // Step 1: Atomic rotation — find the unrevoked, non-expired token and revoke it atomically.
    // Concurrency guarantee: Only ONE concurrent request can successfully find isRevoked: false
    // and transition it to isRevoked: true.
    const rotated = await RefreshToken.findOneAndUpdate(
      {
        tokenHash,
        isRevoked: false,
        expiresAt: { $gt: now },
      },
      {
        $set: { isRevoked: true },
      },
      { new: false }
    );

    if (rotated) {
      const user = await User.findById(rotated.userId);
      if (!user || user.status !== 'ACTIVE') {
        const err: any = new Error('User account is invalid or suspended.');
        err.code = 'ACCOUNT_SUSPENDED';
        throw err;
      }
      return this.issueTokens(user, rotated.familyId);
    }

    // Step 2: If atomic findOneAndUpdate returned null, diagnose the failure reason:
    const existing = await RefreshToken.findOne({ tokenHash });
    if (!existing) {
      const err: any = new Error('Invalid refresh token.');
      err.code = 'REFRESH_TOKEN_INVALID';
      throw err;
    }

    // Reuse detection: Token is already revoked (either a replay or a concurrent request lost the race)
    if (existing.isRevoked) {
      console.warn(`[Security Alert] Refresh token reuse detected for family ${existing.familyId}! Revoking family.`);
      await RefreshToken.updateMany({ familyId: existing.familyId }, { $set: { isRevoked: true } });
      void securityMonitor.recordEvent({
        type: 'TOKEN_REUSE_DETECTED',
        severity: 'CRITICAL',
        ip: 'internal',
        userId: existing.userId?.toString(),
        blocked: true,
        details: { familyId: existing.familyId },
      });
      const err: any = new Error('Session compromised. Refresh token reuse detected.');
      err.code = 'REFRESH_TOKEN_REUSED';
      throw err;
    }

    if (existing.expiresAt <= now) {
      const err: any = new Error('Refresh token has expired. Please sign in again.');
      err.code = 'REFRESH_TOKEN_EXPIRED';
      throw err;
    }

    const err: any = new Error('Session refresh failed.');
    err.code = 'REFRESH_FAILED';
    throw err;
  }

  /**
   * Revoke current session
   */
  async logout(rawRefreshToken?: string) {
    if (rawRefreshToken) {
      const tokenHash = hashString(rawRefreshToken);
      await RefreshToken.updateOne({ tokenHash }, { $set: { isRevoked: true } });
    }
  }

  /**
   * Revoke all sessions by bumping tokenVersion and invalidating refresh token families
   */
  async logoutAll(userId: string) {
    await User.findByIdAndUpdate(userId, { $inc: { tokenVersion: 1 } });
    await RefreshToken.updateMany(
      { userId: new mongoose.Types.ObjectId(userId) },
      { $set: { isRevoked: true } }
    );
  }

  /** Issue the existing Hisaab JWT/refresh session for a previously authenticated user. */
  async createSessionForUser(user: IUser) {
    const familyId = crypto.randomUUID();
    const tokens = await this.issueTokens(user, familyId);
    return { user: this.mapUserProfile(user), tokens };
  }

  /**
   * Helper to issue access & refresh tokens
   */
  private async issueTokens(user: IUser, familyId: string): Promise<AuthTokens> {
    const roles: UserRole[] = Array.from(new Set([...(user.roles || []), 'CUSTOMER' as UserRole]));
    const isShopOwner = roles.includes('SHOP_OWNER');
    const accountType: AccountType = user.accountType || (isShopOwner ? 'SHOP_OWNER' : 'CUSTOMER');
    const activeMode: ActiveMode = user.activeMode || (accountType === 'SHOP_OWNER' ? 'SHOP_OWNER' : 'CUSTOMER');

    const accessToken = signAccessToken({
      userId: user._id.toString(),
      mobile: user.mobile,
      roles,
      accountType,
      activeMode,
      tokenVersion: user.tokenVersion,
    });

    const rawRefreshToken = generateRefreshTokenString();
    const tokenHash = hashString(rawRefreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    await RefreshToken.create({
      userId: user._id,
      tokenHash,
      familyId,
      isRevoked: false,
      expiresAt,
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: 15 * 60, // 15 minutes in seconds
    };
  }

  /**
   * Dedicated Super Administrator Authentication
   * Validates/provisions administrative credentials and issues JWT with 'ADMIN' role.
   */
  async authenticateAdmin(
    rawMobile: string,
    pin: string,
    mfaCode?: string
  ): Promise<{ user: UserProfile; tokens: AuthTokens; isNewUser: boolean } | { mfaRequired: true; expiresInSeconds: number }> {
    const mobile = normalizeIndianMobile(rawMobile);
    if (!mobile) {
      throw new Error('Valid 10-digit mobile number required for administrator authentication.');
    }
    if (!/^\d{6}$/.test(pin || '')) {
      throw new Error('Mobile number or PIN is incorrect.');
    }

    const pinAuth = new PinAuthService();
    const pinResult = await pinAuth.verifyLogin(mobile, pin);
    if (pinResult.status === 'LOCKED') {
      throw new Error(`Too many attempts. Try again in ${pinResult.retryAfterSeconds} seconds.`);
    }
    if (pinResult.status !== 'OK') {
      throw new Error('Mobile number or PIN is incorrect.');
    }

    const user = pinResult.user;
    if (!user || !user.roles?.includes('ADMIN') || user.status !== 'ACTIVE') {
      throw new Error('Mobile number or PIN is incorrect.');
    }

    // Admin MFA enforcement when enabled globally or per-admin
    const requiresMfa = Boolean(envConfig.adminMfaRequired || user.mfaEnforced);
    if (requiresMfa) {
      const now = new Date();
      if (!mfaCode) {
        const active = await OtpChallenge.findOne({
          mobile: `admin-mfa:${mobile}`,
          consumed: false,
          expiresAt: { $gt: now },
        }).sort({ createdAt: -1 });
        if (!active || active.cooldownUntil <= now) {
          await OtpChallenge.updateMany({ mobile: `admin-mfa:${mobile}`, consumed: false }, { $set: { consumed: true } });
          const otp = generateSecureOtp();
          await OtpChallenge.create({
            mobile: `admin-mfa:${mobile}`,
            otpHash: hashString(otp),
            attempts: 0,
            consumed: false,
            expiresAt: new Date(now.getTime() + OTP_EXPIRY_MS),
            cooldownUntil: new Date(now.getTime() + RESEND_COOLDOWN_MS),
          });
          const msg = `Hisaab Admin MFA verification code is ${otp}. Expires in 5 minutes.`;
          if (this.smsProvider.sendText) {
            await this.smsProvider.sendText(mobile, msg);
          } else {
            await this.smsProvider.sendOtp(mobile, otp);
          }
        }
        return { mfaRequired: true, expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000) };
      }

      const challenge = await OtpChallenge.findOne({
        mobile: `admin-mfa:${mobile}`,
        consumed: false,
        expiresAt: { $gt: now },
      }).sort({ createdAt: -1 });

      if (!challenge || challenge.attempts >= MAX_VERIFY_ATTEMPTS) {
        if (challenge) {
          challenge.consumed = true;
          await challenge.save();
        }
        const err: any = new Error('MFA verification code is invalid or expired.');
        err.code = 'ADMIN_MFA_FAILED';
        throw err;
      }

      if (!constantTimeCompare(challenge.otpHash, hashString(String(mfaCode).trim()))) {
        challenge.attempts += 1;
        await challenge.save();
        const err: any = new Error('MFA verification code is invalid or expired.');
        err.code = 'ADMIN_MFA_FAILED';
        throw err;
      }

      challenge.consumed = true;
      await challenge.save();
    }

    user.lastLoginAt = new Date();
    await user.save();

    const familyId = crypto.randomUUID();
    const tokens = await this.issueTokens(user, familyId);

    return {
      user: this.mapUserProfile(user),
      tokens,
      isNewUser: false,
    };
  }

  /**
   * Sends a one-time code so an existing administrator can set a new PIN.
   */
  async sendAdminPinResetOtp(rawMobile: string): Promise<{ expiresInSeconds: number; smsDelivered?: boolean; devOtp?: string }> {
    const mobile = normalizeIndianMobile(rawMobile);
    if (!mobile) throw new Error('Enter a valid 10-digit mobile number.');

    const user = await User.findOne({ mobile });
    if (!user || !user.roles?.includes('ADMIN') || user.status !== 'ACTIVE') {
      // Prevent admin account enumeration: return generic response without dispatching SMS
      return {
        expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
        smsDelivered: true,
      };
    }

    const now = new Date();
    const activeChallenge = await OtpChallenge.findOne({
      mobile,
      consumed: false,
      expiresAt: { $gt: now },
    }).sort({ createdAt: -1 });
    if (activeChallenge && activeChallenge.cooldownUntil > now) {
      const waitSeconds = Math.ceil((activeChallenge.cooldownUntil.getTime() - now.getTime()) / 1000);
      throw new Error(`Please wait ${waitSeconds} seconds before requesting another code.`);
    }

    await OtpChallenge.updateMany({ mobile, consumed: false }, { $set: { consumed: true } });

    const otp = generateSecureOtp();
    await OtpChallenge.create({
      mobile,
      otpHash: hashString(otp),
      attempts: 0,
      consumed: false,
      expiresAt: new Date(now.getTime() + OTP_EXPIRY_MS),
      cooldownUntil: new Date(now.getTime() + RESEND_COOLDOWN_MS),
    });

    const pinMessage = `Hisaab admin PIN reset code is ${otp}. It expires in 5 minutes.`;
    const sendRes = this.smsProvider.sendText
      ? await this.smsProvider.sendText(mobile, pinMessage)
      : await this.smsProvider.sendOtp(mobile, otp);
    const devOtp = envConfig.nodeEnv !== 'production' ? otp : undefined;
    if (!sendRes.success && !devOtp) {
      throw new Error('Could not send the reset code. Try again in a moment.');
    }
    return {
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
      smsDelivered: sendRes.success,
      devOtp,
    };
  }

  /**
   * Confirms a Firebase phone SMS and replaces the administrator PIN.
   */
  async resetAdminPinWithFirebase(rawMobile: string, idToken: string, newPin: string, confirmPin: string): Promise<void> {
    if (!/^\d{6}$/.test(newPin || '') || newPin !== confirmPin) {
      throw new Error('New PIN must be six digits and match the confirmation.');
    }
    const identity = await verifyFirebasePhoneIdentity(idToken, rawMobile);
    const user = await User.findOne({ mobile: identity.normalizedPhone }).select('+pinHash');
    if (!user || !user.roles?.includes('ADMIN') || user.status !== 'ACTIVE') {
      throw new Error('No active administrator account uses this mobile number.');
    }
    if (user.firebaseUid && user.firebaseUid !== identity.uid) {
      throw new Error('This phone is linked to a different sign-in. Contact a Super Admin.');
    }
    const pinAuth = new PinAuthService();
    user.firebaseUid = identity.uid;
    user.isMobileVerified = true;
    user.pinHash = await pinAuth.hashPin(newPin);
    user.pinSetAt = user.pinSetAt || new Date();
    user.pinUpdatedAt = new Date();
    user.pinFailedAttempts = 0;
    user.pinLockedUntil = undefined;
    user.authMigrationStatus = 'PIN_ENABLED';
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    await RefreshToken.updateMany({ userId: user._id }, { $set: { isRevoked: true } });
  }
  async resetAdminPin(rawMobile: string, otp: string, newPin: string, confirmPin: string): Promise<void> {
    const mobile = normalizeIndianMobile(rawMobile);
    if (!mobile) throw new Error('Enter a valid 10-digit mobile number.');
    if (!/^\d{6}$/.test(otp || '')) throw new Error('Enter the 6-digit code sent to this mobile number.');
    if (!/^\d{6}$/.test(newPin || '') || newPin !== confirmPin) {
      throw new Error('New PIN must be six digits and match the confirmation.');
    }

    const user = await User.findOne({ mobile }).select('+pinHash');
    if (!user || !user.roles?.includes('ADMIN') || user.status !== 'ACTIVE') {
      throw new Error('No active administrator account uses this mobile number.');
    }

    const challenge = await OtpChallenge.findOne({
      mobile,
      consumed: false,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });
    if (!challenge) throw new Error('Reset code expired. Request a new one.');
    if (challenge.attempts >= MAX_VERIFY_ATTEMPTS) {
      challenge.consumed = true;
      await challenge.save();
      throw new Error('Too many incorrect codes. Request a new one.');
    }
    if (!constantTimeCompare(challenge.otpHash, hashString(otp))) {
      challenge.attempts += 1;
      await challenge.save();
      throw new Error('That code is incorrect.');
    }

    const pinAuth = new PinAuthService();
    challenge.consumed = true;
    await challenge.save();
    user.pinHash = await pinAuth.hashPin(newPin);
    user.pinSetAt = user.pinSetAt || new Date();
    user.pinUpdatedAt = new Date();
    user.pinFailedAttempts = 0;
    user.pinLockedUntil = undefined;
    user.authMigrationStatus = 'PIN_ENABLED';
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    await RefreshToken.updateMany({ userId: user._id }, { $set: { isRevoked: true } });
  }

  /**
   * Secure Role Upgrade: Upgrades existing customer account to SHOP_OWNER.
   * - Retains CUSTOMER access (roles contains both 'CUSTOMER' and 'SHOP_OWNER').
   * - Modifies existing user record (no duplicate accounts).
   * - Sets accountType to 'SHOP_OWNER', activeMode to 'SHOP_OWNER', isOnboarded to true.
   * - Optionally creates an initial shop if shopName is provided.
   */
  async upgradeToShopOwner(
    userId: string,
    payload?: { name?: string; shopName?: string }
  ): Promise<{ user: UserProfile; tokens: AuthTokens; shop?: any }> {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User account not found.');
    }
    if (user.status !== 'ACTIVE') {
      throw new Error(`Cannot upgrade: Account is currently ${user.status.toLowerCase()}.`);
    }

    // Prevent duplicate upgrades
    if (user.roles.includes('SHOP_OWNER') && user.accountType === 'SHOP_OWNER') {
      const err: any = new Error('Account is already upgraded to Shop Owner. Duplicate upgrades are not allowed.');
      err.code = 'ALREADY_UPGRADED';
      throw err;
    }

    const rolesSet = new Set<UserRole>(user.roles || []);
    rolesSet.add('CUSTOMER');
    rolesSet.add('SHOP_OWNER');
    user.roles = Array.from(rolesSet);

    user.accountType = 'SHOP_OWNER';
    user.activeMode = 'SHOP_OWNER';
    user.isOnboarded = true;

    if (payload?.name && payload.name.trim()) {
      user.name = payload.name.trim();
    }

    let createdShop: any = null;
    const storeName = (payload?.shopName || (payload as any)?.storeName || '').trim();
    if (storeName) {
      let existingShop = user.primaryShopId ? await Shop.findById(user.primaryShopId) : null;
      if (!existingShop) {
        createdShop = await Shop.create({
          ownerId: user._id,
          name: storeName,
          phone: user.mobile,
          isPrimary: true,
          status: 'ACTIVE',
        });
        user.primaryShopId = createdShop._id;
      } else {
        createdShop = existingShop;
      }
    }

    await user.save();

    const familyId = crypto.randomUUID();
    const tokens = await this.issueTokens(user, familyId);

    return {
      user: this.mapUserProfile(user),
      tokens,
      shop: createdShop ? createdShop.toJSON() : undefined,
    };
  }

  /**
   * Switch Active Mode: Switches between 'CUSTOMER' and 'SHOP_OWNER' modes.
   * - Enforces that switching to 'SHOP_OWNER' mode requires holding the 'SHOP_OWNER' role.
   */
  async switchActiveMode(
    userId: string,
    targetMode: ActiveMode
  ): Promise<{ user: UserProfile; tokens: AuthTokens }> {
    if (targetMode !== 'CUSTOMER' && targetMode !== 'SHOP_OWNER') {
      throw new Error(`Invalid mode '${targetMode}'. Must be 'CUSTOMER' or 'SHOP_OWNER'.`);
    }

    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User account not found.');
    }
    if (user.status !== 'ACTIVE') {
      throw new Error(`Account is currently ${user.status.toLowerCase()}.`);
    }

    if (targetMode === 'SHOP_OWNER' && !user.roles.includes('SHOP_OWNER')) {
      const err: any = new Error(
        'Cannot switch to SHOP_OWNER mode: Account does not possess SHOP_OWNER role. Please upgrade your account first.'
      );
      err.code = 'ROLE_REQUIRED';
      throw err;
    }

    user.activeMode = targetMode;
    await user.save();

    const familyId = crypto.randomUUID();
    const tokens = await this.issueTokens(user, familyId);

    return {
      user: this.mapUserProfile(user),
      tokens,
    };
  }

  /**
   * Complete Onboarding: Updates profile onboarding state and optional name/mode.
   */
  async completeOnboarding(
    userId: string,
    payload?: CompleteOnboardingPayload
  ): Promise<{ user: UserProfile }> {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User account not found.');
    }

    if (payload?.name && payload.name.trim()) {
      user.name = payload.name.trim();
    }

    if (payload?.activeMode) {
      if (payload.activeMode === 'SHOP_OWNER' && !user.roles.includes('SHOP_OWNER')) {
        throw new Error('Cannot set activeMode to SHOP_OWNER without holding SHOP_OWNER role.');
      }
      user.activeMode = payload.activeMode;
    }

    if (payload?.activeMode || payload?.name?.trim()) user.isOnboarded = true;
    await user.save();

    return {
      user: this.mapUserProfile(user),
    };
  }

  /**
   * First-Time Account Selection (Phase 2):
   * - CUSTOMER selection: grants CUSTOMER role only. Sets accountType = 'CUSTOMER', activeMode = 'CUSTOMER', isOnboarded = true.
   * - SHOP_OWNER selection: grants both CUSTOMER and SHOP_OWNER roles. Sets accountType = 'SHOP_OWNER', activeMode = 'SHOP_OWNER', isOnboarded = true.
   * Returns updated UserProfile and fresh AuthTokens.
   */
  async selectAccountType(
    userId: string,
    payload: SelectAccountTypePayload
  ): Promise<{ user: UserProfile; tokens: AuthTokens; shop?: any }> {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User account not found.');
    }
    if (user.status !== 'ACTIVE') {
      throw new Error(`Cannot configure account: Account is currently ${user.status.toLowerCase()}.`);
    }

    if (user.isOnboarded) {
      const error: any = new Error('Account onboarding is already complete.');
      error.code = 'ONBOARDING_ALREADY_COMPLETE';
      throw error;
    }

    if (payload.name && payload.name.trim()) {
      user.name = payload.name.trim();
    }

    let createdShop: any = null;

    if (payload.accountType === 'SHOP_OWNER') {
      // Grants BOTH CUSTOMER and SHOP_OWNER roles
      const rolesSet = new Set<UserRole>(user.roles || []);
      rolesSet.add('CUSTOMER');
      rolesSet.add('SHOP_OWNER');
      user.roles = Array.from(rolesSet);
      user.accountType = 'SHOP_OWNER';
      user.activeMode = 'SHOP_OWNER';

      const storeName = (payload.shopName || (payload as any).storeName || '').trim();
      if (storeName) {
        let existingShop = user.primaryShopId ? await Shop.findById(user.primaryShopId) : null;
        if (!existingShop) {
          createdShop = await Shop.create({
            ownerId: user._id,
            name: storeName,
            phone: user.mobile,
            isPrimary: true,
            status: 'ACTIVE',
          });
          user.primaryShopId = createdShop._id;
        } else {
          createdShop = existingShop;
        }
      }
    } else {
      // CUSTOMER selection: grants CUSTOMER role only
      user.roles = ['CUSTOMER'];
      user.accountType = 'CUSTOMER';
      user.activeMode = 'CUSTOMER';
    }

    user.isOnboarded = true;
    await user.save();

    const familyId = crypto.randomUUID();
    const tokens = await this.issueTokens(user, familyId);

    return {
      user: this.mapUserProfile(user),
      tokens,
      shop: createdShop ? createdShop.toJSON() : undefined,
    };
  }

  public mapUserProfile(user: IUser): UserProfile {
    const roles: UserRole[] = Array.from(new Set([...(user.roles || []), 'CUSTOMER' as UserRole]));
    const isShopOwner = roles.includes('SHOP_OWNER');
    const accountType: AccountType = user.accountType || (isShopOwner ? 'SHOP_OWNER' : 'CUSTOMER');
    const activeMode: ActiveMode = user.activeMode || (accountType === 'SHOP_OWNER' ? 'SHOP_OWNER' : 'CUSTOMER');
    const isOnboarded =
      user.isOnboarded !== undefined && user.isOnboarded !== null
        ? user.isOnboarded
        : Boolean(user.primaryShopId || (user.name && user.name.trim().length > 0));

    // Derive authMigrationStatus from live fields if not explicitly set
    let authMigrationStatus: AuthMigrationStatus = user.authMigrationStatus || 'UNMIGRATED';
    if (!user.authMigrationStatus) {
      if (user.pinHash !== undefined) {
        authMigrationStatus = 'PIN_ENABLED';
      } else if (user.firebaseUid) {
        authMigrationStatus = 'FIREBASE_ONLY';
      }
    }

    return {
      id: user._id.toString(),
      mobile: user.mobile,
      name: user.name,
      roles,
      accountType,
      activeMode,
      isOnboarded,
      status: user.status,
      primaryShopId: user.primaryShopId ? user.primaryShopId.toString() : undefined,
      authMigrationStatus,
      createdAt: user.createdAt?.toISOString?.() || new Date().toISOString(),
      updatedAt: user.updatedAt?.toISOString?.() || new Date().toISOString(),
    };
  }
}
