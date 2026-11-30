/**
 * Phase 7: Canonical PIN Login, Lockout Protection & Session Security Tests
 *
 * Verifies:
 * - Canonical POST /api/v1/auth/pin/login & Legacy POST /api/v1/auth/login
 * - Argon2id PIN verification with constant-time comparison
 * - Mobile number normalization and dual payload key support (mobile / mobileNumber)
 * - Account enumeration defense (indistinguishable invalid credentials)
 * - Migration status enforcement: PIN_ENABLED vs UNMIGRATED vs FIREBASE_ONLY
 * - Lockout protection: 5 failed attempts threshold, exponential backoff, auto-reset on success
 * - Concurrency protection on failed attempts and token rotation
 * - Session issuance, tokenVersion enforcement, 15m access / 7d refresh tokens
 * - Refresh token rotation, replay detection, family revocation
 * - Logout and logout-all session invalidation
 * - Role preservation (CUSTOMER always retained, SHOP_OWNER intact)
 */

import request from 'supertest';
import mongoose from 'mongoose';
import argon2 from 'argon2';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { RefreshToken } from '../src/models/RefreshToken';
import { hashString, signAccessToken } from '../src/utils/security';
import { PinAuthService } from '../src/services/pinAuth.service';

// Mock CustomerIdentityService so it never touches MongoDB
jest.mock('../src/services/customerIdentity.service', () => ({
  CustomerIdentityService: jest.fn().mockImplementation(() => ({
    linkProvisionalCustomersToUser: jest.fn().mockResolvedValue(undefined),
  })),
}));

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3007,
  corsOrigins: [],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_test_phase7',
  jwtSecret: 'test_jwt_secret_at_least_32_characters_long_for_security',
  jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);
const pinAuthService = new PinAuthService();

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function chainableMock(returnVal: any) {
  return { select: jest.fn().mockResolvedValue(returnVal) } as any;
}

