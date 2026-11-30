import crypto from 'crypto';
import mongoose, { ClientSession, Types } from 'mongoose';
import { RegistrationChallenge, IRegistrationChallenge } from '../models/RegistrationChallenge';
import { PinRecoveryChallenge, IPinRecoveryChallenge } from '../models/PinRecoveryChallenge';
import { hashString, normalizePhoneNumber } from '../utils/security';

export class AuthError extends Error {
  code: string;
  statusCode: number;
  details?: any;

  constructor(code: string, statusCode = 400, message: string, details?: any) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, AuthError.prototype);
  }
}

export interface IssuedChallenge {
  rawChallenge: string;
  tokenHash: string;
  expiresInSeconds: number;
  expiresAt: Date;
}

export class ChallengeService {
  public static readonly CHALLENGE_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes (600 seconds)
  public static readonly CHALLENGE_BYTE_LENGTH = 32;
  public static readonly DEFAULT_RESERVATION_LEASE_MS = 60 * 1000; // 60 seconds

  /**
   * Evaluates the lifecycle state of a registration challenge:
   * ISSUED | RESERVED | CONSUMED | EXPIRED
   */
  static getLifecycleState(challenge: { consumedAt?: Date; expiresAt: Date; reservedUntil?: Date }): 'ISSUED' | 'RESERVED' | 'CONSUMED' | 'EXPIRED' {
    const now = new Date();
    if (challenge.consumedAt) return 'CONSUMED';
    if (challenge.expiresAt <= now) return 'EXPIRED';
    if (challenge.reservedUntil && challenge.reservedUntil > now) return 'RESERVED';
    return 'ISSUED';
  }

  /**
   * Generates at least 32 bytes of cryptographically secure random data,
   * returned as base64url string.
   */
  static generateSecureChallengeToken(): string {
    return crypto.randomBytes(ChallengeService.CHALLENGE_BYTE_LENGTH).toString('base64url');
  }

  /**
   * Hashes a raw challenge token using SHA-256 for secure database storage.
   */
  static hashChallenge(rawChallenge: string): string {
    if (!rawChallenge || typeof rawChallenge !== 'string' || rawChallenge.length < 32) {
      throw new AuthError('CHALLENGE_INVALID', 400, 'Invalid challenge token format.');
    }
    return hashString(rawChallenge);
  }

  /**
   * Issues a cryptographically secure, single-use, purpose-bound registration challenge.
   * Challenge is bound to normalized mobile number, Firebase UID, purpose REGISTRATION, and 10m TTL.
   */
  async createRegistrationChallenge(
    rawMobile: string,
    firebaseUid: string,
  ): Promise<IssuedChallenge> {
    const mobile = normalizePhoneNumber(rawMobile);
    if (!mobile) {
      throw new AuthError('INVALID_MOBILE_NUMBER', 400, 'Enter a valid mobile number.');
    }
    if (!firebaseUid || typeof firebaseUid !== 'string') {
      throw new AuthError('INVALID_FIREBASE_UID', 400, 'A valid Firebase UID is required.');
    }

    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = ChallengeService.hashChallenge(rawChallenge);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ChallengeService.CHALLENGE_EXPIRY_MS);

    await RegistrationChallenge.create({
      tokenHash,
      mobile,
      firebaseUid,
      purpose: 'REGISTRATION',
      expiresAt,
    });

