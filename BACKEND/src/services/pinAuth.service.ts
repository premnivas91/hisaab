import argon2 from 'argon2';
import { User, IUser } from '../models/User';
import { RefreshToken } from '../models/RefreshToken';
import { normalizePhoneNumber } from '../utils/security';
import { logAuthTiming } from '../utils/authTiming';

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;
const MAX_FAILURES = 5;
const BASE_LOCK_MS = 30_000;
const MAX_LOCK_MS = 24 * 60 * 60 * 1000;

export type PinAuthResult =
  | { status: 'OK'; userId: string; user: IUser }
  | { status: 'INVALID_CREDENTIALS' }
  | { status: 'LOCKED'; retryAfterSeconds: number }
  | { status: 'PIN_NOT_SET' }
  | { status: 'AUTH_MIGRATION_REQUIRED'; migrationStatus: 'UNMIGRATED' | 'FIREBASE_ONLY' };

export class PinAuthService {
  async changePin(userId: string, currentPin: string, newPin: string): Promise<boolean> {
    if (!/^\d{6}$/.test(currentPin) || !/^\d{6}$/.test(newPin) || currentPin === newPin) return false;
    const user = await User.findById(userId).select('+pinHash');
    if (!user?.pinHash || !(await argon2.verify(user.pinHash, currentPin))) return false;
    user.pinHash = await argon2.hash(newPin, ARGON2_OPTIONS);
    user.pinUpdatedAt = new Date();
    user.pinFailedAttempts = 0;
    user.pinLockedUntil = undefined;
    await user.save();
    // Revoke other sessions and current session as well; a fresh login is required.
    await User.findByIdAndUpdate(user._id, { $inc: { tokenVersion: 1 } });
    await RefreshToken.updateMany({ userId: user._id }, { $set: { isRevoked: true } });
    return true;
  }

  async hashPin(pin: string): Promise<string> {
    if (!/^\d{6}$/.test(pin)) throw new Error('PIN must contain exactly six digits.');
    return argon2.hash(pin, ARGON2_OPTIONS);
  }
  async migrateAuthenticatedUser(userId: string, pin: string): Promise<'PIN_SET' | 'ALREADY_SET' | 'NOT_ELIGIBLE'> {
    if (!/^\d{6}$/.test(pin)) throw new Error('PIN must contain exactly six digits.');

    // Eligibility check: must be active, have a Firebase UID, and have a verified mobile number.
    const user = await User.findById(userId).select('+pinHash');
    if (!user || user.status !== 'ACTIVE' || !user.firebaseUid || !user.isMobileVerified) return 'NOT_ELIGIBLE';

    // Check if PIN is already set before hashing (fast path).
    if (user.pinHash) return 'ALREADY_SET';

    const pinHash = await argon2.hash(pin, ARGON2_OPTIONS);
    const now = new Date();

    // Atomic conditional update: only sets pinHash if it is not already set.
    // This prevents two concurrent migration requests from overwriting each other.
    const updated = await User.findOneAndUpdate(
      {
        _id: user._id,
        status: 'ACTIVE',
        $or: [{ pinHash: { $exists: false } }, { pinHash: null }],
      },
      {
        $set: {
          pinHash,
          pinSetAt: now,
          pinFailedAttempts: 0,
          authMigrationStatus: 'PIN_ENABLED',
        },
        $unset: { pinLockedUntil: 1 },
      },
      { new: true }
    );

    if (!updated) {
      // Another concurrent request won the race and already set a PIN.
      return 'ALREADY_SET';
    }

    return 'PIN_SET';
  }

  async setPinAfterVerifiedIdentity(rawMobile: string, pin: string): Promise<void> {
    if (!/^\d{6}$/.test(pin)) throw new Error('PIN must contain exactly six digits.');
    const mobile = normalizePhoneNumber(rawMobile);
    if (!mobile) throw new Error('Enter a valid phone number.');

    // This method deliberately requires the caller to have already completed a trusted
    // identity verification. It does not create accounts or grant roles.
    const user = await User.findOne({ mobile }).select('+pinHash');
    if (!user) throw new Error('Verified account not found.');

    const now = new Date();
    user.pinHash = await argon2.hash(pin, ARGON2_OPTIONS);
    user.pinSetAt = now;
    user.pinUpdatedAt = user.pinUpdatedAt ? now : undefined;
    user.pinFailedAttempts = 0;
    user.pinLockedUntil = undefined;
    user.authMigrationStatus = 'PIN_ENABLED';
    await user.save();
  }

  async verifyLogin(rawMobile: string, pin: string): Promise<PinAuthResult> {
    const started = Date.now();
    const mobile = normalizePhoneNumber(rawMobile);
    if (!mobile || !/^\d{6}$/.test(pin)) return { status: 'INVALID_CREDENTIALS' };

    const lookupStarted = Date.now();
    const user = await User.findOne({ mobile }).select('+pinHash +pinFailedAttempts +pinLockedUntil');
    const mongoMs = Date.now() - lookupStarted;
    if (!user) {
      logAuthTiming('pin_login', { mongoMs, totalMs: Date.now() - started });
      return { status: 'INVALID_CREDENTIALS' };
    }

    // Migration status handling: unmigrated and firebase-only users cannot log in with PIN
    if (user.authMigrationStatus === 'UNMIGRATED') {
      return { status: 'AUTH_MIGRATION_REQUIRED', migrationStatus: 'UNMIGRATED' };
    }
    if (user.authMigrationStatus === 'FIREBASE_ONLY') {
      return { status: 'AUTH_MIGRATION_REQUIRED', migrationStatus: 'FIREBASE_ONLY' };
    }
    if (!user.pinHash) {
      return { status: 'PIN_NOT_SET' };
    }

    const now = new Date();
    if (user.pinLockedUntil && user.pinLockedUntil > now) {
      return { status: 'LOCKED', retryAfterSeconds: Math.ceil((user.pinLockedUntil.getTime() - now.getTime()) / 1000) };
    }

    const argonStarted = Date.now();
    const valid = await argon2.verify(user.pinHash, pin);
    const argonMs = Date.now() - argonStarted;
    if (!valid) {
      // Atomic increment prevents race conditions across concurrent failed attempts
      const updatedUser = await User.findOneAndUpdate(
        { _id: user._id },
        { $inc: { pinFailedAttempts: 1 } },
        { new: true, select: '+pinFailedAttempts +pinLockedUntil' }
      );
      const failedAttempts = updatedUser?.pinFailedAttempts ?? ((user.pinFailedAttempts || 0) + 1);

      if (failedAttempts >= MAX_FAILURES) {
        const exponent = Math.min(failedAttempts - MAX_FAILURES, 11);
        const lockMs = Math.min(BASE_LOCK_MS * (2 ** exponent), MAX_LOCK_MS);
        const pinLockedUntil = new Date(now.getTime() + lockMs);
        await User.findByIdAndUpdate(user._id, { $set: { pinLockedUntil } });
        return { status: 'LOCKED', retryAfterSeconds: Math.ceil(lockMs / 1000) };
      }

      logAuthTiming('pin_login', { mongoMs, argonMs, totalMs: Date.now() - started });
      return { status: 'INVALID_CREDENTIALS' };
    }

    user.pinFailedAttempts = 0;
    user.pinLockedUntil = undefined;
    user.lastLoginAt = now;
    const writeStarted = Date.now();
    await user.save();
    logAuthTiming('pin_login', {
      mongoMs,
      argonMs,
      loginWriteMs: Date.now() - writeStarted,
      totalMs: Date.now() - started,
    });
    return { status: 'OK', userId: user._id.toString(), user };
  }
}
