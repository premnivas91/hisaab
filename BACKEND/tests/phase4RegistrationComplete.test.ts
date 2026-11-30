import request from 'supertest';
import mongoose from 'mongoose';
import argon2 from 'argon2';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { ChallengeService } from '../src/services/challenge.service';
import { RegistrationChallenge } from '../src/models/RegistrationChallenge';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { RefreshToken } from '../src/models/RefreshToken';
import { hashString } from '../src/utils/security';
import * as dbConfig from '../src/config/database';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3003,
  corsOrigins: [],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_test_phase4',
  jwtSecret: 'test_jwt_secret_at_least_32_characters_long_for_security',
  jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);
const challengeService = new ChallengeService();

describe('Phase 4: Registration Completion Validation Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects missing or too short challenge token with INVALID_REGISTRATION_CHALLENGE', async () => {
    const res1 = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
      });

    expect(res1.status).toBe(400);
    expect(res1.body.error.code).toBe('INVALID_REGISTRATION_CHALLENGE');

    const res2 = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: 'too-short',
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
      });

    expect(res2.status).toBe(400);
    expect(res2.body.error.code).toBe('INVALID_REGISTRATION_CHALLENGE');
  });

  it('rejects invalid, short, long, or non-numeric PIN with PIN_INVALID', async () => {
    const validChallenge = ChallengeService.generateSecureChallengeToken();

    // 5 digits
    const res1 = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: validChallenge,
        pin: '12345',
        confirmPin: '12345',
        accountType: 'CUSTOMER',
      });
    expect(res1.status).toBe(400);
    expect(res1.body.error.code).toBe('PIN_INVALID');

    // 7 digits
    const res2 = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: validChallenge,
        pin: '1234567',
        confirmPin: '1234567',
        accountType: 'CUSTOMER',
      });
    expect(res2.status).toBe(400);
    expect(res2.body.error.code).toBe('PIN_INVALID');

    // non-numeric
    const res3 = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: validChallenge,
        pin: '12345a',
        confirmPin: '12345a',
        accountType: 'CUSTOMER',
      });
    expect(res3.status).toBe(400);
    expect(res3.body.error.code).toBe('PIN_INVALID');
  });

  it('rejects PIN confirmation mismatch with PIN_CONFIRMATION_MISMATCH', async () => {
    const validChallenge = ChallengeService.generateSecureChallengeToken();

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: validChallenge,
        pin: '123456',
        confirmPin: '654321',
        accountType: 'CUSTOMER',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PIN_CONFIRMATION_MISMATCH');
  });

  it('rejects invalid or unsupported account type with INVALID_ACCOUNT_TYPE', async () => {
    const validChallenge = ChallengeService.generateSecureChallengeToken();

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: validChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'SUPER_ADMIN',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ACCOUNT_TYPE');
  });

  it('rejects non-existent challenge token with INVALID_REGISTRATION_CHALLENGE', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: 'Test Customer',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_REGISTRATION_CHALLENGE');
  });

  it('rejects challenge with purpose mismatch with CHALLENGE_PURPOSE_MISMATCH', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        tokenHash,
        purpose: 'PIN_RECOVERY',
        consumedAt: null,
        expiresAt: new Date(Date.now() + 600000),
      }),
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: 'Test Customer',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('CHALLENGE_PURPOSE_MISMATCH');
  });

  it('rejects already consumed challenge with CHALLENGE_ALREADY_USED', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        tokenHash,
        purpose: 'REGISTRATION',
        consumedAt: new Date(),
        expiresAt: new Date(Date.now() + 600000),
      }),
    } as any);
    jest.spyOn(User, 'findOne').mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: 'Test Customer',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('CHALLENGE_ALREADY_USED');
  });

  it('rejects expired challenge with CHALLENGE_EXPIRED', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        tokenHash,
        purpose: 'REGISTRATION',
        consumedAt: null,
        expiresAt: new Date(Date.now() - 5000),
      }),
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: 'Test Customer',
      });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('CHALLENGE_EXPIRED');
  });
});

