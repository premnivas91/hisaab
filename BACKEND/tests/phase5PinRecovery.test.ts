import request from 'supertest';
import mongoose from 'mongoose';
import argon2 from 'argon2';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { ChallengeService } from '../src/services/challenge.service';
import { PinRecoveryChallenge } from '../src/models/PinRecoveryChallenge';
import { User } from '../src/models/User';
import { RefreshToken } from '../src/models/RefreshToken';
import { hashString, signAccessToken } from '../src/utils/security';
import { firebaseAdminVerifier, EXPECTED_FIREBASE_PROJECT_ID } from '../src/services/firebaseAdmin.service';
import * as dbConfig from '../src/config/database';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3004,
  corsOrigins: [],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_test_phase5',
  jwtSecret: 'test_jwt_secret_at_least_32_characters_long_for_security',
  jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);
let mockedVerifyIdToken: jest.SpyInstance;

describe('Phase 5: Firebase Recovery Verification (/forgot-pin/verify-otp)', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    mockedVerifyIdToken = jest.spyOn(firebaseAdminVerifier, 'verifyFirebaseIdToken');
  });

  it('rejects missing mobileNumber or idToken with INVALID_INPUT', async () => {
    const res1 = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({ mobileNumber: '+919876543210' }); // missing idToken

    expect(res1.status).toBe(400);
    expect(res1.body.error.code).toBe('INVALID_INPUT');

    const res2 = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({ idToken: 'some-token' }); // missing mobileNumber

    expect(res2.status).toBe(400);
    expect(res2.body.error.code).toBe('INVALID_INPUT');
  });

  it('rejects expired Firebase ID token with INVALID_FIREBASE_TOKEN', async () => {
    mockedVerifyIdToken.mockRejectedValue({ code: 'auth/id-token-expired' });

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'expired-token',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_FIREBASE_TOKEN');
  });

  it('rejects phone mismatch with FIREBASE_PHONE_MISMATCH', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'firebase-uid-1',
      phone_number: '+919876500000',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'valid-token',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('FIREBASE_PHONE_MISMATCH');
  });

  it('rejects token missing phone claim with FIREBASE_PHONE_REQUIRED', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'firebase-uid-no-phone',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'valid-token',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('FIREBASE_PHONE_REQUIRED');
  });

  it('rejects non-existent account or unverified account with RECOVERY_UNAVAILABLE', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'firebase-uid-recovery',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    // Account not found
    jest.spyOn(User, 'findOne').mockResolvedValue(null);

    const res1 = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'valid-token',
      });

    expect(res1.status).toBe(401);
    expect(res1.body.error.code).toBe('RECOVERY_UNAVAILABLE');

    // Account found but isMobileVerified: false
    jest.spyOn(User, 'findOne').mockResolvedValue({
      _id: 'user-unverified',
      mobile: '+919876543210',
      isMobileVerified: false,
    } as any);

    const res2 = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'valid-token',
      });

    expect(res2.status).toBe(401);
    expect(res2.body.error.code).toBe('RECOVERY_UNAVAILABLE');
  });

  it('rejects Firebase UID mismatch for existing account with RECOVERY_UNAVAILABLE', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'attacker-firebase-uid',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'findOne').mockResolvedValue({
      _id: 'legit-user-id',
      mobile: '+919876543210',
      firebaseUid: 'legit-firebase-uid',
      isMobileVerified: true,
      status: 'ACTIVE',
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'attacker-token',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('RECOVERY_UNAVAILABLE');
  });

  it('issues purpose-bound PIN_RECOVERY challenge for valid verified identity', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'legit-firebase-uid',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    const mockUserId = new mongoose.Types.ObjectId();
    jest.spyOn(User, 'findOne').mockResolvedValue({
      _id: mockUserId,
      mobile: '+919876543210',
      firebaseUid: 'legit-firebase-uid',
      isMobileVerified: true,
      status: 'ACTIVE',
    } as any);

    let createdChallengeData: any = null;
    jest.spyOn(PinRecoveryChallenge, 'create').mockImplementation(async (data: any) => {
      createdChallengeData = data;
      return { _id: new mongoose.Types.ObjectId(), ...data };
    });

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'valid-token',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.recoveryChallenge).toBeDefined();
    expect(typeof res.body.data.recoveryChallenge).toBe('string');
    expect(res.body.data.recoveryChallenge.length).toBeGreaterThanOrEqual(43);
    expect(res.body.data.expiresInSeconds).toBe(600);

    // Verify DB binding
    expect(createdChallengeData).toBeDefined();
    expect(createdChallengeData.userId).toEqual(mockUserId);
    expect(createdChallengeData.mobile).toBe('+919876543210');
    expect(createdChallengeData.firebaseUid).toBe('legit-firebase-uid');
    expect(createdChallengeData.purpose).toBe('PIN_RECOVERY');
  });
});

