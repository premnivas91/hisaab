import { Router, Request, Response } from 'express';
import { AuthService } from '../services/auth.service';
import { CustomerIdentityService } from '../services/customerIdentity.service';
import { normalizeIndianMobile } from '../utils/security';
import {
  authenticate,
  requireRoles,
  requireActiveMode,
  requireAccountType,
  requireShopOwner,
  requireCustomer,
} from '../middleware/auth';
import { rateLimiter, authLimiter } from '../middleware/rateLimit';
import { turnstileProtection } from '../middleware/turnstile';
import { getClientIp, securityMonitor } from '../services/securityMonitor.service';
import { User } from '../models/User';
import { Shop } from '../models/Shop';
import { envConfig } from '../config/env';
import { verifyFirebaseIdToken, verifyFirebasePhoneIdentity } from '../services/firebaseAdmin.service';
import { normalizePhoneNumber } from '../utils/security';
import { PinAuthService } from '../services/pinAuth.service';
import { validatePinLoginInput } from '../validators/pinAuth.validator';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { RegistrationChallenge, IRegistrationChallenge } from '../models/RegistrationChallenge';
import { hashString, signAccessToken, generateRefreshTokenString } from '../utils/security';
import { PinRecoveryChallenge, IPinRecoveryChallenge } from '../models/PinRecoveryChallenge';
import { RefreshToken } from '../models/RefreshToken';
import { ChallengeService, AuthError } from '../services/challenge.service';
import { supportsTransactions } from '../config/database';