describe('Phase 4: Account Creation & Session Issuance (Standalone Strategy)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(dbConfig, 'supportsTransactions').mockResolvedValue(false);
  });

  it('successfully creates Customer account, hashes PIN with Argon2id, excludes PIN, and issues session', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      mobile: '+919876543210',
      firebaseUid: 'firebase-cust-uid',
      purpose: 'REGISTRATION',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
    };

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(mockChallenge),
    } as any);
    jest.spyOn(RegistrationChallenge, 'findOneAndUpdate').mockResolvedValue(mockChallenge);
    jest.spyOn(RegistrationChallenge, 'findByIdAndUpdate').mockResolvedValue(mockChallenge);
    jest.spyOn(User, 'findOne').mockResolvedValue(null);

    let createdUserData: any = null;
    const mockUser: any = {
      _id: new mongoose.Types.ObjectId(),
      mobile: '+919876543210',
      firebaseUid: 'firebase-cust-uid',
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      isOnboarded: false,
      status: 'ACTIVE',
      tokenVersion: 0,
      pinFailedAttempts: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    jest.spyOn(User, 'create').mockImplementation(async (data: any) => {
      createdUserData = data;
      return {
        ...mockUser,
        ...data,
      };
    });
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '849201',
        confirmPin: '849201',
        accountType: 'CUSTOMER',
        fullName: 'Sunil Kumar',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toBeDefined();
    expect(res.body.data.user.roles).toEqual(['CUSTOMER']);
    expect(res.body.data.user.accountType).toBe('CUSTOMER');
    expect(res.body.data.user.mobile).toBe('+919876543210');
    expect(res.body.data.user.isOnboarded).toBe(true);
    expect(res.body.data.user.name).toBe('Sunil Kumar');

    // Strict Security Assertions
    expect(res.body.data.user.pinHash).toBeUndefined();
    expect(res.body.data.user.pin).toBeUndefined();
    expect(res.body.data.tokens.accessToken).toBeDefined();
    expect(res.body.data.tokens.refreshToken).toBeDefined();

    // Verify Argon2id hash was stored
    expect(createdUserData).toBeDefined();
    expect(createdUserData.pinHash).toBeDefined();
    expect(createdUserData.pinHash).not.toBe('849201');
    const isArgon2Match = await argon2.verify(createdUserData.pinHash, '849201');
    expect(isArgon2Match).toBe(true);

    // Verify cookies set
    const rawCookies = res.headers['set-cookie'];
    const cookies: string[] = Array.isArray(rawCookies) ? rawCookies : (rawCookies ? [rawCookies] : []);
    expect(cookies.some((c: string) => c.includes('accessToken'))).toBe(true);
    expect(cookies.some((c: string) => c.includes('refreshToken'))).toBe(true);
  });

  it('successfully creates Shop Owner account with [CUSTOMER, SHOP_OWNER] roles', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      mobile: '+919876540001',
      firebaseUid: 'firebase-shop-uid',
      purpose: 'REGISTRATION',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
    };

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(mockChallenge),
    } as any);
    jest.spyOn(RegistrationChallenge, 'findOneAndUpdate').mockResolvedValue(mockChallenge);
    jest.spyOn(RegistrationChallenge, 'findByIdAndUpdate').mockResolvedValue(mockChallenge);
    jest.spyOn(User, 'findOne').mockResolvedValue(null);

    const mockShopId = new mongoose.Types.ObjectId();
    jest.spyOn(Shop, 'create').mockResolvedValue({
      _id: mockShopId,
      name: 'Ramesh Kirana Store',
      isPrimary: true,
      status: 'ACTIVE',
    } as any);

    let createdRoles: any = null;
    jest.spyOn(User, 'create').mockImplementation(async (data: any) => {
      createdRoles = data.roles;
      return {
        _id: new mongoose.Types.ObjectId(),
        ...data,
      };
    });
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '998877',
        confirmPin: '998877',
        accountType: 'SHOP_OWNER',
        shopName: 'Ramesh Kirana Store',
        shopCategory: 'Grocery / Kirana Store',
        shopAddress: {
          line1: 'Shop No. 10',
          area: 'Civil Lines',
          city: 'Jaipur',
          state: 'Rajasthan',
          pincode: '302001',
        },
      });

    expect(res.status).toBe(201);
    expect(createdRoles).toEqual(['CUSTOMER', 'SHOP_OWNER']);
    expect(res.body.data.user.roles).toContain('CUSTOMER');
    expect(res.body.data.user.roles).toContain('SHOP_OWNER');
    expect(res.body.data.user.accountType).toBe('SHOP_OWNER');
    expect(res.body.data.user.isOnboarded).toBe(true);
  });

  it('rejects duplicate accounts when mobile or Firebase UID exists with 409 ACCOUNT_ALREADY_EXISTS', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      mobile: '+919876543210',
      firebaseUid: 'firebase-existing-uid',
      purpose: 'REGISTRATION',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
    };

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(mockChallenge),
    } as any);
    // User already exists
    jest.spyOn(User, 'findOne').mockResolvedValue({
      _id: 'existing-id',
      mobile: '+919876543210',
    } as any);

    const userCreateSpy = jest.spyOn(User, 'create');

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: 'Test Customer',
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_ALREADY_EXISTS');
    expect(userCreateSpy).not.toHaveBeenCalled();
  });

  it('rejects concurrent registration requests on the same challenge with 409 REGISTRATION_IN_PROGRESS', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    const now = new Date();
    // Challenge is already reserved by an active in-flight request
    const activelyReservedChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      mobile: '+919876543210',
      firebaseUid: 'firebase-uid-1',
      purpose: 'REGISTRATION',
      expiresAt: new Date(now.getTime() + 600000),
      reservedUntil: new Date(now.getTime() + 45000), // actively reserved for 45 more seconds
      operationId: 'other-in-flight-operation-id',
      consumedAt: null,
    };

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(activelyReservedChallenge),
    } as any);
    jest.spyOn(User, 'findOne').mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: 'Test Customer',
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('REGISTRATION_IN_PROGRESS');
  });

  it('handles duplicate key error (code 11000) during User.create cleanly with 409 ACCOUNT_ALREADY_EXISTS', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      mobile: '+919876543210',
      firebaseUid: 'firebase-uid-race',
      purpose: 'REGISTRATION',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
    };

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(mockChallenge),
    } as any);
    jest.spyOn(RegistrationChallenge, 'findOneAndUpdate').mockResolvedValue(mockChallenge);
    const releaseSpy = jest.spyOn(ChallengeService.prototype, 'releaseRegistrationReservation').mockResolvedValue(undefined);
    jest.spyOn(User, 'findOne').mockResolvedValue(null);

    // Simulate MongoDB unique index duplicate key error on concurrent write
    const dupKeyError: any = new Error('E11000 duplicate key error');
    dupKeyError.code = 11000;
    jest.spyOn(User, 'create').mockRejectedValue(dupKeyError);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: 'Test Customer',
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_ALREADY_EXISTS');
    expect(releaseSpy).toHaveBeenCalled();
  });
});