describe('Phase 5: PIN Reset Validation Tests (/forgot-pin/reset)', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects missing or too short challenge token with INVALID_RECOVERY_CHALLENGE', async () => {
    const res1 = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        newPin: '123456',
        confirmPin: '123456',
      });

    expect(res1.status).toBe(400);
    expect(res1.body.error.code).toBe('INVALID_RECOVERY_CHALLENGE');

    const res2 = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: 'short',
        newPin: '123456',
        confirmPin: '123456',
      });

    expect(res2.status).toBe(400);
    expect(res2.body.error.code).toBe('INVALID_RECOVERY_CHALLENGE');
  });

  it('rejects invalid PIN format (non-numeric, shorter, longer) with PIN_INVALID', async () => {
    const validChallenge = ChallengeService.generateSecureChallengeToken();

    const res1 = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: validChallenge,
        newPin: '12345',
        confirmPin: '12345',
      });
    expect(res1.status).toBe(400);
    expect(res1.body.error.code).toBe('PIN_INVALID');

    const res2 = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: validChallenge,
        newPin: '1234567',
        confirmPin: '1234567',
      });
    expect(res2.status).toBe(400);
    expect(res2.body.error.code).toBe('PIN_INVALID');

    const res3 = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: validChallenge,
        newPin: '12345x',
        confirmPin: '12345x',
      });
    expect(res3.status).toBe(400);
    expect(res3.body.error.code).toBe('PIN_INVALID');
  });

  it('rejects PIN confirmation mismatch with PIN_CONFIRMATION_MISMATCH', async () => {
    const validChallenge = ChallengeService.generateSecureChallengeToken();

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: validChallenge,
        newPin: '123456',
        confirmPin: '654321',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PIN_CONFIRMATION_MISMATCH');
  });

  it('rejects non-existent recovery challenge with INVALID_RECOVERY_CHALLENGE', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    jest.spyOn(PinRecoveryChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: rawChallenge,
        newPin: '123456',
        confirmPin: '123456',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_RECOVERY_CHALLENGE');
  });

  it('rejects challenge with purpose mismatch with CHALLENGE_PURPOSE_MISMATCH', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    jest.spyOn(PinRecoveryChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        tokenHash,
        purpose: 'REGISTRATION', // wrong purpose!
        consumedAt: null,
        expiresAt: new Date(Date.now() + 600000),
      }),
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: rawChallenge,
        newPin: '123456',
        confirmPin: '123456',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('CHALLENGE_PURPOSE_MISMATCH');
  });

  it('rejects already consumed recovery challenge with CHALLENGE_ALREADY_USED', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    jest.spyOn(PinRecoveryChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        tokenHash,
        purpose: 'PIN_RECOVERY',
        consumedAt: new Date(), // already consumed
        expiresAt: new Date(Date.now() + 600000),
      }),
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: rawChallenge,
        newPin: '123456',
        confirmPin: '123456',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('CHALLENGE_ALREADY_USED');
  });

  it('rejects expired recovery challenge with CHALLENGE_EXPIRED', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    jest.spyOn(PinRecoveryChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        tokenHash,
        purpose: 'PIN_RECOVERY',
        consumedAt: null,
        expiresAt: new Date(Date.now() - 5000), // expired
      }),
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: rawChallenge,
        newPin: '123456',
        confirmPin: '123456',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('CHALLENGE_EXPIRED');
  });
});