function makeMockUser(overrides: Partial<any> = {}): any {
  const id = new mongoose.Types.ObjectId();
  return {
    _id: id,
    id: id.toString(),
    mobile: '+919876543210',
    firebaseUid: 'firebase-uid-test',
    roles: ['CUSTOMER'],
    accountType: 'CUSTOMER',
    activeMode: 'CUSTOMER',
    isOnboarded: true,
    status: 'ACTIVE',
    tokenVersion: 0,
    isMobileVerified: true,
    pinHash: undefined,
    authMigrationStatus: 'PIN_ENABLED',
    pinFailedAttempts: 0,
    pinLockedUntil: undefined,
    primaryShopId: undefined,
    createdAt: new Date(),
    updatedAt: new Date(),
    save: jest.fn().mockResolvedValue(undefined),
    toJSON() {
      const copy = { ...this };
      delete copy.pinHash;
      delete copy.tokenVersion;
      delete copy.pinFailedAttempts;
      delete copy.pinLockedUntil;
      return copy;
    },
    ...overrides,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Suite 1: Canonical & Legacy PIN Login
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 7 Suite 1: Canonical & Legacy PIN Login', () => {
  let validPinHash: string;
  const testPin = '123456';

  beforeAll(async () => {
    validPinHash = await pinAuthService.hashPin(testPin);
  });

  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('authenticates valid Customer via canonical POST /api/v1/auth/pin/login', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876543210',
      pinHash: validPinHash,
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      authMigrationStatus: 'PIN_ENABLED',
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(User, 'findById').mockResolvedValue(mockUser);
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: testPin });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.mobile).toBe('+919876543210');
    expect(res.body.data.user.roles).toEqual(['CUSTOMER']);
    expect(res.body.data.user.accountType).toBe('CUSTOMER');
    expect(res.body.data.user.authMigrationStatus).toBe('PIN_ENABLED');
    expect(res.body.data.tokens.accessToken).toBeDefined();
    expect(res.body.data.tokens.refreshToken).toBeDefined();
    expect(res.body.data.tokens.expiresIn).toBe(15 * 60);

    // Verify sensitive fields excluded
    expect(res.body.data.user.pinHash).toBeUndefined();
    expect(res.body.data.user.tokenVersion).toBeUndefined();
    expect(res.body.data.user.pinFailedAttempts).toBeUndefined();
    expect(res.body.data.user.pinLockedUntil).toBeUndefined();
  });

  it('authenticates valid Shop Owner via canonical POST /api/v1/auth/pin/login and preserves shop role', async () => {
    const userId = new mongoose.Types.ObjectId();
    const shopId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876543210',
      pinHash: validPinHash,
      roles: ['CUSTOMER', 'SHOP_OWNER'],
      accountType: 'SHOP_OWNER',
      activeMode: 'SHOP_OWNER',
      primaryShopId: shopId,
      authMigrationStatus: 'PIN_ENABLED',
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(User, 'findById').mockResolvedValue(mockUser);
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: testPin });

    expect(res.status).toBe(200);
    expect(res.body.data.user.roles).toContain('SHOP_OWNER');
    expect(res.body.data.user.roles).toContain('CUSTOMER');
    expect(res.body.data.user.accountType).toBe('SHOP_OWNER');
    expect(res.body.data.user.primaryShopId).toBe(shopId.toString());
  });

  it('legacy POST /api/v1/auth/login works identically to /pin/login', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876543210',
      pinHash: validPinHash,
      roles: ['CUSTOMER'],
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(User, 'findById').mockResolvedValue(mockUser);
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile: '+919876543210', pin: testPin });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.tokens.accessToken).toBeDefined();
  });

  it('normalizes 10-digit mobile number to E.164 (+91)', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876543210',
      pinHash: validPinHash,
    });

    const findOneSpy = jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(User, 'findById').mockResolvedValue(mockUser);
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '9876543210', pin: testPin });

    expect(res.status).toBe(200);
    expect(findOneSpy).toHaveBeenCalledWith({ mobile: '+919876543210' });
  });

  it('accepts both "mobile" and "mobileNumber" field names', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876543210',
      pinHash: validPinHash,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(User, 'findById').mockResolvedValue(mockUser);
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    // Using "mobile"
    const resMobile = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobile: '+919876543210', pin: testPin });
    expect(resMobile.status).toBe(200);

    // Using "mobileNumber"
    const resMobileNumber = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: testPin });
    expect(resMobileNumber.status).toBe(200);
  });

  it('rejects missing mobile number with 400 INVALID_INPUT', async () => {
    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ pin: '123456' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });

  it('rejects missing PIN with 400 INVALID_INPUT', async () => {
    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });

  it('rejects invalid PIN formats with 400 INVALID_PIN', async () => {
    const invalidPins = ['123', '12345', '1234567', 'abcdef', '12a456'];
    for (const badPin of invalidPins) {
      const res = await request(app)
        .post('/api/v1/auth/pin/login')
        .send({ mobileNumber: '+919876543210', pin: badPin });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PIN');
    }
  });

  it('returns indistinguishable 401 INVALID_CREDENTIALS for unknown mobile number', async () => {
    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(null));

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919999999999', pin: testPin });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(res.body.error.message).toBe('Mobile number or PIN is incorrect, or sign-in is temporarily unavailable.');
  });

  it('returns indistinguishable 401 INVALID_CREDENTIALS for incorrect PIN', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876543210',
      pinHash: validPinHash,
      pinFailedAttempts: 0,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue({
      ...mockUser,
      pinFailedAttempts: 1,
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '999999' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite 2: Authentication Migration Status Rules
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 7 Suite 2: Migration Status Rules', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects PIN login for UNMIGRATED account with 403 AUTH_MIGRATION_REQUIRED', async () => {
    const mockUser = makeMockUser({
      authMigrationStatus: 'UNMIGRATED',
      pinHash: undefined,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '123456' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('AUTH_MIGRATION_REQUIRED');
    expect(res.body.error.migrationStatus).toBe('UNMIGRATED');
  });

  it('rejects PIN login for FIREBASE_ONLY account with 403 AUTH_MIGRATION_REQUIRED', async () => {
    const mockUser = makeMockUser({
      authMigrationStatus: 'FIREBASE_ONLY',
      firebaseUid: 'fb-uid-123',
      pinHash: undefined,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '123456' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('AUTH_MIGRATION_REQUIRED');
    expect(res.body.error.migrationStatus).toBe('FIREBASE_ONLY');
  });

  it('rejects PIN login when pinHash is missing with 403 PIN_NOT_SET', async () => {
    const mockUser = makeMockUser({
      authMigrationStatus: 'PIN_ENABLED',
      pinHash: undefined, // corrupted or missing pinHash
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '123456' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PIN_NOT_SET');
  });

  it('never modifies or overwrites UNMIGRATED user document during rejected PIN login', async () => {
    const saveSpy = jest.fn();
    const mockUser = makeMockUser({
      authMigrationStatus: 'UNMIGRATED',
      save: saveSpy,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));

    await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '123456' });

    expect(saveSpy).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite 3: Failed Attempts & Lockout Protection
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 7 Suite 3: Failed Attempts & Lockout Protection', () => {
  let validPinHash: string;

  beforeAll(async () => {
    validPinHash = await pinAuthService.hashPin('123456');
  });

  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('atomically increments pinFailedAttempts on invalid PIN attempt', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      pinHash: validPinHash,
      pinFailedAttempts: 2,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    const findOneAndUpdateSpy = jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue({
      ...mockUser,
      pinFailedAttempts: 3,
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '000000' });

    expect(res.status).toBe(401);
    expect(findOneAndUpdateSpy).toHaveBeenCalledWith(
      { _id: userId },
      { $inc: { pinFailedAttempts: 1 } },
      expect.anything()
    );
  });

  it('triggers lockout at threshold of 5 failed attempts returning 423 ACCOUNT_LOCKED', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      pinHash: validPinHash,
      pinFailedAttempts: 4,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue({
      ...mockUser,
      pinFailedAttempts: 5,
    } as any);
    const findByIdAndUpdateSpy = jest.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '000000' });

    expect(res.status).toBe(423);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(res.body.error.retryAfterSeconds).toBe(30); // Base lock is 30s
    expect(findByIdAndUpdateSpy).toHaveBeenCalled();
  });

  it('immediately rejects requests during active lockout without evaluating PIN', async () => {
    const futureLock = new Date(Date.now() + 45_000); // 45 seconds in future
    const mockUser = makeMockUser({
      pinHash: validPinHash,
      pinLockedUntil: futureLock,
      pinFailedAttempts: 5,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    const argonSpy = jest.spyOn(argon2, 'verify');

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '123456' }); // even with correct PIN

    expect(res.status).toBe(423);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(res.body.error.retryAfterSeconds).toBeGreaterThan(0);
    expect(argonSpy).not.toHaveBeenCalled(); // Argon2 verify skipped to prevent CPU starvation
  });

  it('allows successful login after lockout has expired and resets failed attempts', async () => {
    const pastLock = new Date(Date.now() - 5_000); // lock expired 5s ago
    const mockUser = makeMockUser({
      pinHash: validPinHash,
      pinLockedUntil: pastLock,
      pinFailedAttempts: 5,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(User, 'findById').mockResolvedValue(mockUser);
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '123456' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(mockUser.pinFailedAttempts).toBe(0);
    expect(mockUser.pinLockedUntil).toBeUndefined();
    expect(mockUser.save).toHaveBeenCalled();
  });

  it('enforces route rate limit returning 429 RATE_LIMIT_EXCEEDED when threshold exceeded', async () => {
    // Mock user lookup to fail fast so rate limiter can be exercised without 11 real Argon2 computations
    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(null));

    let hit429 = false;
    for (let i = 0; i < 15; i++) {
      const r = await request(app)
        .post('/api/v1/auth/pin/login')
        .set('x-test-rate-limit', '1')
        .send({ mobileNumber: '+919876543210', pin: '000000' });

      if (r.status === 429) {
        expect(r.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
        expect(r.body.error.retryAfterSeconds).toBeDefined();
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
  }, 15000);
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite 4: Session Issuance & Token Security
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 7 Suite 4: Session Issuance & Token Security', () => {
  let validPinHash: string;

  beforeAll(async () => {
    validPinHash = await pinAuthService.hashPin('123456');
  });

  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('issues 15m access token and 7d refresh token with secure hash storage', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      pinHash: validPinHash,
      tokenVersion: 3,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(User, 'findById').mockResolvedValue(mockUser);
    const refreshTokenCreateSpy = jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '123456' });

    expect(res.status).toBe(200);
    expect(res.body.data.tokens.expiresIn).toBe(900); // 15 mins

    // Verify RefreshToken was stored with SHA-256 hash and 7d expiry
    expect(refreshTokenCreateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        isRevoked: false,
        tokenHash: expect.any(String),
        familyId: expect.any(String),
      })
    );

    const storedCall = refreshTokenCreateSpy.mock.calls[0][0] as any;
    expect(storedCall.tokenHash).toHaveLength(64); // SHA-256 hex is 64 chars
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const expiryDiff = storedCall.expiresAt.getTime() - Date.now();
    expect(Math.abs(expiryDiff - sevenDaysMs)).toBeLessThan(10_000);
  });

  it('does NOT create a session when PIN verification fails', async () => {
    const mockUser = makeMockUser({
      pinHash: validPinHash,
    });

    jest.spyOn(User, 'findOne').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue(mockUser as any);
    const refreshTokenCreateSpy = jest.spyOn(RefreshToken, 'create');

    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .send({ mobileNumber: '+919876543210', pin: '999999' });

    expect(res.status).toBe(401);
    expect(refreshTokenCreateSpy).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite 5: Refresh-Token Security, Rotation & Replay Protection
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 7 Suite 5: Refresh-Token Security, Rotation & Replay Protection', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('rotates valid refresh token atomically and revokes previous token', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({ _id: userId });
    const rawToken = 'test-raw-refresh-token';
    const tokenHash = hashString(rawToken);
    const familyId = 'family-uuid-1';

    // Mock atomic findOneAndUpdate winning the race
    jest.spyOn(RefreshToken, 'findOneAndUpdate').mockResolvedValue({
      userId,
      tokenHash,
      familyId,
      isRevoked: true,
      expiresAt: new Date(Date.now() + 100_000),
    } as any);

    jest.spyOn(User, 'findById').mockResolvedValue(mockUser);
    const createSpy = jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rawToken });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();

    // Verify new token created in same family
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        familyId,
        isRevoked: false,
      })
    );
  });

  it('detects refresh token reuse and revokes entire family with 403 REFRESH_TOKEN_REUSED', async () => {
    const rawToken = 'replayed-refresh-token';
    const familyId = 'compromised-family-123';

    // Atomic findOneAndUpdate returns null because isRevoked is already true
    jest.spyOn(RefreshToken, 'findOneAndUpdate').mockResolvedValue(null);

    // Diagnostic findOne reveals the token was already revoked
    jest.spyOn(RefreshToken, 'findOne').mockResolvedValue({
      tokenHash: hashString(rawToken),
      familyId,
      isRevoked: true,
      expiresAt: new Date(Date.now() + 100_000),
    } as any);

    const updateManySpy = jest.spyOn(RefreshToken, 'updateMany').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rawToken });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    expect(updateManySpy).toHaveBeenCalledWith(
      { familyId },
      { $set: { isRevoked: true } }
    );
  });

  it('rejects expired refresh token with 401 REFRESH_TOKEN_EXPIRED', async () => {
    const rawToken = 'expired-refresh-token';

    // Atomic findOneAndUpdate returns null because expiresAt is past
    jest.spyOn(RefreshToken, 'findOneAndUpdate').mockResolvedValue(null);

    // Diagnostic findOne reveals expired
    jest.spyOn(RefreshToken, 'findOne').mockResolvedValue({
      tokenHash: hashString(rawToken),
      familyId: 'fam-1',
      isRevoked: false,
      expiresAt: new Date(Date.now() - 10_000),
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rawToken });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('REFRESH_TOKEN_EXPIRED');
  });

  it('rejects unknown refresh token with 401 REFRESH_TOKEN_INVALID', async () => {
    jest.spyOn(RefreshToken, 'findOneAndUpdate').mockResolvedValue(null);
    jest.spyOn(RefreshToken, 'findOne').mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'non-existent-token' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  });

  it('rejects authenticated request when tokenVersion does not match (401 SESSION_REVOKED)', async () => {
    const userId = new mongoose.Types.ObjectId();
    const oldToken = signAccessToken({
      userId: userId.toString(),
      mobile: '+919876543210',
      roles: ['CUSTOMER'] as any,
      accountType: 'CUSTOMER' as any,
      activeMode: 'CUSTOMER' as any,
      tokenVersion: 1, // Token has version 1
    });

    // User document has bumped tokenVersion to 2 (e.g. from logout-all or PIN reset)
    const mockUser = makeMockUser({
      _id: userId,
      tokenVersion: 2,
    });

    jest.spyOn(User, 'findById').mockResolvedValue(mockUser);

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${oldToken}`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('SESSION_REVOKED');
  });

  it('POST /logout revokes single session without affecting other devices', async () => {
    const rawToken = 'device-1-refresh-token';
    const updateOneSpy = jest.spyOn(RefreshToken, 'updateOne').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: rawToken });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(updateOneSpy).toHaveBeenCalledWith(
      { tokenHash: hashString(rawToken) },
      { $set: { isRevoked: true } }
    );
  });

  it('POST /logout-all increments tokenVersion and revokes all refresh tokens for that user', async () => {
    const userId = new mongoose.Types.ObjectId();
    const token = signAccessToken({
      userId: userId.toString(),
      mobile: '+919876543210',
      roles: ['CUSTOMER'] as any,
      accountType: 'CUSTOMER' as any,
      activeMode: 'CUSTOMER' as any,
      tokenVersion: 0,
    });

    const mockUser = makeMockUser({ _id: userId, tokenVersion: 0 });
    jest.spyOn(User, 'findById').mockResolvedValue(mockUser);
    const userUpdateSpy = jest.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({} as any);
    const refreshUpdateSpy = jest.spyOn(RefreshToken, 'updateMany').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(userUpdateSpy).toHaveBeenCalledWith(
      userId.toString(),
      { $inc: { tokenVersion: 1 } }
    );
    expect(refreshUpdateSpy).toHaveBeenCalledWith(
      { userId },
      { $set: { isRevoked: true } }
    );
  });
});