describe('Phase 4: Standalone Crash Recovery & Idempotency Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(dbConfig, 'supportsTransactions').mockResolvedValue(false);
  });

  it('recovers from interruption after User was created: retry completes challenge and returns session without duplicate user', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);
    const opId = 'interrupted-op-uuid-1234';

    const previouslyReservedChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      mobile: '+919876543210',
      firebaseUid: 'firebase-uid-recovered',
      purpose: 'REGISTRATION',
      expiresAt: new Date(Date.now() + 600000),
      operationId: opId,
      consumedAt: null, // process died right before consumedAt was updated
    };

    const existingCreatedUser: any = {
      _id: new mongoose.Types.ObjectId(),
      mobile: '+919876543210',
      firebaseUid: 'firebase-uid-recovered',
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      isOnboarded: false,
      status: 'ACTIVE',
      tokenVersion: 0,
      registrationOperationId: opId,
    };

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(previouslyReservedChallenge),
    } as any);

    // Finding user by registrationOperationId
    jest.spyOn(User, 'findOne').mockImplementation(((query: any) => {
      if (query.registrationOperationId === opId) {
        return Promise.resolve(existingCreatedUser);
      }
      return Promise.resolve(null);
    }) as any);

    const challengeConsumeSpy = jest.spyOn(RegistrationChallenge, 'findByIdAndUpdate').mockResolvedValue({} as any);
    const userCreateSpy = jest.spyOn(User, 'create');
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    // Client retries POST /register/complete
    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: 'Test Customer',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.mobile).toBe('+919876543210');
    expect(res.body.data.tokens.accessToken).toBeDefined();

    // CRITICAL: NO duplicate User was created
    expect(userCreateSpy).not.toHaveBeenCalled();
    // Challenge was marked consumed
    expect(challengeConsumeSpy).toHaveBeenCalledWith(
      previouslyReservedChallenge._id,
      expect.objectContaining({
        $set: { consumedAt: expect.any(Date) },
      })
    );
  });

  it('allows safe retry when previous reservation expired without creating user', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);
    const oldExpiredDate = new Date(Date.now() - 30000); // reservation expired 30s ago

    const abandonedReservationChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      mobile: '+919876549999',
      firebaseUid: 'firebase-uid-abandoned',
      purpose: 'REGISTRATION',
      expiresAt: new Date(Date.now() + 500000), // overall challenge still valid for 500s
      operationId: 'abandoned-op-id',
      reservedUntil: oldExpiredDate, // reservation lease expired
      consumedAt: null,
    };

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(abandonedReservationChallenge),
    } as any);
    jest.spyOn(RegistrationChallenge, 'findOneAndUpdate').mockResolvedValue({
      ...abandonedReservationChallenge,
      reservedUntil: new Date(Date.now() + 60000),
    });
    jest.spyOn(RegistrationChallenge, 'findByIdAndUpdate').mockResolvedValue({} as any);
    jest.spyOn(User, 'findOne').mockResolvedValue(null);

    let createdUser: any = null;
    jest.spyOn(User, 'create').mockImplementation(async (data: any) => {
      createdUser = data;
      return { _id: new mongoose.Types.ObjectId(), ...data };
    });
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '654321',
        confirmPin: '654321',
        accountType: 'CUSTOMER',
        fullName: 'Retry Customer',
      });

    expect(res.status).toBe(201);
    expect(createdUser).toBeDefined();
    expect(createdUser.mobile).toBe('+919876549999');
  });
});