describe('Phase 5: Secure PIN Reset & Session Revocation (Standalone Strategy)', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(dbConfig, 'supportsTransactions').mockResolvedValue(false);
  });

  it('successfully resets PIN, updates Argon2id hash, revokes all refresh sessions, increments tokenVersion, and requires login', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);
    const mockUserId = new mongoose.Types.ObjectId();

    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      userId: mockUserId,
      mobile: '+919876543210',
      firebaseUid: 'firebase-uid-recovery',
      purpose: 'PIN_RECOVERY',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
    };

    const mockUser: any = {
      _id: mockUserId,
      mobile: '+919876543210',
      firebaseUid: 'firebase-uid-recovery',
      pinHash: await argon2.hash('111111'), // old PIN
      pinFailedAttempts: 4,
      pinLockedUntil: new Date(Date.now() + 60000), // currently locked
      tokenVersion: 2,
      save: jest.fn().mockResolvedValue(undefined),
    };

    jest.spyOn(PinRecoveryChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(mockChallenge),
    } as any);
    jest.spyOn(PinRecoveryChallenge, 'findOneAndUpdate').mockResolvedValue(mockChallenge);
    jest.spyOn(User, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(mockUser),
    } as any);

    const revokeUpdateManySpy = jest.spyOn(RefreshToken, 'updateMany').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: rawChallenge,
        newPin: '739201',
        confirmPin: '739201',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.loginRequired).toBe(true);

    // CRITICAL: Must NOT return tokens or user profile (user must authenticate with new PIN)
    expect(res.body.data.tokens).toBeUndefined();
    expect(res.body.data.user).toBeUndefined();

    // Verify Argon2id hash was updated to match the new PIN
    const isNewPinMatch = await argon2.verify(mockUser.pinHash, '739201');
    expect(isNewPinMatch).toBe(true);
    const isOldPinMatch = await argon2.verify(mockUser.pinHash, '111111');
    expect(isOldPinMatch).toBe(false);

    // Verify failed attempts & lockout state were reset
    expect(mockUser.pinFailedAttempts).toBe(0);
    expect(mockUser.pinLockedUntil).toBeUndefined();

    // Verify tokenVersion was incremented (immediately invalidating existing active Access JWTs)
    expect(mockUser.tokenVersion).toBe(3);

    // Verify all existing refresh token sessions were revoked
    expect(revokeUpdateManySpy).toHaveBeenCalledWith(
      { userId: mockUserId, isRevoked: false },
      { $set: { isRevoked: true } }
    );
  });

  it('rejects concurrent recovery requests on the same challenge with 409 RECOVERY_IN_PROGRESS', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);
    const now = new Date();

    const activelyReservedChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      userId: new mongoose.Types.ObjectId(),
      mobile: '+919876543210',
      purpose: 'PIN_RECOVERY',
      expiresAt: new Date(now.getTime() + 600000),
      reservedUntil: new Date(now.getTime() + 45000), // actively reserved for 45s
      operationId: 'concurrent-in-flight-op',
      consumedAt: null,
    };

    jest.spyOn(PinRecoveryChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(activelyReservedChallenge),
    } as any);
    jest.spyOn(User, 'findOne').mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: rawChallenge,
        newPin: '123456',
        confirmPin: '123456',
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('RECOVERY_IN_PROGRESS');
  });

  it('rejects when associated account does not exist with 404 ACCOUNT_NOT_FOUND', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      userId: new mongoose.Types.ObjectId(),
      mobile: '+919876543210',
      purpose: 'PIN_RECOVERY',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
    };

    jest.spyOn(PinRecoveryChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(mockChallenge),
    } as any);
    jest.spyOn(PinRecoveryChallenge, 'findOneAndUpdate').mockResolvedValue(mockChallenge);
    const releaseSpy = jest.spyOn(ChallengeService.prototype, 'releaseRecoveryReservation').mockResolvedValue(undefined);

    // User not found in DB
    jest.spyOn(User, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: rawChallenge,
        newPin: '123456',
        confirmPin: '123456',
      });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ACCOUNT_NOT_FOUND');
    expect(releaseSpy).toHaveBeenCalled();
  });
});

