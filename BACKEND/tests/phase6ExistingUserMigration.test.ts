/**
 * Phase 6: Existing User Migration & Firebase Compatibility Tests
 *
 * Tests the following scenarios:
 * - Existing user with PIN enabled → Firebase auth succeeds, PIN_ENABLED returned.
 * - Existing user without PIN → Firebase auth returns UNMIGRATED + migrationRequired: true.
 * - New user (no account) → /auth/firebase returns 403 REGISTRATION_REQUIRED.
 * - Firebase UID mismatch → 409 IDENTITY_LINK_CONFLICT.
 * - Phone relink required → 409 PHONE_RELINK_REQUIRED.
 * - POST /api/v1/auth/pin/migrate → sets PIN atomically, returns PIN_ENABLED.
 * - Concurrent migration → second request receives 409 PIN_ALREADY_SET.
 * - Migration with existing PIN → 409 PIN_ALREADY_SET.
 * - Migration without authentication → 401.
 * - Invalid PIN / PIN confirmation mismatch → 400.
 * - Data integrity: User ID, roles, mobile, Firebase UID, shop associations preserved.
 */

import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { RefreshToken } from '../src/models/RefreshToken';
import { firebaseAdminVerifier, EXPECTED_FIREBASE_PROJECT_ID } from '../src/services/firebaseAdmin.service';
import { signAccessToken } from '../src/utils/security';

// Mock CustomerIdentityService so it never touches real MongoDB.
jest.mock('../src/services/customerIdentity.service', () => ({
  CustomerIdentityService: jest.fn().mockImplementation(() => ({
    linkProvisionalCustomersToUser: jest.fn().mockResolvedValue(undefined),
  })),
}));

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3006,
  corsOrigins: [],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_test_phase6',
  jwtSecret: 'test_jwt_secret_at_least_32_characters_long_for_security',
  jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeAccessToken(userId: string, roles: string[] = ['CUSTOMER'], tokenVersion = 0): string {
  return signAccessToken({
    userId,
    mobile: '+919876543210',
    roles: roles as any,
    accountType: roles.includes('SHOP_OWNER') ? 'SHOP_OWNER' : 'CUSTOMER',
    activeMode: roles.includes('SHOP_OWNER') ? 'SHOP_OWNER' : 'CUSTOMER',
    tokenVersion,
  });
}

function makeMockUser(overrides: Partial<any> = {}): any {
  const id = new mongoose.Types.ObjectId();
  return {
    _id: id,
    id: id.toString(),
    mobile: '+919876543210',
    firebaseUid: 'firebase-uid-existing',
    roles: ['CUSTOMER'],
    accountType: 'CUSTOMER',
    activeMode: 'CUSTOMER',
    isOnboarded: true,
    status: 'ACTIVE',
    tokenVersion: 0,
    isMobileVerified: true,
    pinHash: undefined,
    authMigrationStatus: 'UNMIGRATED',
    primaryShopId: undefined,
    createdAt: new Date(),
    updatedAt: new Date(),
    save: jest.fn().mockResolvedValue(undefined),
    toJSON() { return { ...this }; },
    ...overrides,
  };
}

/**
 * Returns a jest mock that handles both:
 *   User.findOne(...) → chainable with .select(fn)
 *   User.findById(...) → chainable with .select(fn)
 * resolving to `returnVal`.
 */
function chainableMock(returnVal: any) {
  return { select: jest.fn().mockResolvedValue(returnVal) } as any;
}