describe('Phase 4: Replica Set Transaction Strategy Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(dbConfig, 'supportsTransactions').mockResolvedValue(true);
  });

  it('executes in a single MongoDB transaction when replica set support is active', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      mobile: '+919876541111',
      firebaseUid: 'firebase-tx-uid',
      purpose: 'REGISTRATION',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
      save: jest.fn().mockResolvedValue(undefined),
    };

    const mockSession: any = {
      withTransaction: jest.fn().mockImplementation(async (cb: any) => {
        return cb();
      }),
      endSession: jest.fn().mockResolvedValue(undefined),
    };

    jest.spyOn(mongoose, 'startSession').mockResolvedValue(mockSession);

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockResolvedValue(mockChallenge),
      }),
    } as any);

    jest.spyOn(User, 'findOne').mockReturnValue({
      session: jest.fn().mockResolvedValue(null),
    } as any);

    const mockUser: any = {
      _id: new mongoose.Types.ObjectId(),
      mobile: '+919876541111',
      firebaseUid: 'firebase-tx-uid',
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      tokenVersion: 0,
    };

    jest.spyOn(User, 'create').mockResolvedValue([mockUser] as any);
    jest.spyOn(RefreshToken, 'create').mockResolvedValue([{} as any] as any);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: 'Test Customer',
      });

    expect(res.status).toBe(201);
    expect(mockSession.withTransaction).toHaveBeenCalled();
    expect(mockChallenge.save).toHaveBeenCalledWith({ session: mockSession });
    expect(mockChallenge.consumedAt).toBeDefined();
    expect(mockSession.endSession).toHaveBeenCalled();
  });

  it('rolls back transaction on user creation failure without consuming challenge', async () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);

    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      mobile: '+919876542222',
      firebaseUid: 'firebase-tx-fail',
      purpose: 'REGISTRATION',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
      save: jest.fn(),
    };

    const mockSession: any = {
      withTransaction: jest.fn().mockImplementation(async (cb: any) => {
        return cb();
      }),
      endSession: jest.fn().mockResolvedValue(undefined),
    };

    jest.spyOn(mongoose, 'startSession').mockResolvedValue(mockSession);

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockResolvedValue(mockChallenge),
      }),
    } as any);

    jest.spyOn(User, 'findOne').mockReturnValue({
      session: jest.fn().mockResolvedValue(null),
    } as any);

    // Fail user creation
    jest.spyOn(User, 'create').mockRejectedValue(new Error('Write concern timeout in transaction'));

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: 'Test Customer',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('REGISTRATION_COMPLETION_FAILED');
    // Challenge was NOT saved as consumed
    expect(mockChallenge.save).not.toHaveBeenCalled();
    expect(mockSession.endSession).toHaveBeenCalled();
  });
});