export function createAuthRouter(): Router {
  const router = Router();
  const authService = new AuthService();
  const identityService = new CustomerIdentityService();
  const pinAuthService = new PinAuthService();
  const challengeService = new ChallengeService();

  const isProd = envConfig.nodeEnv === 'production';

  // Cookie helper options
  const cookieOptions = {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  };

  // Rate limiting for OTP endpoints: max 5 requests per 15 minutes per IP/route
  const otpRateLimit = rateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many OTP requests from this address. Please wait 15 minutes before retrying.',
  });
  const firebaseExchangeRateLimit = rateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many sign-in attempts. Please wait before retrying.',
  });
  const pinLoginRateLimit = rateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many sign-in attempts. Please wait before trying again.',
  });
  const registrationRateLimit = rateLimiter({ windowMs: 15 * 60 * 1000, max: 5, message: 'Too many registration attempts. Please wait before trying again.' });
  const recoveryRateLimit = rateLimiter({ windowMs: 15 * 60 * 1000, max: 5, message: 'Too many recovery attempts. Please wait before trying again.' });

  router.post('/forgot-pin/send-otp', recoveryRateLimit, async (req: Request, res: Response) => {
    const mobile = typeof req.body?.mobile === 'string' ? normalizePhoneNumber(req.body.mobile) : null;
    if (!mobile) return res.status(400).json({ success: false, error: { code: 'INVALID_INPUT', message: 'Enter a valid mobile number.' } });
    return res.status(410).json({ success: false, error: { code: 'CLIENT_FIREBASE_OTP_REQUIRED', message: 'Start phone verification using the Firebase client SDK.' } });
  });

  router.post('/forgot-pin/verify-otp', recoveryRateLimit, turnstileProtection(), async (req: Request, res: Response) => {
    void securityMonitor.trackOtpActivity(req, typeof req.body?.mobileNumber === 'string' ? req.body.mobileNumber : req.body?.mobile);
    const rawMobile = req.body?.mobileNumber ?? req.body?.mobile;
    const bearer = req.get('authorization') || '';
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : bearer.match(/^Bearer\s+(.+)$/i)?.[1];

    if (!rawMobile || !idToken) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Both mobile number and Firebase ID token are required.' },
      });
    }

    try {
      const identity = await verifyFirebasePhoneIdentity(idToken, rawMobile);
      const user = await User.findOne({ mobile: identity.normalizedPhone, status: 'ACTIVE' });
      if (!user || !user.isMobileVerified) {
        return res.status(401).json({
          success: false,
          error: { code: 'RECOVERY_UNAVAILABLE', message: 'Recovery could not be verified. Start again or contact support.' },
        });
      }

      if (user.firebaseUid && user.firebaseUid !== identity.uid) {
        console.warn('[Security][PinRecovery] UID mismatch for mobile recovery');
        return res.status(401).json({
          success: false,
          error: { code: 'RECOVERY_UNAVAILABLE', message: 'Recovery could not be verified. Start again or contact support.' },
        });
      }

      if (!user.firebaseUid) {
        user.firebaseUid = identity.uid;
        await user.save();
      }

      const challenge = await challengeService.createRecoveryChallenge(
        user._id,
        identity.normalizedPhone,
        identity.uid,
      );

      return res.status(200).json({
        success: true,
        data: { recoveryChallenge: challenge.rawChallenge, expiresInSeconds: challenge.expiresInSeconds },
        message: 'Phone verified. Continue PIN recovery.',
      });
    } catch (err: any) {
      if (err instanceof AuthError) {
        return res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
      }
      console.warn('[Security][PinRecovery] Verification rejected');
      return res.status(401).json({
        success: false,
        error: { code: 'RECOVERY_UNAVAILABLE', message: 'Recovery could not be verified. Start again or contact support.' },
      });
    }
  });

  router.post('/forgot-pin/reset', recoveryRateLimit, async (req: Request, res: Response) => {
    const challengeToken = req.body?.challengeToken ?? req.body?.recoveryChallenge;
    const newPin = req.body?.newPin ?? req.body?.pin;
    const confirmPin = req.body?.confirmPin;

    // 1. Strict Input Validation
    if (!challengeToken || typeof challengeToken !== 'string' || challengeToken.length < 32) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_RECOVERY_CHALLENGE', message: 'A valid recovery challenge token is required.' },
      });
    }

    if (typeof newPin !== 'string' || !/^\d{6}$/.test(newPin)) {
      return res.status(400).json({
        success: false,
        error: { code: 'PIN_INVALID', message: 'PIN must contain exactly six digits.' },
      });
    }

    if (newPin !== confirmPin) {
      return res.status(400).json({
        success: false,
        error: { code: 'PIN_CONFIRMATION_MISMATCH', message: 'PIN and confirmation PIN do not match.' },
      });
    }

    const tokenHash = ChallengeService.hashChallenge(challengeToken);
    const isTxSupported = await supportsTransactions();

    // 2. Strategy A: MongoDB Replica-Set Transaction Strategy
    if (isTxSupported) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const now = new Date();
          const challenge = await PinRecoveryChallenge.findOne({ tokenHash })
            .select('+tokenHash')
            .session(session);

          if (!challenge) {
            throw new AuthError('INVALID_RECOVERY_CHALLENGE', 401, 'Recovery challenge does not exist.');
          }
          if (challenge.purpose !== 'PIN_RECOVERY') {
            throw new AuthError('CHALLENGE_PURPOSE_MISMATCH', 401, 'Challenge was not issued for PIN recovery.');
          }
          if (challenge.consumedAt) {
            throw new AuthError('CHALLENGE_ALREADY_USED', 401, 'Recovery challenge has already been used.');
          }
          if (challenge.expiresAt <= now) {
            throw new AuthError('CHALLENGE_EXPIRED', 401, 'Recovery session has expired. Verify your phone and try again.');
          }

          const user = await User.findOne({
            _id: challenge.userId,
            mobile: challenge.mobile,
            status: 'ACTIVE',
          }).select('+pinHash').session(session);

          if (!user) {
            throw new AuthError('ACCOUNT_NOT_FOUND', 404, 'Associated account could not be found.');
          }

          // Hash new PIN with Argon2id
          const pinHash = await pinAuthService.hashPin(newPin);
          const operationId = crypto.randomUUID();

          user.pinHash = pinHash;
          user.pinUpdatedAt = now;
          user.pinFailedAttempts = 0;
          user.pinLockedUntil = undefined;
          user.tokenVersion = (user.tokenVersion || 0) + 1; // Immediately invalidates all existing active Access JWTs
          user.pinResetOperationId = operationId;
          await user.save({ session });

          // Revoke all existing refresh tokens
          await RefreshToken.updateMany(
            { userId: user._id, isRevoked: false },
            { $set: { isRevoked: true } },
            { session }
          );

          // Mark challenge consumed
          challenge.consumedAt = now;
          challenge.operationId = operationId;
          await challenge.save({ session });
        });

        // Clear auth cookies; user must sign in with new credentials
        res.clearCookie('accessToken', cookieOptions);
        res.clearCookie('refreshToken', cookieOptions);

        return res.status(200).json({
          success: true,
          data: { loginRequired: true },
          message: 'PIN reset successfully. Please sign in with your new PIN.',
        });
      } catch (err: any) {
        if (err instanceof AuthError) {
          return res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
        }
        console.warn('[Security][PinRecovery] Transaction PIN reset failed:', err?.message);
        return res.status(400).json({
          success: false,
          error: { code: 'PIN_RESET_FAILED', message: 'PIN reset could not be completed. Please try again.' },
        });
      } finally {
        await session.endSession();
      }
    }

    // 3. Strategy B: Local Standalone Development (Durable Recoverable State Machine)
    const now = new Date();

    const challenge = await PinRecoveryChallenge.findOne({ tokenHash }).select('+tokenHash');
    if (!challenge) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_RECOVERY_CHALLENGE', message: 'Recovery challenge does not exist.' },
      });
    }
    if (challenge.purpose !== 'PIN_RECOVERY') {
      return res.status(401).json({
        success: false,
        error: { code: 'CHALLENGE_PURPOSE_MISMATCH', message: 'Challenge was not issued for PIN recovery.' },
      });
    }
    if (challenge.consumedAt) {
      return res.status(401).json({
        success: false,
        error: { code: 'CHALLENGE_ALREADY_USED', message: 'Recovery challenge has already been used.' },
      });
    }
    if (challenge.expiresAt <= now) {
      return res.status(401).json({
        success: false,
        error: { code: 'CHALLENGE_EXPIRED', message: 'Recovery session has expired. Verify your phone and try again.' },
      });
    }

    // Interrupted Retry Recovery: If previous attempt updated user with operationId, complete idempotently
    if (challenge.operationId) {
      const existingOpUser = await User.findOne({
        _id: challenge.userId,
        pinResetOperationId: challenge.operationId,
      });
      if (existingOpUser) {
        // Idempotently complete revocation & consumption
        await RefreshToken.updateMany(
          { userId: existingOpUser._id, isRevoked: false },
          { $set: { isRevoked: true } }
        );
        await PinRecoveryChallenge.findByIdAndUpdate(challenge._id, {
          $set: { consumedAt: now },
          $unset: { reservedUntil: 1 },
        });
        res.clearCookie('accessToken', cookieOptions);
        res.clearCookie('refreshToken', cookieOptions);
        return res.status(200).json({
          success: true,
          data: { loginRequired: true },
          message: 'PIN reset successfully. Please sign in with your new PIN.',
        });
      }
    }

    // Acquire reservation atomically with lease
    let reservation: { challenge: IPinRecoveryChallenge; operationId: string };
    try {
      reservation = await challengeService.reserveRecoveryChallenge(challengeToken);
    } catch (err: any) {
      if (err instanceof AuthError) {
        return res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
      }
      throw err;
    }

    const { challenge: reservedChallenge, operationId } = reservation;

    const user = await User.findOne({
      _id: reservedChallenge.userId,
      mobile: reservedChallenge.mobile,
      status: 'ACTIVE',
    }).select('+pinHash');

    if (!user) {
      await challengeService.releaseRecoveryReservation(tokenHash, operationId);
      return res.status(404).json({
        success: false,
        error: { code: 'ACCOUNT_NOT_FOUND', message: 'Associated account could not be found.' },
      });
    }

    // Hash new PIN using Argon2id
    const pinHash = await pinAuthService.hashPin(newPin);
    user.pinHash = pinHash;
    user.pinUpdatedAt = now;
    user.pinFailedAttempts = 0;
    user.pinLockedUntil = undefined;
    user.tokenVersion = (user.tokenVersion || 0) + 1; // Invalidate all active Access JWTs
    user.pinResetOperationId = operationId;

    try {
      await user.save();
    } catch (err: any) {
      await challengeService.releaseRecoveryReservation(tokenHash, operationId);
      console.warn('[Security][PinRecovery] User save failed:', err?.message);
      return res.status(400).json({
        success: false,
        error: { code: 'PIN_RESET_FAILED', message: 'PIN reset could not be completed. Please try again.' },
      });
    }

    // Revoke all existing refresh tokens
    try {
      await RefreshToken.updateMany(
        { userId: user._id, isRevoked: false },
        { $set: { isRevoked: true } }
      );
    } catch (err: any) {
      console.warn('[Security][PinRecovery] Session revocation error:', err?.message);
    }

    // Mark challenge consumed
    try {
      await challengeService.markRecoveryChallengeConsumed(tokenHash, operationId);
    } catch (err: any) {
      console.warn('[Security][PinRecovery] Challenge consumption error:', err?.message);
    }

    res.clearCookie('accessToken', cookieOptions);
    res.clearCookie('refreshToken', cookieOptions);

    return res.status(200).json({
      success: true,
      data: { loginRequired: true },
      message: 'PIN reset successfully. Please sign in with your new PIN.',
    });
  });

  router.post('/change-pin', authenticate, pinLoginRateLimit, async (req: Request, res: Response) => {
    const { currentPin, newPin, confirmPin } = req.body || {};
    if (typeof currentPin !== 'string' || typeof newPin !== 'string' || !/^\d{6}$/.test(newPin) || newPin !== confirmPin || currentPin === newPin) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_PIN', message: 'Enter a valid current PIN and matching, different six-digit new PIN.' } });
    }
    try {
      const changed = await pinAuthService.changePin(req.user!.userId, currentPin, newPin);
      if (!changed) return res.status(401).json({ success: false, error: { code: 'PIN_CHANGE_FAILED', message: 'Current PIN could not be verified.' } });
      res.clearCookie('accessToken', cookieOptions);
      res.clearCookie('refreshToken', cookieOptions);
      return res.status(200).json({ success: true, data: { loginRequired: true }, message: 'PIN changed. Sign in again.' });
    } catch {
      return res.status(400).json({ success: false, error: { code: 'PIN_CHANGE_FAILED', message: 'PIN could not be changed.' } });
    }
  });

  // Firebase phone OTP is sent by the platform client SDK; this endpoint only authorizes
  // registration initiation and deliberately never creates a user or sends an OTP itself.
  router.post('/register/send-otp', registrationRateLimit, async (req: Request, res: Response) => {
    const mobile = typeof req.body?.mobile === 'string' ? normalizePhoneNumber(req.body.mobile) : null;
    if (!mobile) return res.status(400).json({ success: false, error: { code: 'INVALID_INPUT', message: 'Enter a valid mobile number.' } });
    return res.status(410).json({ success: false, error: { code: 'CLIENT_FIREBASE_OTP_REQUIRED', message: 'Start phone verification using the Firebase client SDK.' } });
  });

  router.post('/register/verify-otp', registrationRateLimit, turnstileProtection(), async (req: Request, res: Response) => {
    void securityMonitor.trackOtpActivity(req, typeof req.body?.mobileNumber === 'string' ? req.body.mobileNumber : req.body?.mobile);
    const stageStartTime = Date.now();
    const rawMobile = req.body?.mobileNumber ?? req.body?.mobile;
    const bearer = req.get('authorization') || '';
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : bearer.match(/^Bearer\s+(.+)$/i)?.[1];

    if (envConfig.nodeEnv !== 'production') {
      console.log(`[HISAAB_OTP][05_BACKEND_VERIFY] Incoming registration verify request: hasMobile=${Boolean(rawMobile)}, hasToken=${Boolean(idToken)}`);
    }

    if (!rawMobile || !idToken) {
      if (envConfig.nodeEnv !== 'production') {
        console.warn(`[HISAAB_OTP][05_BACKEND_VERIFY] Rejected 400: missing mobile or token`);
      }
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Both mobile number and Firebase ID token are required.' },
      });
    }

    try {
      const identity = await verifyFirebasePhoneIdentity(idToken, rawMobile);

      // Existing account protection: mobile or Firebase UID cannot already belong to an account
      const existingUser = await User.findOne({
        $or: [
          { mobile: identity.normalizedPhone },
          { firebaseUid: identity.uid },
        ],
      });

      if (existingUser) {
        if (envConfig.nodeEnv !== 'production') {
          console.warn(`[HISAAB_OTP][06_CHALLENGE] Rejected 409: account already exists`);
        }
        return res.status(409).json({
          success: false,
          error: {
            code: 'ACCOUNT_ALREADY_EXISTS',
            message: 'An account already exists for this mobile number. Sign in with your PIN or use Forgot PIN to recover access.',
          },
        });
      }

      // Issue registration challenge (never creates a User document here)
      const challenge = await challengeService.createRegistrationChallenge(
        identity.normalizedPhone,
        identity.uid,
      );

      if (envConfig.nodeEnv !== 'production') {
        console.info(`[HISAAB_OTP][06_CHALLENGE] Registration challenge generated: expiresInSeconds=${challenge.expiresInSeconds}, elapsed=${Date.now() - stageStartTime}ms`);
      }

      return res.status(200).json({
        success: true,
        data: {
          registrationChallenge: challenge.rawChallenge,
          expiresInSeconds: challenge.expiresInSeconds,
        },
        message: 'Phone verified. Complete registration.',
      });
    } catch (err: any) {
      const elapsed = Date.now() - stageStartTime;
      if (err instanceof AuthError) {
        if (envConfig.nodeEnv !== 'production') {
          console.warn(`[HISAAB_OTP][05_BACKEND_VERIFY] AuthError ${err.statusCode} [${err.code}]: ${err.message} (elapsed=${elapsed}ms)`);
        }
        return res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
      }
      if (envConfig.nodeEnv !== 'production') {
        console.warn(`[HISAAB_OTP][05_BACKEND_VERIFY] Unexpected failure: ${err?.message} (elapsed=${elapsed}ms)`);
      }
      return res.status(401).json({
        success: false,
        error: { code: 'REGISTRATION_VERIFICATION_FAILED', message: 'Could not verify registration. Restart phone verification.' },
      });
    }
  });

  function validateProfileFields(accountType: string, body: any): { valid: true } | { valid: false; status: number; code: string; message: string } {
    const rawFullName = body?.fullName ?? body?.name;
    const shopName = body?.shopName;
    const shopCategory = body?.shopCategory;
    const categoryDescription = body?.categoryDescription;
    const shopAddress = body?.shopAddress;

    if (accountType === 'CUSTOMER') {
      if (!rawFullName || typeof rawFullName !== 'string' || rawFullName.trim().length < 2 || rawFullName.trim().length > 100) {
        return {
          valid: false,
          status: 400,
          code: 'INVALID_FULL_NAME',
          message: 'Full name is required and must be between 2 and 100 characters.',
        };
      }
    } else if (accountType === 'SHOP_OWNER') {
      if (!shopName || typeof shopName !== 'string' || shopName.trim().length < 2 || shopName.trim().length > 150) {
        return {
          valid: false,
          status: 400,
          code: 'INVALID_SHOP_NAME',
          message: 'Shop name is required and must be between 2 and 150 characters.',
        };
      }

      if (!shopCategory || typeof shopCategory !== 'string' || !shopCategory.trim()) {
        return {
          valid: false,
          status: 400,
          code: 'INVALID_SHOP_CATEGORY',
          message: 'A valid shop category is required.',
        };
      }

      if (shopCategory.trim() === 'Other') {
        if (!categoryDescription || typeof categoryDescription !== 'string' || categoryDescription.trim().length < 2 || categoryDescription.trim().length > 100) {
          return {
            valid: false,
            status: 400,
            code: 'INVALID_CATEGORY_DESCRIPTION',
            message: 'Category description is required when category is Other (2 to 100 characters).',
          };
        }
      }

      if (
        !shopAddress ||
        typeof shopAddress !== 'object' ||
        typeof shopAddress.line1 !== 'string' || shopAddress.line1.trim().length < 2 ||
        typeof shopAddress.area !== 'string' || shopAddress.area.trim().length < 2 ||
        typeof shopAddress.city !== 'string' || shopAddress.city.trim().length < 2 ||
        typeof shopAddress.state !== 'string' || shopAddress.state.trim().length < 2 ||
        typeof shopAddress.pincode !== 'string' || !/^\d{6}$/.test(shopAddress.pincode.trim())
      ) {
        return {
          valid: false,
          status: 400,
          code: 'INVALID_SHOP_ADDRESS',
          message: 'Complete shop address (Line 1, Area, City, State, and valid 6-digit PIN code) is required.',
        };
      }
    }

    return { valid: true };
  }

  router.post('/register/complete', registrationRateLimit, turnstileProtection(), async (req: Request, res: Response) => {
    void securityMonitor.trackRegistration(req);
    const challengeToken = req.body?.challengeToken ?? req.body?.registrationChallenge;
    const pin = req.body?.pin;
    const confirmPin = req.body?.confirmPin;
    const accountType = req.body?.accountType;
    const rawFullName = req.body?.fullName ?? req.body?.name;
    const shopName = req.body?.shopName;
    const shopCategory = req.body?.shopCategory;
    const categoryDescription = req.body?.categoryDescription;
    const shopAddress = req.body?.shopAddress;

    // 1. Strict Input Validation
    if (!challengeToken || typeof challengeToken !== 'string' || challengeToken.length < 32) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_REGISTRATION_CHALLENGE', message: 'A valid registration challenge token is required.' },
      });
    }

    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
      return res.status(400).json({
        success: false,
        error: { code: 'PIN_INVALID', message: 'PIN must contain exactly six digits.' },
      });
    }

    if (pin !== confirmPin) {
      return res.status(400).json({
        success: false,
        error: { code: 'PIN_CONFIRMATION_MISMATCH', message: 'PIN and confirmation PIN do not match.' },
      });
    }

    if (!accountType || !['CUSTOMER', 'SHOP_OWNER'].includes(accountType)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ACCOUNT_TYPE', message: "Account type must be either 'CUSTOMER' or 'SHOP_OWNER'." },
      });
    }

    const tokenHash = ChallengeService.hashChallenge(challengeToken);
    const isTxSupported = await supportsTransactions();

    // 2. Strategy A: MongoDB Replica-Set Transaction Strategy
    if (isTxSupported) {
      const session = await mongoose.startSession();
      try {
        let resultSession: any;
        await session.withTransaction(async () => {
          const now = new Date();
          const challenge = await RegistrationChallenge.findOne({ tokenHash })
            .select('+tokenHash')
            .session(session);

          if (!challenge) {
            throw new AuthError('INVALID_REGISTRATION_CHALLENGE', 401, 'Registration challenge does not exist.');
          }
          if (challenge.purpose !== 'REGISTRATION') {
            throw new AuthError('CHALLENGE_PURPOSE_MISMATCH', 401, 'Challenge was not issued for registration.');
          }
          if (challenge.consumedAt) {
            throw new AuthError('CHALLENGE_ALREADY_USED', 401, 'Registration challenge has already been used.');
          }
          if (challenge.expiresAt <= now) {
            throw new AuthError('CHALLENGE_EXPIRED', 401, 'Registration session has expired. Verify your phone again.');
          }

          // Duplicate verification inside transaction
          const existingUser = await User.findOne({
            $or: [{ mobile: challenge.mobile }, { firebaseUid: challenge.firebaseUid }],
          }).session(session);

          if (existingUser) {
            throw new AuthError('ACCOUNT_ALREADY_EXISTS', 409, 'An account already exists for this mobile number. Sign in with your PIN or use Forgot PIN to recover access.');
          }

          const profileCheck = validateProfileFields(accountType, req.body);
          if (!profileCheck.valid) {
            throw new AuthError(profileCheck.code, profileCheck.status, profileCheck.message);
          }

          const shopOwner = accountType === 'SHOP_OWNER';
          const pinHash = await pinAuthService.hashPin(pin);
          const operationId = crypto.randomUUID();
          const userId = new mongoose.Types.ObjectId();
          let primaryShopId: mongoose.Types.ObjectId | undefined = undefined;

          if (shopOwner) {
            const finalCategory = shopCategory.trim() === 'Other' ? categoryDescription.trim() : shopCategory.trim();
            const createdShops = await Shop.create([{
              ownerId: userId,
              name: shopName.trim(),
              category: finalCategory,
              phone: challenge.mobile,
              address: {
                line1: shopAddress.line1.trim(),
                line2: shopAddress.line2?.trim() || undefined,
                area: shopAddress.area.trim(),
                city: shopAddress.city.trim(),
                state: shopAddress.state.trim(),
                pincode: shopAddress.pincode.trim(),
              },
              status: 'ACTIVE',
              isPrimary: true,
            }], { session });
            primaryShopId = createdShops[0]._id;
          }

          const createdUsers = await User.create([{
            _id: userId,
            mobile: challenge.mobile,
            firebaseUid: challenge.firebaseUid,
            name: (rawFullName && typeof rawFullName === 'string') ? rawFullName.trim() : undefined,
            pinHash,
            pinSetAt: now,
            authMigrationStatus: 'PIN_ENABLED',
            roles: shopOwner ? ['CUSTOMER', 'SHOP_OWNER'] : ['CUSTOMER'],
            accountType,
            activeMode: accountType,
            isOnboarded: true,
            status: 'ACTIVE',
            isMobileVerified: true,
            verifiedAt: now,
            tokenVersion: 0,
            primaryShopId,
            registrationOperationId: operationId,
          }], { session });

          const user = createdUsers[0];

          // Create session and refresh token inside transaction
          const familyId = crypto.randomUUID();
          const rawRefreshToken = generateRefreshTokenString();
          const tokenHashRefresh = hashString(rawRefreshToken);
          const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

          await RefreshToken.create([{
            userId: user._id,
            tokenHash: tokenHashRefresh,
            familyId,
            isRevoked: false,
            expiresAt: refreshExpiresAt,
          }], { session });

          // Consume challenge inside transaction
          challenge.consumedAt = now;
          challenge.operationId = operationId;
          await challenge.save({ session });

          const accessToken = signAccessToken({
            userId: user._id.toString(),
            mobile: user.mobile,
            roles: user.roles,
            accountType: user.accountType,
            activeMode: user.activeMode,
            tokenVersion: user.tokenVersion,
          });

          resultSession = {
            user: authService.mapUserProfile(user),
            tokens: {
              accessToken,
              refreshToken: rawRefreshToken,
              expiresIn: 15 * 60,
            },
          };
        });

        res.cookie('accessToken', resultSession.tokens.accessToken, { ...cookieOptions, maxAge: 15 * 60 * 1000 });
        res.cookie('refreshToken', resultSession.tokens.refreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
        return res.status(201).json({
          success: true,
          data: resultSession,
          message: 'Registration completed successfully.',
        });
      } catch (err: any) {
        if (err instanceof AuthError) {
          return res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
        }
        if (err?.code === 11000) {
          return res.status(409).json({
            success: false,
            error: {
              code: 'ACCOUNT_ALREADY_EXISTS',
              message: 'An account already exists for this mobile number. Sign in with your PIN or use Forgot PIN to recover access.',
            },
          });
        }
        console.warn('[Security][Registration] Transaction registration completion failed:', err?.message);
        return res.status(400).json({
          success: false,
          error: { code: 'REGISTRATION_COMPLETION_FAILED', message: 'Registration could not be completed. Please try again.' },
        });
      } finally {
        await session.endSession();
      }
    }

    // 3. Strategy B: Local Standalone Development (Durable Recoverable State Machine)
    const now = new Date();

    const challenge = await RegistrationChallenge.findOne({ tokenHash }).select('+tokenHash');
    if (!challenge) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_REGISTRATION_CHALLENGE', message: 'Registration challenge does not exist.' },
      });
    }
    if (challenge.purpose !== 'REGISTRATION') {
      return res.status(401).json({
        success: false,
        error: { code: 'CHALLENGE_PURPOSE_MISMATCH', message: 'Challenge was not issued for registration.' },
      });
    }
    if (challenge.consumedAt) {
      const existingUser = await User.findOne({
        $or: [
          { registrationOperationId: challenge.operationId },
          { mobile: challenge.mobile },
          { firebaseUid: challenge.firebaseUid },
        ],
      });
      if (existingUser) {
        return res.status(409).json({
          success: false,
          error: {
            code: 'ACCOUNT_ALREADY_EXISTS',
            message: 'An account already exists for this mobile number. Sign in with your PIN or use Forgot PIN to recover access.',
          },
        });
      }
      return res.status(401).json({
        success: false,
        error: { code: 'CHALLENGE_ALREADY_USED', message: 'Registration challenge has already been used.' },
      });
    }
    if (challenge.expiresAt <= now) {
      return res.status(401).json({
        success: false,
        error: { code: 'CHALLENGE_EXPIRED', message: 'Registration session has expired. Verify your phone again.' },
      });
    }

    // Interrupted Retry Recovery: If previous attempt created user with operationId, resume idempotently
    if (challenge.operationId) {
      const existingOpUser = await User.findOne({ registrationOperationId: challenge.operationId });
      if (existingOpUser) {
        // Crash Recovery: User exists from an interrupted operation. Mark challenge consumed and deliver session!
        if (existingOpUser.roles.includes('SHOP_OWNER') && !existingOpUser.primaryShopId) {
          let existingShop = await Shop.findOne({ ownerId: existingOpUser._id, isPrimary: true });
          if (!existingShop && shopName) {
            const finalCat = shopCategory?.trim() === 'Other' ? (categoryDescription?.trim() || 'General Store') : (shopCategory?.trim() || 'General Store');
            existingShop = await Shop.create({
              ownerId: existingOpUser._id,
              name: shopName.trim(),
              category: finalCat,
              phone: existingOpUser.mobile,
              address: shopAddress ? {
                line1: shopAddress.line1?.trim(),
                line2: shopAddress.line2?.trim() || undefined,
                area: shopAddress.area?.trim(),
                city: shopAddress.city?.trim(),
                state: shopAddress.state?.trim(),
                pincode: shopAddress.pincode?.trim(),
              } : undefined,
              status: 'ACTIVE',
              isPrimary: true,
            });
          }
          if (existingShop) {
            existingOpUser.primaryShopId = existingShop._id;
            await existingOpUser.save();
          }
        }

        await RegistrationChallenge.findByIdAndUpdate(challenge._id, {
          $set: { consumedAt: now },
          $unset: { reservedUntil: 1 },
        });
        const session = await authService.createSessionForUser(existingOpUser);
        res.cookie('accessToken', session.tokens.accessToken, { ...cookieOptions, maxAge: 15 * 60 * 1000 });
        res.cookie('refreshToken', session.tokens.refreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
        return res.status(201).json({
          success: true,
          data: session,
          message: 'Registration completed successfully.',
        });
      }
    }

    // Pre-reservation duplicate check
    const existingUserPre = await User.findOne({
      $or: [{ mobile: challenge.mobile }, { firebaseUid: challenge.firebaseUid }],
    });
    if (existingUserPre) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'ACCOUNT_ALREADY_EXISTS',
          message: 'An account already exists for this mobile number. Sign in with your PIN or use Forgot PIN to recover access.',
        },
      });
    }

    const profileCheck = validateProfileFields(accountType, req.body);
    if (!profileCheck.valid) {
      return res.status(profileCheck.status).json({
        success: false,
        error: { code: profileCheck.code, message: profileCheck.message },
      });
    }

    // Acquire reservation atomically with lease
    let reservation: { challenge: IRegistrationChallenge; operationId: string };
    try {
      reservation = await challengeService.reserveRegistrationChallenge(challengeToken);
    } catch (err: any) {
      if (err instanceof AuthError) {
        return res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
      }
      throw err;
    }

    const { challenge: reservedChallenge, operationId } = reservation;

    // Post-reservation duplicate check
    const duplicateUser = await User.findOne({
      $or: [{ mobile: reservedChallenge.mobile }, { firebaseUid: reservedChallenge.firebaseUid }],
    });
    if (duplicateUser) {
      await challengeService.releaseRegistrationReservation(tokenHash, operationId);
      return res.status(409).json({
        success: false,
        error: {
          code: 'ACCOUNT_ALREADY_EXISTS',
          message: 'An account already exists for this mobile number. Sign in with your PIN or use Forgot PIN to recover access.',
        },
      });
    }

    // Hash PIN using Argon2id
    const pinHash = await pinAuthService.hashPin(pin);
    const shopOwner = accountType === 'SHOP_OWNER';
    const userId = new mongoose.Types.ObjectId();
    let primaryShopId: mongoose.Types.ObjectId | undefined = undefined;

    if (shopOwner) {
      try {
        const finalCategory = shopCategory.trim() === 'Other' ? categoryDescription.trim() : shopCategory.trim();
        const createdShop = await Shop.create({
          ownerId: userId,
          name: shopName.trim(),
          category: finalCategory,
          phone: reservedChallenge.mobile,
          address: {
            line1: shopAddress.line1.trim(),
            line2: shopAddress.line2?.trim() || undefined,
            area: shopAddress.area.trim(),
            city: shopAddress.city.trim(),
            state: shopAddress.state.trim(),
            pincode: shopAddress.pincode.trim(),
          },
          status: 'ACTIVE',
          isPrimary: true,
        });
        primaryShopId = createdShop._id;
      } catch (shopErr: any) {
        await challengeService.releaseRegistrationReservation(tokenHash, operationId);
        console.warn('[Security][Registration] Shop creation failed:', shopErr?.message);
        return res.status(400).json({
          success: false,
          error: { code: 'REGISTRATION_COMPLETION_FAILED', message: 'Shop could not be created. Please try again.' },
        });
      }
    }

    let user: any;
    try {
      user = await User.create({
        _id: userId,
        mobile: reservedChallenge.mobile,
        firebaseUid: reservedChallenge.firebaseUid,
        name: (rawFullName && typeof rawFullName === 'string') ? rawFullName.trim() : undefined,
        pinHash,
        pinSetAt: now,
        authMigrationStatus: 'PIN_ENABLED',
        roles: shopOwner ? ['CUSTOMER', 'SHOP_OWNER'] : ['CUSTOMER'],
        accountType,
        activeMode: accountType,
        isOnboarded: true,
        status: 'ACTIVE',
        isMobileVerified: true,
        verifiedAt: now,
        tokenVersion: 0,
        primaryShopId,
        registrationOperationId: operationId,
      });
    } catch (err: any) {
      if (primaryShopId) {
        await Shop.findByIdAndDelete(primaryShopId).catch(() => {});
      }
      await challengeService.releaseRegistrationReservation(tokenHash, operationId);
      if (err?.code === 11000) {
        return res.status(409).json({
          success: false,
          error: {
            code: 'ACCOUNT_ALREADY_EXISTS',
            message: 'An account already exists for this mobile number. Sign in with your PIN or use Forgot PIN to recover access.',
          },
        });
      }
      console.warn('[Security][Registration] User creation failed:', err?.message);
      return res.status(400).json({
        success: false,
        error: { code: 'REGISTRATION_COMPLETION_FAILED', message: 'Registration could not be completed. Please try again.' },
      });
    }

    // Atomically mark challenge consumed
    try {
      await challengeService.markRegistrationChallengeConsumed(tokenHash, operationId);
    } catch (err: any) {
      console.warn('[Security][Registration] Challenge consumption warning after user creation:', err?.message);
    }

    // Issue session
    const session = await authService.createSessionForUser(user);
    res.cookie('accessToken', session.tokens.accessToken, { ...cookieOptions, maxAge: 15 * 60 * 1000 });
    res.cookie('refreshToken', session.tokens.refreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
    return res.status(201).json({
      success: true,
      data: session,
      message: 'Registration completed successfully.',
    });
  });

  router.post('/pin/migrate', authenticate, pinLoginRateLimit, async (req: Request, res: Response) => {
    if (Object.keys(req.body || {}).some((key) => !['pin', 'confirmPin'].includes(key))) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_INPUT', message: 'Only PIN and confirmation are accepted.' } });
    }
    const { pin, confirmPin } = req.body || {};
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_PIN', message: 'PIN must be exactly six numeric digits.' } });
    }
    if (pin !== confirmPin) {
      return res.status(400).json({ success: false, error: { code: 'PIN_CONFIRMATION_MISMATCH', message: 'PIN and confirmation PIN do not match.' } });
    }
    try {
      const result = await pinAuthService.migrateAuthenticatedUser(req.user!.userId, pin);
      if (result === 'NOT_ELIGIBLE') return res.status(403).json({ success: false, error: { code: 'MIGRATION_NOT_AVAILABLE', message: 'PIN migration is not available for this account. Ensure the account is active and phone-verified.' } });
      if (result === 'ALREADY_SET') return res.status(409).json({ success: false, error: { code: 'PIN_ALREADY_SET', message: 'A PIN is already enabled for this account. Use Forgot PIN to reset it.' } });
      return res.status(200).json({ success: true, data: { authMigrationStatus: 'PIN_ENABLED' }, message: 'PIN authentication is now enabled.' });
    } catch {
      return res.status(400).json({ success: false, error: { code: 'PIN_MIGRATION_FAILED', message: 'Could not enable PIN authentication.' } });
    }
  });

  /**
   * Shared PIN login controller for canonical POST /api/v1/auth/pin/login
   * and legacy compatibility POST /api/v1/auth/login.
   */
  const handlePinLogin = async (req: Request, res: Response) => {
    const rawMobile = req.body?.mobileNumber ?? req.body?.mobile;
    const pin = req.body?.pin;

    if (!rawMobile) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Mobile number is required.' },
      });
    }

    const mobile = typeof rawMobile === 'string' ? normalizePhoneNumber(rawMobile) : null;
    if (!mobile) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Enter a valid mobile number.' },
      });
    }

    if (!pin) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'PIN is required.' },
      });
    }

    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_PIN', message: 'PIN must be exactly six numeric digits.' },
      });
    }

    try {
      const result = await pinAuthService.verifyLogin(mobile, pin);

      if (result.status === 'OK') {
        const user = result.user;
        if (!user || user.status !== 'ACTIVE') {
          return res.status(401).json({
            success: false,
            error: {
              code: 'INVALID_CREDENTIALS',
              message: 'Mobile number or PIN is incorrect, or sign-in is temporarily unavailable.',
            },
          });
        }
        const session = await authService.createSessionForUser(user);
        res.cookie('accessToken', session.tokens.accessToken, { ...cookieOptions, maxAge: 15 * 60 * 1000 });
        res.cookie('refreshToken', session.tokens.refreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
        return res.status(200).json({ success: true, data: session, message: 'Signed in successfully.' });
      }

      if (result.status === 'LOCKED') {
        return res.status(423).json({
          success: false,
          error: {
            code: 'ACCOUNT_LOCKED',
            message: `Account is temporarily locked due to multiple failed attempts. Try again in ${result.retryAfterSeconds} seconds.`,
            retryAfterSeconds: result.retryAfterSeconds,
          },
        });
      }

      if (result.status === 'AUTH_MIGRATION_REQUIRED') {
        return res.status(403).json({
          success: false,
          error: {
            code: 'AUTH_MIGRATION_REQUIRED',
            message: 'PIN setup required. Please authenticate via Firebase OTP and configure your PIN.',
            migrationStatus: result.migrationStatus,
          },
        });
      }

      if (result.status === 'PIN_NOT_SET') {
        return res.status(403).json({
          success: false,
          error: {
            code: 'PIN_NOT_SET',
            message: 'PIN has not been set for this account. Please set up your PIN.',
          },
        });
      }

      // Default INVALID_CREDENTIALS: unknown number or incorrect PIN
      void securityMonitor.trackPinFailure(req, mobile);
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Mobile number or PIN is incorrect, or sign-in is temporarily unavailable.',
        },
      });
    } catch {
      void securityMonitor.trackPinFailure(req, mobile);
      console.warn('[Security][PinAuth] Login attempt failed');
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Mobile number or PIN is incorrect, or sign-in is temporarily unavailable.',
        },
      });
    }
  };

  /** Canonical POST /api/v1/auth/pin/login — mobile number + PIN session exchange. */
  router.post('/pin/login', pinLoginRateLimit, turnstileProtection(), handlePinLogin);

  /** Legacy compatibility POST /api/v1/auth/login — mobile number + PIN session exchange. */
  router.post('/login', pinLoginRateLimit, turnstileProtection(), handlePinLogin);

  /**
   * POST /api/v1/auth/firebase
   * Exchange a Firebase ID token for the existing Hisaab application session.
   *
   * Phase 6 behavior:
   *   - Existing account with PIN (PIN_ENABLED): issues full session, migrationRequired: false.
   *   - Existing account without PIN (UNMIGRATED): issues temporary session, migrationRequired: true.
   *     Client must call POST /api/v1/auth/pin/migrate to enable PIN before normal login.
   *   - No account exists: 403 REGISTRATION_REQUIRED (use /register/* flow).
   *   - Firebase UID or phone mismatch: 409 IDENTITY_LINK_CONFLICT / PHONE_RELINK_REQUIRED.
   */
  router.post('/firebase', firebaseExchangeRateLimit, async (req: Request, res: Response) => {
    const authorization = req.get('authorization') || '';
    const idToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!idToken || idToken.length > 10_000) {
      return res.status(401).json({
        success: false,
        error: { code: 'FIREBASE_TOKEN_REQUIRED', message: 'A Firebase ID token is required.' },
      });
    }

    try {
      const decoded = await verifyFirebaseIdToken(idToken);
      if (!decoded.uid || !decoded.phone_number) {
        console.warn('[Security][FirebaseAuth] Rejected verified token without phone identity');
        return res.status(401).json({
          success: false,
          error: { code: 'FIREBASE_PHONE_REQUIRED', message: 'A verified phone identity is required.' },
        });
      }

      const mobile = normalizePhoneNumber(decoded.phone_number);
      if (!mobile) {
        console.warn('[Security][FirebaseAuth] Rejected verified token with invalid phone claim');
        return res.status(401).json({
          success: false,
          error: { code: 'INVALID_VERIFIED_PHONE', message: 'The verified phone number is invalid.' },
        });
      }

      // New numbers must complete PIN and account-type registration first. This endpoint
      // remains the backward-compatible entry for existing Hisaab accounts only.
      if (!(await User.exists({ mobile }))) {
        return res.status(403).json({ success: false, error: { code: 'REGISTRATION_REQUIRED', message: 'Complete new-user registration to continue.' } });
      }

      const result = await authService.signInWithFirebaseIdentity(mobile, decoded.uid);
      res.cookie('accessToken', result.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });
      res.cookie('refreshToken', result.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      if (result.migrationRequired) {
        console.info('[Security][FirebaseAuth] Session issued for UNMIGRATED account – PIN setup required');
        return res.status(200).json({
          success: true,
          data: result,
          message: 'Signed in. Please set a 6-digit PIN to continue.',
        });
      }

      console.info('[Security][FirebaseAuth] Session issued for Firebase identity');
      return res.status(200).json({
        success: true,
        data: result,
        message: 'Signed in successfully.',
      });
    } catch (error: any) {
      // Do not log the Authorization header, decoded token, UID, or phone claim.
      if (error?.code === 'REGISTRATION_REQUIRED') {
        // Service-level guard (belt-and-suspenders; route-level guard above should catch this first).
        return res.status(403).json({
          success: false,
          error: { code: 'REGISTRATION_REQUIRED', message: 'Complete new-user registration to continue.' },
        });
      }
      if (error?.code === 'PHONE_RELINK_REQUIRED' || error?.code === 'IDENTITY_LINK_CONFLICT') {
        console.warn('[Security][FirebaseAuth] Account identity link conflict');
        return res.status(409).json({
          success: false,
          error: { code: error.code, message: error.message },
        });
      }
      if (envConfig.nodeEnv !== 'production') {
        const errorCode = typeof error?.code === 'string' ? error.code : 'unknown';
        const errorMessage = typeof error?.message === 'string'
          ? error.message
              .replace(/Bearer\s+\S+/gi, '[token]')
              .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[token]')
              .replace(/\+?\d{7,15}/g, '[number]')
              .slice(0, 240)
          : 'No error message provided.';
        console.warn(`[Security][FirebaseAuth] Token exchange diagnostic: ${errorCode}: ${errorMessage}`);
      }
      console.warn('[Security][FirebaseAuth] Token exchange rejected');
      return res.status(401).json({
        success: false,
        error: { code: 'FIREBASE_AUTH_FAILED', message: 'Firebase sign-in could not be verified.' },
      });
    }
  });

  /**
   * POST /api/v1/auth/request-otp
   */
  router.post('/request-otp', otpRateLimit, turnstileProtection(), async (req: Request, res: Response) => {
    try {
      const { mobile } = req.body;
      const normalized = normalizeIndianMobile(mobile);

      if (!normalized) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_MOBILE',
            message: 'Please provide a valid 10-digit Indian mobile number.',
          },
        });
      }

      void securityMonitor.trackOtpActivity(req, normalized);
      const result = await authService.requestOtp(normalized);

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Verification code sent successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'OTP_REQUEST_FAILED',
          message: err.message || 'Failed to request verification code.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/verify-otp
   */
  router.post('/verify-otp', otpRateLimit, async (req: Request, res: Response) => {
    try {
      const { mobile, otp, name } = req.body;
      const normalized = normalizeIndianMobile(mobile);

      if (!normalized || !otp || otp.length !== 6) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Mobile number and 6-digit OTP code are required.',
          },
        });
      }

      const result = await authService.verifyOtp(normalized, otp, name);

      // Set secure HTTP-only cookies for web clients
      res.cookie('accessToken', result.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000, // 15 mins
      });

      res.cookie('refreshToken', result.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Signed in successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VERIFICATION_FAILED',
          message: err.message || 'OTP verification failed.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/admin-login
   * Dedicated Super Administrator authentication endpoint.
   */
  router.post('/admin-login', pinLoginRateLimit, turnstileProtection(), async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (envConfig.adminIpAllowlist.length > 0 && !envConfig.adminIpAllowlist.includes(ip)) {
      void securityMonitor.recordEvent({
        type: 'UNAUTHORIZED_ACCESS',
        severity: 'CRITICAL',
        ip,
        path: req.originalUrl,
        method: req.method,
        userAgent: req.get('user-agent'),
        blocked: true,
        details: { reason: 'Admin IP not in allowlist' },
      });
      return res.status(403).json({
        success: false,
        error: { code: 'IP_NOT_ALLOWED', message: 'Access denied from this network address.' },
      });
    }

    try {
      const { mobile, pin, passcode, mfaCode } = req.body;
      const result = await authService.authenticateAdmin(mobile, pin || passcode, mfaCode);

      if ('mfaRequired' in result && result.mfaRequired) {
        return res.status(200).json({
          success: true,
          data: { mfaRequired: true, expiresInSeconds: result.expiresInSeconds },
          message: 'MFA verification code sent to administrator mobile.',
        });
      }

      const authResult = result as { user: any; tokens: any; isNewUser: boolean };
      res.cookie('accessToken', authResult.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });

      res.cookie('refreshToken', authResult.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      void securityMonitor.recordEvent({
        type: 'ADMIN_LOGIN_SUCCESS',
        severity: 'LOW',
        ip,
        userId: authResult.user?.id,
        mobile,
        path: req.originalUrl,
        method: req.method,
        userAgent: req.get('user-agent'),
        blocked: false,
      });

      return res.status(200).json({
        success: true,
        data: authResult,
        message: 'Super Administrator authenticated successfully.',
      });
    } catch (err: any) {
      const isMfaErr = err?.code === 'ADMIN_MFA_FAILED';
      void securityMonitor.recordEvent({
        type: isMfaErr ? 'ADMIN_MFA_FAILED' : 'ADMIN_LOGIN_FAILED',
        severity: 'HIGH',
        ip,
        mobile: typeof req.body?.mobile === 'string' ? req.body.mobile : undefined,
        path: req.originalUrl,
        method: req.method,
        userAgent: req.get('user-agent'),
        blocked: false,
      });
      return res.status(isMfaErr ? 401 : 400).json({
        success: false,
        error: {
          code: isMfaErr ? 'ADMIN_MFA_FAILED' : 'ADMIN_AUTH_FAILED',
          message: err.message || 'Super Administrator authentication failed.',
        },
      });
    }
  });

  router.post('/admin-forgot-pin/send', recoveryRateLimit, async (req: Request, res: Response) => {
    try {
      const data = await authService.sendAdminPinResetOtp(req.body?.mobile);
      return res.status(200).json({
        success: true,
        data,
        message: 'A reset code was sent to the administrator mobile number.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'ADMIN_PIN_RESET_FAILED', message: err.message || 'Could not send reset code.' },
      });
    }
  });

  router.post('/admin-forgot-pin/reset', recoveryRateLimit, async (req: Request, res: Response) => {
    try {
      if (req.body?.idToken) {
        await authService.resetAdminPinWithFirebase(
          req.body?.mobile,
          req.body.idToken,
          req.body?.newPin,
          req.body?.confirmPin,
        );
      } else {
        await authService.resetAdminPin(req.body?.mobile, req.body?.otp, req.body?.newPin, req.body?.confirmPin);
      }
      return res.status(200).json({
        success: true,
        data: { reset: true },
        message: 'Administrator PIN updated. Sign in with the new PIN.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'ADMIN_PIN_RESET_FAILED', message: err.message || 'Could not reset PIN.' },
      });
    }
  });

  /**
   * POST /api/v1/auth/refresh
   */
  router.post('/refresh', authLimiter, async (req: Request, res: Response) => {
    try {
      const refreshToken = req.body.refreshToken || req.cookies?.refreshToken;

      if (!refreshToken) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_TOKEN',
            message: 'Refresh token is required.',
          },
        });
      }

      const tokens = await authService.rotateRefreshToken(refreshToken);

      res.cookie('accessToken', tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });

      res.cookie('refreshToken', tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        success: true,
        data: tokens,
        message: 'Session refreshed successfully.',
      });
    } catch (err: any) {
      res.clearCookie('accessToken', cookieOptions);
      res.clearCookie('refreshToken', cookieOptions);
      const code = err?.code || 'REFRESH_FAILED';
      const status = code === 'REFRESH_TOKEN_REUSED' ? 403 : 401;
      return res.status(status).json({
        success: false,
        error: {
          code,
          message: err.message || 'Session refresh failed.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/logout
   */
  router.post('/logout', async (req: Request, res: Response) => {
    const refreshToken = req.body.refreshToken || req.cookies?.refreshToken;
    await authService.logout(refreshToken);

    res.clearCookie('accessToken', cookieOptions);
    res.clearCookie('refreshToken', cookieOptions);

    return res.status(200).json({
      success: true,
      data: { loggedOut: true },
      message: 'Logged out successfully.',
    });
  });

  /**
   * POST /api/v1/auth/logout-all
   */
  router.post('/logout-all', authenticate, async (req: Request, res: Response) => {
    if (req.user?.userId) {
      await authService.logoutAll(req.user.userId);
    }

    res.clearCookie('accessToken', cookieOptions);
    res.clearCookie('refreshToken', cookieOptions);

    return res.status(200).json({
      success: true,
      data: { loggedOutAll: true },
      message: 'All active sessions have been revoked.',
    });
  });

  /**
   * GET /api/v1/auth/me
   */
  router.get('/me', authenticate, async (req: Request, res: Response) => {
    const user = await User.findById(req.user?.userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User profile not found.' },
      });
    }

    return res.status(200).json({
      success: true,
      data: authService.mapUserProfile(user),
    });
  });

  /**
   * PUT /api/v1/auth/me (also PATCH /api/v1/auth/me)
   * Updates user profile (authoritative name) and synchronizes linked customer accounts
   */
  const handleUpdateProfile = async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
        });
      }

      const { name } = req.body;
      const { user } = await identityService.updateUserProfileName(userId, name);

      return res.status(200).json({
        success: true,
        data: authService.mapUserProfile(user),
        message: 'Profile updated successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_PROFILE_FAILED', message: err.message },
      });
    }
  };

  router.put('/me', authenticate, handleUpdateProfile);
  router.patch('/me', authenticate, handleUpdateProfile);
  router.put('/profile', authenticate, handleUpdateProfile);

  /**
   * POST /api/v1/auth/select-account-type
   * Phase 2: First-time account selection after successful login.
   * Customer selection grants CUSTOMER role only.
   * Shop Owner selection grants both CUSTOMER and SHOP_OWNER roles.
   * Marks onboarding completed and returns fresh tokens.
   */
  router.post('/select-account-type', authenticate, async (req: Request, res: Response) => {
    try {
      if (req.body?.roles !== undefined || req.body?.permissions !== undefined || req.body?.adminRole !== undefined) {
        return res.status(400).json({
          success: false,
          error: { code: 'ROLE_ASSIGNMENT_NOT_ALLOWED', message: 'Roles and permissions cannot be assigned by the client.' },
        });
      }
      const userId = req.user!.userId;
      const { accountType, name, shopName, storeName } = req.body;

      if (!accountType || (accountType !== 'CUSTOMER' && accountType !== 'SHOP_OWNER')) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_ACCOUNT_TYPE',
            message: "Account type must be either 'CUSTOMER' or 'SHOP_OWNER'.",
          },
        });
      }

      const result = await authService.selectAccountType(userId, {
        accountType,
        name,
        shopName: shopName || storeName,
      });

      res.cookie('accessToken', result.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });

      res.cookie('refreshToken', result.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: `Account configured as ${accountType} successfully.`,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'ACCOUNT_SELECTION_FAILED',
          message: err.message || 'Failed to configure account selection.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/upgrade-to-shop-owner
   * Secure role upgrade from CUSTOMER to SHOP_OWNER.
   * Retains CUSTOMER role and returns fresh tokens.
   */
  router.post('/upgrade-to-shop-owner', authenticate, async (req: Request, res: Response) => {
    try {
      if (req.body?.roles !== undefined || req.body?.accountType !== undefined || req.body?.permissions !== undefined || req.body?.adminRole !== undefined) {
        return res.status(400).json({
          success: false,
          error: { code: 'ROLE_ASSIGNMENT_NOT_ALLOWED', message: 'Roles and permissions cannot be assigned by the client.' },
        });
      }
      const userId = req.user!.userId;
      const requestingUser = await User.findById(userId);
      if (!requestingUser) {
        return res.status(404).json({
          success: false,
          error: { code: 'USER_NOT_FOUND', message: 'User account not found.' },
        });
      }
      if (requestingUser.isOnboarded || requestingUser.roles.includes('SHOP_OWNER')) {
        return res.status(409).json({
          success: false,
          error: { code: 'ONBOARDING_ALREADY_COMPLETE', message: 'Shop Owner access must be assigned through the approved onboarding process.' },
        });
      }
      const result = await authService.selectAccountType(userId, {
        accountType: 'SHOP_OWNER',
        name: req.body?.name,
        shopName: req.body?.shopName || req.body?.storeName,
      });

      res.cookie('accessToken', result.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });

      res.cookie('refreshToken', result.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Account upgraded to SHOP_OWNER successfully.',
      });
    } catch (err: any) {
      const status = ['ALREADY_UPGRADED', 'ONBOARDING_ALREADY_COMPLETE'].includes(err.code) ? 409 : 400;
      return res.status(status).json({
        success: false,
        error: {
          code: err.code || 'UPGRADE_FAILED',
          message: err.message || 'Failed to upgrade account.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/switch-mode
   * Switches operating mode between CUSTOMER and SHOP_OWNER.
   */
  router.post('/switch-mode', authenticate, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const mode = req.body.mode || req.body.targetMode;

      if (!mode || (mode !== 'CUSTOMER' && mode !== 'SHOP_OWNER')) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_MODE',
            message: "Active mode must be either 'CUSTOMER' or 'SHOP_OWNER'.",
          },
        });
      }

      const result = await authService.switchActiveMode(userId, mode);

      res.cookie('accessToken', result.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });

      res.cookie('refreshToken', result.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: `Switched active mode to ${mode}.`,
      });
    } catch (err: any) {
      const status = err.code === 'ROLE_REQUIRED' ? 403 : 400;
      return res.status(status).json({
        success: false,
        error: {
          code: err.code || 'SWITCH_MODE_FAILED',
          message: err.message || 'Failed to switch active mode.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/complete-onboarding
   * Completes onboarding flow and sets isOnboarded: true.
   */
  router.post('/complete-onboarding', authenticate, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const result = await authService.completeOnboarding(userId, req.body);

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Onboarding completed successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'ONBOARDING_FAILED',
          message: err.message || 'Failed to complete onboarding.',
        },
      });
    }
  });

  /**
   * Protected Role-test endpoints (disabled in production)
   */
  if (envConfig.nodeEnv !== 'production') {
    router.get('/test/shop-owner-only', authenticate, requireShopOwner(), (_req, res) => {
      res.status(200).json({ success: true, message: 'Shop owner access granted' });
    });

    router.get('/test/customer-only', authenticate, requireCustomer(), (_req, res) => {
      res.status(200).json({ success: true, message: 'Customer access granted' });
    });

    router.get('/test/shop-owner-mode', authenticate, requireActiveMode('SHOP_OWNER'), (_req, res) => {
      res.status(200).json({ success: true, message: 'Shop owner mode access granted' });
    });

    router.get('/test/customer-mode', authenticate, requireActiveMode('CUSTOMER'), (_req, res) => {
      res.status(200).json({ success: true, message: 'Customer mode access granted' });
    });

    router.get('/test/admin-only', authenticate, requireRoles('ADMIN'), (_req, res) => {
      res.status(200).json({ success: true, message: 'Admin access granted' });
    });
  }

  return router;
}