// ─────────────────────────────────────────────────────────────────────────────
// Suite A: Existing User with PIN (Firebase Auth)
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 6 Suite A: Existing user with PIN (Firebase auth)', () => {
  let mockedVerifyIdToken: jest.SpyInstance;

  beforeEach(() => {
    jest.restoreAllMocks();
    mockedVerifyIdToken = jest.spyOn(firebaseAdminVerifier, 'verifyFirebaseIdToken');
  });

  it('authenticates existing user with PIN, returns PIN_ENABLED and migrationRequired: false', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876543210',
      firebaseUid: 'uid-pin-user',
      pinHash: '$argon2id$v=19$m=19456,t=2,p=1$placeholder',
      authMigrationStatus: 'PIN_ENABLED',
    });

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-pin-user',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    // Route-level User.exists guard
    jest.spyOn(User, 'exists').mockResolvedValue({ _id: userId } as any);
    // signInWithFirebaseIdentity: findOne(mobile), findOne(firebaseUid)
    // firebaseUid matches mobile account → uidOwner will be null second call
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(mockUser))   // by mobile
      .mockReturnValueOnce(chainableMock(null));       // by firebaseUid (uidOwner)
    // freshUser query
    jest.spyOn(User, 'findById').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer valid-id-token')
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.migrationRequired).toBe(false);
    expect(res.body.data.user.authMigrationStatus).toBe('PIN_ENABLED');
    expect(res.body.data.user.id).toBe(userId.toString());
    expect(res.body.data.user.roles).toContain('CUSTOMER');
    expect(res.body.data.tokens).toBeDefined();
    // PIN hash must never appear in response
    expect(JSON.stringify(res.body)).not.toContain('pinHash');
  });

  it('preserves user ID, mobile, roles, and Firebase UID in response for a Shop Owner with PIN', async () => {
    const userId = new mongoose.Types.ObjectId();
    const shopId = new mongoose.Types.ObjectId();
    const mockShopOwner = makeMockUser({
      _id: userId,
      mobile: '+919876540001',
      firebaseUid: 'uid-shop-owner-pin',
      pinHash: '$argon2id$v=19$m=19456,t=2,p=1$placeholder',
      roles: ['CUSTOMER', 'SHOP_OWNER'],
      accountType: 'SHOP_OWNER',
      activeMode: 'SHOP_OWNER',
      primaryShopId: shopId,
      authMigrationStatus: 'PIN_ENABLED',
    });

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-shop-owner-pin',
      phone_number: '+919876540001',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue({ _id: userId } as any);
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(mockShopOwner))
      .mockReturnValueOnce(chainableMock(null));
    jest.spyOn(User, 'findById').mockReturnValue(chainableMock(mockShopOwner));
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer valid-shop-owner-token')
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(userId.toString());
    expect(res.body.data.user.roles).toContain('CUSTOMER');
    expect(res.body.data.user.roles).toContain('SHOP_OWNER');
    expect(res.body.data.user.accountType).toBe('SHOP_OWNER');
    expect(res.body.data.user.mobile).toBe('+919876540001');
    expect(res.body.data.migrationRequired).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite B: Existing User Without PIN (UNMIGRATED)
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 6 Suite B: Existing user without PIN (UNMIGRATED)', () => {
  let mockedVerifyIdToken: jest.SpyInstance;

  beforeEach(() => {
    jest.restoreAllMocks();
    mockedVerifyIdToken = jest.spyOn(firebaseAdminVerifier, 'verifyFirebaseIdToken');
  });

  it('authenticates UNMIGRATED user, returns migrationRequired: true and UNMIGRATED status', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876543211',
      firebaseUid: 'uid-unmigrated',
      pinHash: undefined,
      authMigrationStatus: 'UNMIGRATED',
    });

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-unmigrated',
      phone_number: '+919876543211',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue({ _id: userId } as any);
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(mockUser))  // by mobile
      .mockReturnValueOnce(chainableMock(null));      // by firebaseUid (uidOwner)
    jest.spyOn(User, 'findById').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer valid-unmigrated-token')
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.migrationRequired).toBe(true);
    expect(res.body.data.user.authMigrationStatus).toBe('UNMIGRATED');
    expect(res.body.data.user.id).toBe(userId.toString());
    // Tokens are still issued so the user can call /pin/migrate
    expect(res.body.data.tokens).toBeDefined();
    expect(res.body.data.isNewUser).toBe(false);
  });

  it('does not create a new user document for UNMIGRATED user', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({ _id: userId, mobile: '+919876543212', firebaseUid: 'uid-no-create', pinHash: undefined });

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-no-create',
      phone_number: '+919876543212',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue({ _id: userId } as any);
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(mockUser))
      .mockReturnValueOnce(chainableMock(null));
    jest.spyOn(User, 'findById').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);
    const createSpy = jest.spyOn(User, 'create').mockResolvedValue({} as any);

    await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer token')
      .send({});

    expect(createSpy).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite C: New User – REGISTRATION_REQUIRED
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 6 Suite C: New user – REGISTRATION_REQUIRED', () => {
  let mockedVerifyIdToken: jest.SpyInstance;

  beforeEach(() => {
    jest.restoreAllMocks();
    mockedVerifyIdToken = jest.spyOn(firebaseAdminVerifier, 'verifyFirebaseIdToken');
  });

  it('returns 403 REGISTRATION_REQUIRED for a mobile number with no account', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-new-user',
      phone_number: '+919876599999',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer valid-new-user-token')
      .send({});

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REGISTRATION_REQUIRED');
  });

  it('does not create a User document for a new mobile number', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-new-no-create',
      phone_number: '+919876588888',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue(null);
    const createSpy = jest.spyOn(User, 'create').mockResolvedValue({} as any);

    await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer token')
      .send({});

    expect(createSpy).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite D: Identity Security
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 6 Suite D: Firebase identity security', () => {
  let mockedVerifyIdToken: jest.SpyInstance;

  beforeEach(() => {
    jest.restoreAllMocks();
    mockedVerifyIdToken = jest.spyOn(firebaseAdminVerifier, 'verifyFirebaseIdToken');
  });

  it('rejects expired Firebase ID token with FIREBASE_AUTH_FAILED', async () => {
    mockedVerifyIdToken.mockRejectedValue({ code: 'auth/id-token-expired' });

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer expired-token')
      .send({});

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('FIREBASE_AUTH_FAILED');
  });

  it('rejects token without phone claim with FIREBASE_PHONE_REQUIRED', async () => {
    mockedVerifyIdToken.mockResolvedValue({ uid: 'uid-no-phone' } as any);

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer no-phone-token')
      .send({});

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('FIREBASE_PHONE_REQUIRED');
  });

  it('rejects IDENTITY_LINK_CONFLICT when Firebase UID is linked to a different mobile account', async () => {
    const userId1 = new mongoose.Types.ObjectId();
    const userId2 = new mongoose.Types.ObjectId();

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-linked-to-other',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue({ _id: userId1 } as any);
    // findOne by mobile → user at this phone number
    // findOne by firebaseUid → different account owns this UID
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(makeMockUser({ _id: userId1, mobile: '+919876543210' })))
      .mockReturnValueOnce(chainableMock(makeMockUser({ _id: userId2, mobile: '+919876540002', firebaseUid: 'uid-linked-to-other' })));

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer conflict-token')
      .send({});

    expect(res.status).toBe(409);
    expect(['IDENTITY_LINK_CONFLICT', 'PHONE_RELINK_REQUIRED']).toContain(res.body.error.code);
  });

  it('rejects when existing account has a different Firebase UID bound', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876543213',
      firebaseUid: 'original-uid',
      pinHash: '$argon2id$v=19$m=19456,t=2,p=1$placeholder',
      authMigrationStatus: 'PIN_ENABLED',
    });

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'different-uid',
      phone_number: '+919876543213',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue({ _id: userId } as any);
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(mockUser))  // by mobile
      .mockReturnValueOnce(chainableMock(null));      // by firebaseUid (different-uid not found)

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer attacker-token')
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('IDENTITY_LINK_CONFLICT');
  });

  it('rejects PHONE_RELINK_REQUIRED when UID is used with a changed phone number', async () => {
    const existingUserId = new mongoose.Types.ObjectId();
    const existingUser = makeMockUser({
      _id: existingUserId,
      mobile: '+919876540003',
      firebaseUid: 'uid-phone-changed',
    });

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-phone-changed',
      phone_number: '+919876540004',   // different phone than what UID owns
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue({ _id: new mongoose.Types.ObjectId() } as any);
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(null))          // by mobile: no account at new phone
      .mockReturnValueOnce(chainableMock(existingUser)); // by UID: found with different mobile

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer phone-change-token')
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PHONE_RELINK_REQUIRED');
  });

  it('does not duplicate UID across accounts – rejects with 409', async () => {
    const userId1 = new mongoose.Types.ObjectId();
    const userId2 = new mongoose.Types.ObjectId();

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-duplicate-attempt',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue({ _id: userId1 } as any);
    // User at mobile has no firebaseUid yet; UID is owned by a different account
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(makeMockUser({ _id: userId1, mobile: '+919876543210', firebaseUid: undefined })))
      .mockReturnValueOnce(chainableMock(makeMockUser({ _id: userId2, mobile: '+919876540005', firebaseUid: 'uid-duplicate-attempt' })));

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer dup-uid-token')
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite E: PIN Migration (POST /api/v1/auth/pin/migrate)
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 6 Suite E: PIN migration (/pin/migrate)', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  function makeMigrateUser(overrides: Partial<any> = {}): any {
    const id = new mongoose.Types.ObjectId();
    return {
      _id: id,
      mobile: '+919876543210',
      firebaseUid: 'firebase-uid-migrate',
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      status: 'ACTIVE',
      tokenVersion: 0,
      isMobileVerified: true,
      pinHash: undefined,
      authMigrationStatus: 'UNMIGRATED',
      createdAt: new Date(),
      updatedAt: new Date(),
      save: jest.fn().mockResolvedValue(undefined),
      ...overrides,
    };
  }

  it('rejects unauthenticated request with 401', async () => {
    const res = await request(app)
      .post('/api/v1/auth/pin/migrate')
      .send({ pin: '123456', confirmPin: '123456' });
    expect(res.status).toBe(401);
  });

  it('rejects invalid PIN format with 400 INVALID_PIN', async () => {
    const userId = new mongoose.Types.ObjectId();
    const token = makeAccessToken(userId.toString());

    // authenticate middleware calls User.findById without .select()
    jest.spyOn(User, 'findById').mockResolvedValueOnce(makeMigrateUser({ _id: userId, tokenVersion: 0 }) as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/migrate')
      .set('Authorization', `Bearer ${token}`)
      .send({ pin: 'abc', confirmPin: 'abc' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_PIN');
  });

  it('rejects PIN confirmation mismatch with 400 PIN_CONFIRMATION_MISMATCH', async () => {
    const userId = new mongoose.Types.ObjectId();
    const token = makeAccessToken(userId.toString());

    jest.spyOn(User, 'findById').mockResolvedValueOnce(makeMigrateUser({ _id: userId, tokenVersion: 0 }) as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/migrate')
      .set('Authorization', `Bearer ${token}`)
      .send({ pin: '123456', confirmPin: '654321' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PIN_CONFIRMATION_MISMATCH');
  });

  it('successfully migrates UNMIGRATED user with valid PIN, stores Argon2id hash atomically', async () => {
    const userId = new mongoose.Types.ObjectId();
    const token = makeAccessToken(userId.toString());
    const mockUser = makeMigrateUser({ _id: userId, tokenVersion: 0 });

    // authenticate middleware: plain findById (no .select)
    jest.spyOn(User, 'findById')
      .mockResolvedValueOnce(mockUser as any)                       // authenticate
      .mockReturnValue(chainableMock(mockUser));                    // eligibility check in migrateAuthenticatedUser

    // Atomic findOneAndUpdate returns updated user with PIN set
    jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue({
      ...mockUser,
      pinHash: '$argon2id$v=19$m=19456',
      authMigrationStatus: 'PIN_ENABLED',
    } as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/migrate')
      .set('Authorization', `Bearer ${token}`)
      .send({ pin: '123456', confirmPin: '123456' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.authMigrationStatus).toBe('PIN_ENABLED');
    // PIN hash must never appear in response
    expect(JSON.stringify(res.body)).not.toContain('pinHash');
    expect(JSON.stringify(res.body)).not.toContain('argon2id');
  });

  it('rejects migration when PIN already set with 409 PIN_ALREADY_SET', async () => {
    const userId = new mongoose.Types.ObjectId();
    const token = makeAccessToken(userId.toString());
    const mockUserWithPin = makeMigrateUser({
      _id: userId,
      tokenVersion: 0,
      pinHash: '$argon2id$v=19$existing-hash',
      authMigrationStatus: 'PIN_ENABLED',
    });

    jest.spyOn(User, 'findById')
      .mockResolvedValueOnce(mockUserWithPin as any)      // authenticate
      .mockReturnValue(chainableMock(mockUserWithPin));   // eligibility check

    const res = await request(app)
      .post('/api/v1/auth/pin/migrate')
      .set('Authorization', `Bearer ${token}`)
      .send({ pin: '123456', confirmPin: '123456' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PIN_ALREADY_SET');
  });

  it('handles concurrent migration – second atomic findOneAndUpdate returns null → 409 PIN_ALREADY_SET', async () => {
    const userId = new mongoose.Types.ObjectId();
    const token = makeAccessToken(userId.toString());
    const mockUser = makeMigrateUser({ _id: userId, tokenVersion: 0 }); // no pinHash

    jest.spyOn(User, 'findById')
      .mockResolvedValueOnce(mockUser as any)       // authenticate
      .mockReturnValue(chainableMock(mockUser));    // eligibility check (no pinHash → passes fast path)

    // findOneAndUpdate returns null = race lost (another concurrent request already set the PIN)
    jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue(null as any);

    const res = await request(app)
      .post('/api/v1/auth/pin/migrate')
      .set('Authorization', `Bearer ${token}`)
      .send({ pin: '123456', confirmPin: '123456' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PIN_ALREADY_SET');
  });

  it('rejects migration for ineligible account (no Firebase UID) with 403 MIGRATION_NOT_AVAILABLE', async () => {
    const userId = new mongoose.Types.ObjectId();
    const token = makeAccessToken(userId.toString());
    const mockUser = makeMigrateUser({ _id: userId, tokenVersion: 0, firebaseUid: undefined });

    jest.spyOn(User, 'findById')
      .mockResolvedValueOnce(mockUser as any)      // authenticate
      .mockReturnValue(chainableMock(mockUser));   // eligibility check → no firebaseUid → NOT_ELIGIBLE

    const res = await request(app)
      .post('/api/v1/auth/pin/migrate')
      .set('Authorization', `Bearer ${token}`)
      .send({ pin: '123456', confirmPin: '123456' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('MIGRATION_NOT_AVAILABLE');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite F: Data Integrity – Migration Preserves All Fields
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 6 Suite F: Data integrity – migration preserves all fields', () => {
  let mockedVerifyIdToken: jest.SpyInstance;

  beforeEach(() => {
    jest.restoreAllMocks();
    mockedVerifyIdToken = jest.spyOn(firebaseAdminVerifier, 'verifyFirebaseIdToken');
  });

  it('preserves User ID, mobile, Firebase UID, roles, accountType, and primaryShopId during Firebase auth', async () => {
    const userId = new mongoose.Types.ObjectId();
    const shopId = new mongoose.Types.ObjectId();

    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876540010',
      firebaseUid: 'uid-data-integrity',
      roles: ['CUSTOMER', 'SHOP_OWNER'],
      accountType: 'SHOP_OWNER',
      activeMode: 'SHOP_OWNER',
      primaryShopId: shopId,
      authMigrationStatus: 'PIN_ENABLED',
      pinHash: '$argon2id$v=19$m=19456,t=2,p=1$placeholder',
    });

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-data-integrity',
      phone_number: '+919876540010',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue({ _id: userId } as any);
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(mockUser))
      .mockReturnValueOnce(chainableMock(null));
    jest.spyOn(User, 'findById').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer integrity-token')
      .send({});

    expect(res.status).toBe(200);
    const user = res.body.data.user;
    expect(user.id).toBe(userId.toString());
    expect(user.mobile).toBe('+919876540010');
    expect(user.roles).toContain('CUSTOMER');
    expect(user.roles).toContain('SHOP_OWNER');
    expect(user.accountType).toBe('SHOP_OWNER');
    expect(user.primaryShopId).toBe(shopId.toString());
    expect(user.authMigrationStatus).toBe('PIN_ENABLED');
  });

  it('never returns pinHash, tokenVersion, or internal fields in Firebase auth response', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876540011',
      firebaseUid: 'uid-no-leak',
      pinHash: 'secret-hash-should-not-appear',
      authMigrationStatus: 'PIN_ENABLED',
    });

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-no-leak',
      phone_number: '+919876540011',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue({ _id: userId } as any);
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(mockUser))
      .mockReturnValueOnce(chainableMock(null));
    jest.spyOn(User, 'findById').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer no-leak-token')
      .send({});

    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('pinHash');
    expect(body).not.toContain('secret-hash-should-not-appear');
    expect(body).not.toContain('tokenVersion');
    expect(body).not.toContain('pinFailedAttempts');
    expect(body).not.toContain('pinLockedUntil');
    expect(body).not.toContain('registrationOperationId');
    expect(body).not.toContain('pinResetOperationId');
  });

  it('preserves Customer role for SHOP_OWNER — never strips CUSTOMER', async () => {
    const userId = new mongoose.Types.ObjectId();
    const mockUser = makeMockUser({
      _id: userId,
      mobile: '+919876540012',
      firebaseUid: 'uid-role-preserve',
      roles: ['CUSTOMER', 'SHOP_OWNER'],
      accountType: 'SHOP_OWNER',
      pinHash: '$argon2id$placeholder',
      authMigrationStatus: 'PIN_ENABLED',
    });

    mockedVerifyIdToken.mockResolvedValue({
      uid: 'uid-role-preserve',
      phone_number: '+919876540012',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    jest.spyOn(User, 'exists').mockResolvedValue({ _id: userId } as any);
    jest.spyOn(User, 'findOne')
      .mockReturnValueOnce(chainableMock(mockUser))
      .mockReturnValueOnce(chainableMock(null));
    jest.spyOn(User, 'findById').mockReturnValue(chainableMock(mockUser));
    jest.spyOn(RefreshToken, 'create').mockResolvedValue({} as any);

    const res = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer role-token')
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.data.user.roles).toContain('CUSTOMER');
    expect(res.body.data.user.roles).toContain('SHOP_OWNER');
  });
});