describe('Phase 8 & 9: Conditional Mandatory Registration Profile Validation Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(dbConfig, 'supportsTransactions').mockResolvedValue(false);
  });

  const setupValidMockChallenge = () => {
    const rawChallenge = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(rawChallenge);
    const mockChallenge: any = {
      _id: new mongoose.Types.ObjectId(),
      tokenHash,
      mobile: '+919876543210',
      firebaseUid: 'firebase-valid-uid',
      purpose: 'REGISTRATION',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
    };

    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(mockChallenge),
    } as any);
    jest.spyOn(RegistrationChallenge, 'findOneAndUpdate').mockResolvedValue(mockChallenge);
    jest.spyOn(RegistrationChallenge, 'findByIdAndUpdate').mockResolvedValue(mockChallenge);
    jest.spyOn(User, 'findOne').mockResolvedValue(null);
    return { rawChallenge, mockChallenge };
  };

  it('rejects CUSTOMER registration when fullName is missing with 400 INVALID_FULL_NAME', async () => {
    const { rawChallenge } = setupValidMockChallenge();

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_FULL_NAME');
  });

  it('rejects CUSTOMER registration when fullName is whitespace-only with 400 INVALID_FULL_NAME', async () => {
    const { rawChallenge } = setupValidMockChallenge();

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'CUSTOMER',
        fullName: '   ',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_FULL_NAME');
  });

  it('rejects SHOP_OWNER registration when shopName is missing or short with 400 INVALID_SHOP_NAME', async () => {
    const { rawChallenge } = setupValidMockChallenge();

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'SHOP_OWNER',
        shopName: 'A',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SHOP_NAME');
  });

  it('rejects SHOP_OWNER registration when shopCategory is missing with 400 INVALID_SHOP_CATEGORY', async () => {
    const { rawChallenge } = setupValidMockChallenge();

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'SHOP_OWNER',
        shopName: 'Valid Shop Name',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SHOP_CATEGORY');
  });

  it('rejects SHOP_OWNER registration with category Other when categoryDescription is missing with 400 INVALID_CATEGORY_DESCRIPTION', async () => {
    const { rawChallenge } = setupValidMockChallenge();

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'SHOP_OWNER',
        shopName: 'Valid Shop Name',
        shopCategory: 'Other',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_CATEGORY_DESCRIPTION');
  });

  it('rejects SHOP_OWNER registration when shopAddress is missing or invalid PIN with 400 INVALID_SHOP_ADDRESS', async () => {
    const { rawChallenge } = setupValidMockChallenge();

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'SHOP_OWNER',
        shopName: 'Valid Shop Name',
        shopCategory: 'Grocery / Kirana Store',
        shopAddress: {
          line1: 'Shop 1',
          area: 'Bapu Nagar',
          city: 'Jaipur',
          state: 'Rajasthan',
          pincode: '123', // invalid PIN
        },
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SHOP_ADDRESS');
  });

  it('creates primary Shop and links to User when SHOP_OWNER registration completes with valid details', async () => {
    const { rawChallenge } = setupValidMockChallenge();

    const mockShopId = new mongoose.Types.ObjectId();
    let createdShopData: any = null;
    jest.spyOn(Shop, 'create').mockImplementation(async (data: any) => {
      createdShopData = data;
      return { _id: mockShopId, ...data };
    });

    let createdUserData: any = null;
    jest.spyOn(User, 'create').mockImplementation(async (data: any) => {
      createdUserData = data;
      return { _id: new mongoose.Types.ObjectId(), ...data };
    });
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/register/complete')
      .send({
        challengeToken: rawChallenge,
        pin: '123456',
        confirmPin: '123456',
        accountType: 'SHOP_OWNER',
        shopName: 'Ramesh General Store',
        shopCategory: 'Grocery / Kirana Store',
        name: 'Ramesh Kumar',
        shopAddress: {
          line1: 'Shop 5, Main Bazar',
          area: 'Bapu Nagar',
          city: 'Jaipur',
          state: 'Rajasthan',
          pincode: '302015',
        },
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.roles).toContain('CUSTOMER');
    expect(res.body.data.user.roles).toContain('SHOP_OWNER');
    expect(res.body.data.user.isOnboarded).toBe(true);
    expect(createdShopData).toBeDefined();
    expect(createdShopData.name).toBe('Ramesh General Store');
    expect(createdShopData.category).toBe('Grocery / Kirana Store');
    expect(createdShopData.isPrimary).toBe(true);
    expect(createdUserData.primaryShopId).toEqual(mockShopId);
  });
});