describe('Phase 5: Standalone Crash Recovery & Idempotency Tests', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(dbConfig, 'supportsTransactions').mockResolvedValue(false);
  });

  it('recovers from interruption after User PIN was updated: retry safely consumes challenge and returns success', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);
    const opId = 'interrupted-recovery-op-987';
    const mockUserId = new mongoose.Types.ObjectId();

    const previouslyReservedChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      userId: mockUserId,
      mobile: '+919876543210',
      purpose: 'PIN_RECOVERY',
      expiresAt: new Date(Date.now() + 600000),
      operationId: opId,
      consumedAt: null, // process died right before consumedAt was updated
    };

    const existingUserWithOp: any = {
      _id: mockUserId,
      mobile: '+919876543210',
      pinResetOperationId: opId,
    };

    jest.spyOn(PinRecoveryChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(previouslyReservedChallenge),
    } as any);

    jest.spyOn(User, 'findOne').mockImplementation(((query: any) => {
      if (query._id === mockUserId && query.pinResetOperationId === opId) {
        return Promise.resolve(existingUserWithOp);
      }
      return Promise.resolve(null);
    }) as any);

    const challengeConsumeSpy = jest.spyOn(PinRecoveryChallenge, 'findByIdAndUpdate').mockResolvedValue({} as any);
    const revokeSpy = jest.spyOn(RefreshToken, 'updateMany').mockResolvedValue({} as any);

    // Client retries POST /forgot-pin/reset
    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: rawChallenge,
        newPin: '123456',
        confirmPin: '123456',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.loginRequired).toBe(true);
    expect(challengeConsumeSpy).toHaveBeenCalledWith(
      previouslyReservedChallenge._id,
      expect.objectContaining({
        $set: { consumedAt: expect.any(Date) },
      })
    );
    expect(revokeSpy).toHaveBeenCalled();
  });
});

describe('Phase 5: Replica Set Transaction Strategy Tests', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(dbConfig, 'supportsTransactions').mockResolvedValue(true);
  });

  it('executes in a single MongoDB transaction when replica set support is active', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);
    const mockUserId = new mongoose.Types.ObjectId();

    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      userId: mockUserId,
      mobile: '+919876541111',
      purpose: 'PIN_RECOVERY',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
      save: jest.fn().mockResolvedValue(undefined),
    };

    const mockUser: any = {
      _id: mockUserId,
      mobile: '+919876541111',
      pinFailedAttempts: 2,
      tokenVersion: 1,
      save: jest.fn().mockResolvedValue(undefined),
    };

    const mockSession: any = {
      withTransaction: jest.fn().mockImplementation(async (cb: any) => {
        return cb();
      }),
      endSession: jest.fn().mockResolvedValue(undefined),
    };

    jest.spyOn(mongoose, 'startSession').mockResolvedValue(mockSession);

    jest.spyOn(PinRecoveryChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockResolvedValue(mockChallenge),
      }),
    } as any);

    jest.spyOn(User, 'findOne').mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockResolvedValue(mockUser),
      }),
    } as any);

    const revokeSpy = jest.spyOn(RefreshToken, 'updateMany').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: rawChallenge,
        newPin: '991122',
        confirmPin: '991122',
      });

    expect(res.status).toBe(200);
    expect(mockSession.withTransaction).toHaveBeenCalled();
    expect(mockUser.save).toHaveBeenCalledWith({ session: mockSession });
    expect(revokeSpy).toHaveBeenCalledWith(
      { userId: mockUserId, isRevoked: false },
      { $set: { isRevoked: true } },
      { session: mockSession }
    );
    expect(mockChallenge.save).toHaveBeenCalledWith({ session: mockSession });
    expect(mockSession.endSession).toHaveBeenCalled();
  });

  it('rolls back transaction on user update failure without consuming challenge', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);
    const mockUserId = new mongoose.Types.ObjectId();

    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      userId: mockUserId,
      mobile: '+919876542222',
      purpose: 'PIN_RECOVERY',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
      save: jest.fn(),
    };

    const mockUser: any = {
      _id: mockUserId,
      mobile: '+919876542222',
      save: jest.fn().mockRejectedValue(new Error('Write conflict in transaction')),
    };

    const mockSession: any = {
      withTransaction: jest.fn().mockImplementation(async (cb: any) => {
        return cb();
      }),
      endSession: jest.fn().mockResolvedValue(undefined),
    };

    jest.spyOn(mongoose, 'startSession').mockResolvedValue(mockSession);

    jest.spyOn(PinRecoveryChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockResolvedValue(mockChallenge),
      }),
    } as any);

    jest.spyOn(User, 'findOne').mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockResolvedValue(mockUser),
      }),
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/forgot-pin/reset')
      .send({
        challengeToken: rawChallenge,
        newPin: '123456',
        confirmPin: '123456',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PIN_RESET_FAILED');
    expect(mockChallenge.save).not.toHaveBeenCalled();
    expect(mockSession.endSession).toHaveBeenCalled();
  });
});
