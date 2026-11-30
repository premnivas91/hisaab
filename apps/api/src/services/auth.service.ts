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
} from '@hisaab/contracts';
import { Shop } from '../models/Shop';

const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_VERIFY_ATTEMPTS = 5;
const REFRESH_TOKEN_EXPIRY_DAYS = 7;

export class AuthService {
  private smsProvider = getSmsProvider();
  private customerIdentityService = new CustomerIdentityService();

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
   * Secure Refresh Token Rotation with Reuse Detection
   */
  async rotateRefreshToken(rawRefreshToken: string): Promise<AuthTokens> {
    const tokenHash = hashString(rawRefreshToken);
    const existing = await RefreshToken.findOne({ tokenHash });

    if (!existing) {
      throw new Error('Invalid refresh token.');
    }

    // Reuse detection: If token was already revoked, someone is replaying it!
    if (existing.isRevoked) {
      console.warn(`[Security Alert] Refresh token reuse detected for family ${existing.familyId}! Revoking family.`);
      await RefreshToken.updateMany({ familyId: existing.familyId }, { $set: { isRevoked: true } });
      throw new Error('Session compromised. Please sign in again.');
    }

    if (existing.expiresAt < new Date()) {
      throw new Error('Refresh token has expired. Please sign in again.');
    }

    const user = await User.findById(existing.userId);
    if (!user || user.status !== 'ACTIVE') {
      throw new Error('User account is invalid or suspended.');
    }

    // Revoke old token
    existing.isRevoked = true;
    await existing.save();

    // Issue new token in same family
    return this.issueTokens(user, existing.familyId);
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
    adminName = 'Hitasoft Super Administrator'
  ): Promise<{ user: UserProfile; tokens: AuthTokens; isNewUser: boolean }> {
    const mobile = normalizeIndianMobile(rawMobile);
    if (!mobile) {
      throw new Error('Valid 10-digit mobile number required for administrator authentication.');
    }

    let isNewUser = false;
    let user = await User.findOne({ mobile });

    if (!user) {
      user = await User.create({
        mobile,
        name: adminName,
        roles: ['ADMIN', 'SHOP_OWNER', 'CUSTOMER'],
        accountType: 'SHOP_OWNER',
        activeMode: 'SHOP_OWNER',
        isOnboarded: true,
        status: 'ACTIVE',
        tokenVersion: 0,
      });
      isNewUser = true;
    } else {
      let needsSave = false;
      if (!user.roles.includes('ADMIN')) {
        user.roles.push('ADMIN');
        needsSave = true;
      }
      if (!user.roles.includes('SHOP_OWNER')) {
        user.roles.push('SHOP_OWNER');
        needsSave = true;
      }
      if (!user.roles.includes('CUSTOMER')) {
        user.roles.push('CUSTOMER');
        needsSave = true;
      }
      if (user.accountType !== 'SHOP_OWNER') {
        user.accountType = 'SHOP_OWNER';
        needsSave = true;
      }
      if (user.activeMode !== 'SHOP_OWNER') {
        user.activeMode = 'SHOP_OWNER';
        needsSave = true;
      }
      if (!user.isOnboarded) {
        user.isOnboarded = true;
        needsSave = true;
      }
      if (adminName && (!user.name || user.name === 'Shop Owner')) {
        user.name = adminName;
        needsSave = true;
      }
      if (needsSave) {
        await user.save();
      }
    }

    if (user.status !== 'ACTIVE') {
      throw new Error(`Administrator account is currently ${user.status.toLowerCase()}.`);
    }

    user.lastLoginAt = new Date();
    await user.save();

    const familyId = crypto.randomUUID();
    const tokens = await this.issueTokens(user, familyId);

    return {
      user: this.mapUserProfile(user),
      tokens,
      isNewUser,
    };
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

    user.isOnboarded = true;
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
      createdAt: user.createdAt?.toISOString?.() || new Date().toISOString(),
      updatedAt: user.updatedAt?.toISOString?.() || new Date().toISOString(),
    };
  }
}