    return {
      rawChallenge,
      tokenHash,
      expiresInSeconds: Math.floor(ChallengeService.CHALLENGE_EXPIRY_MS / 1000),
      expiresAt,
    };
  }

  /**
   * Issues a cryptographically secure, single-use, purpose-bound PIN recovery challenge.
   * Challenge is bound to userId, normalized mobile number, Firebase UID, purpose PIN_RECOVERY, and 10m TTL.
   */
  async createRecoveryChallenge(
    userId: string | Types.ObjectId,
    rawMobile: string,
    firebaseUid: string,
  ): Promise<IssuedChallenge> {
    const mobile = normalizePhoneNumber(rawMobile);
    if (!mobile) {
      throw new AuthError('INVALID_MOBILE_NUMBER', 400, 'Enter a valid mobile number.');
    }
    if (!firebaseUid || typeof firebaseUid !== 'string') {
      throw new AuthError('INVALID_FIREBASE_UID', 400, 'A valid Firebase UID is required.');
    }
    if (!userId) {
      throw new AuthError('INVALID_USER_ID', 400, 'A valid user ID is required for recovery.');
    }

    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = ChallengeService.hashChallenge(rawChallenge);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ChallengeService.CHALLENGE_EXPIRY_MS);

    await PinRecoveryChallenge.create({
      tokenHash,
      userId: new mongoose.Types.ObjectId(userId.toString()),
      mobile,
      firebaseUid,
      purpose: 'PIN_RECOVERY',
      expiresAt,
    });

    return {
      rawChallenge,
      tokenHash,
      expiresInSeconds: Math.floor(ChallengeService.CHALLENGE_EXPIRY_MS / 1000),
      expiresAt,
    };
  }

  /**
   * Validates a registration challenge without marking it consumed.
   * Verifies existence, hash, purpose, expiry, and unconsumed state.
   */
  async validateRegistrationChallenge(
    rawChallenge: string,
    expectedMobile?: string,
  ): Promise<IRegistrationChallenge> {
    const tokenHash = ChallengeService.hashChallenge(rawChallenge);
    const challenge = await RegistrationChallenge.findOne({ tokenHash }).select('+tokenHash');

    if (!challenge) {
      throw new AuthError('CHALLENGE_INVALID', 401, 'Registration challenge does not exist.');
    }
    if (challenge.purpose !== 'REGISTRATION') {
      throw new AuthError('CHALLENGE_PURPOSE_MISMATCH', 401, 'Challenge was not issued for registration.');
    }
    if (challenge.consumedAt) {
      throw new AuthError('CHALLENGE_ALREADY_USED', 401, 'Registration challenge has already been used.');
    }
    if (challenge.expiresAt <= new Date()) {
      throw new AuthError('CHALLENGE_EXPIRED', 401, 'Registration session has expired. Verify your phone again.');
    }
    if (expectedMobile) {
      const normalizedExpected = normalizePhoneNumber(expectedMobile);
      if (challenge.mobile !== normalizedExpected) {
        throw new AuthError('CHALLENGE_INVALID', 401, 'Challenge phone number mismatch.');
      }
    }

    return challenge;
  }

  /**
   * Validates a PIN recovery challenge without marking it consumed.
   */
  async validateRecoveryChallenge(
    rawChallenge: string,
    expectedMobile?: string,
  ): Promise<IPinRecoveryChallenge> {
    const tokenHash = ChallengeService.hashChallenge(rawChallenge);
    const challenge = await PinRecoveryChallenge.findOne({ tokenHash }).select('+tokenHash');

    if (!challenge) {
      throw new AuthError('CHALLENGE_INVALID', 401, 'Recovery challenge does not exist.');
    }
    if (challenge.purpose !== 'PIN_RECOVERY') {
      throw new AuthError('CHALLENGE_PURPOSE_MISMATCH', 401, 'Challenge was not issued for PIN recovery.');
    }
    if (challenge.consumedAt) {
      throw new AuthError('CHALLENGE_ALREADY_USED', 401, 'Recovery challenge has already been used.');
    }
    if (challenge.expiresAt <= new Date()) {
      throw new AuthError('CHALLENGE_EXPIRED', 401, 'Recovery session has expired. Verify your phone and try again.');
    }
    if (expectedMobile) {
      const normalizedExpected = normalizePhoneNumber(expectedMobile);
      if (challenge.mobile !== normalizedExpected) {
        throw new AuthError('CHALLENGE_INVALID', 401, 'Challenge phone number mismatch.');
      }
    }

    return challenge;
  }

  /**
   * Atomically claims and marks a registration challenge as consumed.
   * Concurrency-safe: only ONE concurrent request can successfully claim the challenge.
   */
  async claimRegistrationChallenge(
    rawChallenge: string,
    session?: ClientSession,
  ): Promise<IRegistrationChallenge> {
    const tokenHash = ChallengeService.hashChallenge(rawChallenge);
    const now = new Date();

    const query = {
      tokenHash,
      purpose: 'REGISTRATION',
      consumedAt: null,
      expiresAt: { $gt: now },
    };
    const update = { $set: { consumedAt: now } };
    const options = { new: true, ...(session ? { session } : {}) };

    const claimed = await RegistrationChallenge.findOneAndUpdate(query, update, options);
    if (!claimed) {
      const existing = await RegistrationChallenge.findOne({ tokenHash });
      if (!existing) {
        throw new AuthError('CHALLENGE_INVALID', 401, 'Registration session expired or invalid. Verify your phone again.');
      }
      if (existing.purpose !== 'REGISTRATION') {
        throw new AuthError('CHALLENGE_PURPOSE_MISMATCH', 401, 'Challenge was not issued for registration.');
      }
      if (existing.consumedAt) {
        throw new AuthError('CHALLENGE_ALREADY_USED', 401, 'Registration challenge has already been used. Please restart phone verification.');
      }
      if (existing.expiresAt <= now) {
        throw new AuthError('CHALLENGE_EXPIRED', 401, 'Registration session expired. Verify your phone again.');
      }
      throw new AuthError('CHALLENGE_INVALID', 401, 'Registration session expired or invalid. Verify your phone again.');
    }

    return claimed;
  }

  /**
   * Atomically claims and marks a PIN recovery challenge as consumed.
   */
  async claimRecoveryChallenge(
    rawChallenge: string,
    session?: ClientSession,
  ): Promise<IPinRecoveryChallenge> {
    const tokenHash = ChallengeService.hashChallenge(rawChallenge);
    const now = new Date();

    const query = {
      tokenHash,
      purpose: 'PIN_RECOVERY',
      consumedAt: null,
      expiresAt: { $gt: now },
    };
    const update = { $set: { consumedAt: now } };
    const options = { new: true, ...(session ? { session } : {}) };

    const claimed = await PinRecoveryChallenge.findOneAndUpdate(query, update, options);
    if (!claimed) {
      const existing = await PinRecoveryChallenge.findOne({ tokenHash });
      if (!existing) {
        throw new AuthError('CHALLENGE_INVALID', 401, 'Recovery session expired or invalid. Verify your phone and try again.');
      }
      if (existing.purpose !== 'PIN_RECOVERY') {
        throw new AuthError('CHALLENGE_PURPOSE_MISMATCH', 401, 'Challenge was not issued for PIN recovery.');
      }
      if (existing.consumedAt) {
        throw new AuthError('CHALLENGE_ALREADY_USED', 401, 'Recovery challenge has already been used.');
      }
      if (existing.expiresAt <= now) {
        throw new AuthError('CHALLENGE_EXPIRED', 401, 'Recovery session expired. Verify your phone and try again.');
      }
      throw new AuthError('CHALLENGE_INVALID', 401, 'Recovery session expired or invalid. Verify your phone and try again.');
    }

    return claimed;
  }

  /**
   * Concurrency-safe reservation: acquires a lease on a registration challenge for a specific operation.
   * Prevents race conditions and duplicate user creations in standalone environments.
   */
  async reserveRegistrationChallenge(
    rawChallenge: string,
    leaseDurationMs = ChallengeService.DEFAULT_RESERVATION_LEASE_MS,
  ): Promise<{ challenge: IRegistrationChallenge; operationId: string }> {
    const tokenHash = ChallengeService.hashChallenge(rawChallenge);
    const now = new Date();
    const leaseExpiry = new Date(now.getTime() + leaseDurationMs);
    const operationId = crypto.randomUUID();

    const challenge = await RegistrationChallenge.findOne({ tokenHash }).select('+tokenHash');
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

    // Active reservation check
    if (challenge.reservedUntil && challenge.reservedUntil > now) {
      throw new AuthError('REGISTRATION_IN_PROGRESS', 409, 'Registration is currently in progress. Please wait a moment or try again.');
    }

    // Atomically claim or renew reservation
    const reserved = await RegistrationChallenge.findOneAndUpdate(
      {
        tokenHash,
        purpose: 'REGISTRATION',
        consumedAt: null,
        expiresAt: { $gt: now },
        $or: [
          { reservedUntil: null },
          { reservedUntil: { $lte: now } },
        ],
      },
      {
        $set: {
          operationId,
          reservedAt: now,
          reservedUntil: leaseExpiry,
        },
      },
      { new: true }
    );

    if (!reserved) {
      const current = await RegistrationChallenge.findOne({ tokenHash });
      if (!current) throw new AuthError('INVALID_REGISTRATION_CHALLENGE', 401, 'Registration challenge does not exist.');
      if (current.consumedAt) throw new AuthError('CHALLENGE_ALREADY_USED', 401, 'Registration challenge has already been used.');
      if (current.expiresAt <= now) throw new AuthError('CHALLENGE_EXPIRED', 401, 'Registration session has expired. Verify your phone again.');
      throw new AuthError('REGISTRATION_IN_PROGRESS', 409, 'Registration is currently in progress. Please wait a moment or try again.');
    }

    return { challenge: reserved, operationId };
  }

  /**
   * Releases an active reservation if user creation failed before commitment.
   */
  async releaseRegistrationReservation(tokenHash: string, operationId?: string): Promise<void> {
    const query: any = { tokenHash };
    if (operationId) query.operationId = operationId;
    await RegistrationChallenge.findOneAndUpdate(query, {
      $unset: { reservedUntil: 1, reservedAt: 1, operationId: 1 },
    });
  }

  /**
   * Marks a challenge as permanently consumed upon successful registration completion.
   */
  async markRegistrationChallengeConsumed(
    tokenHash: string,
    operationId?: string,
    session?: ClientSession,
  ): Promise<IRegistrationChallenge> {
    const now = new Date();
    const query: any = { tokenHash, purpose: 'REGISTRATION', consumedAt: null };
    if (operationId) query.operationId = operationId;
    const options = { new: true, ...(session ? { session } : {}) };

    const consumed = await RegistrationChallenge.findOneAndUpdate(
      query,
      {
        $set: { consumedAt: now },
        $unset: { reservedUntil: 1 },
      },
      options
    );

    if (!consumed) {
      const existing = await RegistrationChallenge.findOne({ tokenHash });
      if (!existing) throw new AuthError('INVALID_REGISTRATION_CHALLENGE', 401, 'Registration challenge does not exist.');
      if (existing.consumedAt) throw new AuthError('CHALLENGE_ALREADY_USED', 401, 'Registration challenge has already been used.');
      if (existing.expiresAt <= now) throw new AuthError('CHALLENGE_EXPIRED', 401, 'Registration session has expired. Verify your phone again.');
      throw new AuthError('INVALID_REGISTRATION_CHALLENGE', 401, 'Registration challenge invalid.');
    }

    return consumed;
  }

  /**
   * Concurrency-safe reservation: acquires a lease on a recovery challenge for a specific operation.
   * Prevents race conditions during PIN recovery on standalone environments.
   */
  async reserveRecoveryChallenge(
    rawChallenge: string,
    leaseDurationMs = ChallengeService.DEFAULT_RESERVATION_LEASE_MS,
  ): Promise<{ challenge: IPinRecoveryChallenge; operationId: string }> {
    const tokenHash = ChallengeService.hashChallenge(rawChallenge);
    const now = new Date();
    const leaseExpiry = new Date(now.getTime() + leaseDurationMs);
    const operationId = crypto.randomUUID();

    const challenge = await PinRecoveryChallenge.findOne({ tokenHash }).select('+tokenHash');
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

    // Active reservation check
    if (challenge.reservedUntil && challenge.reservedUntil > now) {
      throw new AuthError('RECOVERY_IN_PROGRESS', 409, 'Recovery is currently in progress. Please wait a moment or try again.');
    }

    // Atomically claim or renew reservation
    const reserved = await PinRecoveryChallenge.findOneAndUpdate(
      {
        tokenHash,
        purpose: 'PIN_RECOVERY',
        consumedAt: null,
        expiresAt: { $gt: now },
        $or: [
          { reservedUntil: null },
          { reservedUntil: { $lte: now } },
        ],
      },
      {
        $set: {
          operationId,
          reservedAt: now,
          reservedUntil: leaseExpiry,
        },
      },
      { new: true }
    );

    if (!reserved) {
      const current = await PinRecoveryChallenge.findOne({ tokenHash });
      if (!current) throw new AuthError('INVALID_RECOVERY_CHALLENGE', 401, 'Recovery challenge does not exist.');
      if (current.consumedAt) throw new AuthError('CHALLENGE_ALREADY_USED', 401, 'Recovery challenge has already been used.');
      if (current.expiresAt <= now) throw new AuthError('CHALLENGE_EXPIRED', 401, 'Recovery session has expired. Verify your phone and try again.');
      throw new AuthError('RECOVERY_IN_PROGRESS', 409, 'Recovery is currently in progress. Please wait a moment or try again.');
    }

    return { challenge: reserved, operationId };
  }

  /**
   * Releases an active recovery reservation if subsequent operation fails before commitment.
   */
  async releaseRecoveryReservation(tokenHash: string, operationId?: string): Promise<void> {
    const query: any = { tokenHash };
    if (operationId) query.operationId = operationId;
    await PinRecoveryChallenge.findOneAndUpdate(query, {
      $unset: { reservedUntil: 1, reservedAt: 1, operationId: 1 },
    });
  }

  /**
   * Marks a PIN recovery challenge as permanently consumed upon successful PIN reset.
   */
  async markRecoveryChallengeConsumed(
    tokenHash: string,
    operationId?: string,
    session?: ClientSession,
  ): Promise<IPinRecoveryChallenge> {
    const now = new Date();
    const query: any = { tokenHash, purpose: 'PIN_RECOVERY', consumedAt: null };
    if (operationId) query.operationId = operationId;
    const options = { new: true, ...(session ? { session } : {}) };

    const consumed = await PinRecoveryChallenge.findOneAndUpdate(
      query,
      {
        $set: { consumedAt: now },
        $unset: { reservedUntil: 1 },
      },
      options
    );

    if (!consumed) {
      const existing = await PinRecoveryChallenge.findOne({ tokenHash });
      if (!existing) throw new AuthError('INVALID_RECOVERY_CHALLENGE', 401, 'Recovery challenge does not exist.');
      if (existing.consumedAt) throw new AuthError('CHALLENGE_ALREADY_USED', 401, 'Recovery challenge has already been used.');
      if (existing.expiresAt <= now) throw new AuthError('CHALLENGE_EXPIRED', 401, 'Recovery session has expired. Verify your phone and try again.');
      throw new AuthError('INVALID_RECOVERY_CHALLENGE', 401, 'Recovery challenge invalid.');
    }

    return consumed;
  }

  /**
   * Standalone fallback compensation: unconsumes a challenge if subsequent operation fails.
   */
  async releaseRegistrationChallenge(challengeId: string | Types.ObjectId): Promise<void> {
    await RegistrationChallenge.findByIdAndUpdate(challengeId, { $unset: { consumedAt: 1 } });
  }

  async releaseRecoveryChallenge(challengeId: string | Types.ObjectId): Promise<void> {
    await PinRecoveryChallenge.findByIdAndUpdate(challengeId, { $unset: { consumedAt: 1 } });
  }
}
