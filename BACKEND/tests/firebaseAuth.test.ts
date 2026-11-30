import request from 'supertest';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { verifyFirebaseIdToken } from '../src/services/firebaseAdmin.service';
import { AuthService } from '../src/services/auth.service';
import { User } from '../src/models/User';
import { RefreshToken } from '../src/models/RefreshToken';
import { CustomerIdentityService } from '../src/services/customerIdentity.service';

jest.mock('../src/models/User', () => ({ User: { findOne: jest.fn(), create: jest.fn(), findById: jest.fn() } }));
jest.mock('../src/models/RefreshToken', () => ({ RefreshToken: { create: jest.fn() } }));
jest.mock('../src/services/customerIdentity.service', () => ({
  CustomerIdentityService: jest.fn().mockImplementation(() => ({
    linkProvisionalCustomersToUser: jest.fn().mockResolvedValue(undefined),
  })),
}));
jest.mock('../src/utils/security', () => ({
  signAccessToken: jest.fn().mockReturnValue('mock-access-token'),
  generateRefreshTokenString: jest.fn().mockReturnValue('mock-refresh-token'),
  hashString: jest.fn().mockReturnValue('mock-refresh-hash'),
  normalizePhoneNumber: (phone: string) => phone,
}));

jest.mock('../src/services/firebaseAdmin.service', () => ({
  verifyFirebaseIdToken: jest.fn(),
}));

const config: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3001,
  corsOrigins: [],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_firebase_auth_test',
  jwtSecret: 'test_jwt_secret_at_least_32_characters_long_for_security',
  jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(config);
const mockedVerifyIdToken = verifyFirebaseIdToken as jest.MockedFunction<typeof verifyFirebaseIdToken>;

describe('Firebase token exchange', () => {
  beforeEach(() => mockedVerifyIdToken.mockReset());

  it('rejects missing ID tokens without attempting verification', async () => {
    const response = await request(app).post('/api/v1/auth/firebase').send({
      idToken: 'untrusted-body-token',
      mobile: '+919876543210',
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('FIREBASE_TOKEN_REQUIRED');
    expect(mockedVerifyIdToken).not.toHaveBeenCalled();
  });

  it('rejects invalid bearer tokens without returning verifier details', async () => {
    mockedVerifyIdToken.mockRejectedValue(new Error('private verifier detail'));
    const response = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer invalid-token');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('FIREBASE_AUTH_FAILED');
    expect(response.text).not.toContain('private verifier detail');
  });

  it('does not trust a phone number supplied in the request body', async () => {
    mockedVerifyIdToken.mockResolvedValue({ uid: 'firebase-uid-without-phone' } as any);
    const response = await request(app)
      .post('/api/v1/auth/firebase')
      .set('Authorization', 'Bearer signed-token')
      .send({ mobile: '+919876543210', firebaseUid: 'attacker-controlled-uid' });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('FIREBASE_PHONE_REQUIRED');
    expect(mockedVerifyIdToken).toHaveBeenCalledWith('signed-token');
  });
});

describe('Firebase identity linking', () => {
  const mockedUser = User as unknown as {
    findOne: jest.Mock;
    create: jest.Mock;
    findById: jest.Mock;
  };

  /** Wrap a value so findOne().select() is chainable, as the service now calls .select('+pinHash'). */
  function sel(val: any) {
    return { select: jest.fn().mockResolvedValue(val) };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('links an existing shop owner without changing account state or role', async () => {
    const existing: any = {
      _id: { toString: () => 'user-1' },
      mobile: '+919876500021',
      name: 'Existing Shop Owner',
      roles: ['CUSTOMER', 'SHOP_OWNER'],
      accountType: 'SHOP_OWNER',
      activeMode: 'CUSTOMER',
      isOnboarded: true,
      status: 'ACTIVE',
      tokenVersion: 0,
      save: jest.fn().mockResolvedValue(undefined),
    };
    // findOne(mobile), findOne(firebaseUid)
    mockedUser.findOne.mockReturnValueOnce(sel(existing)).mockReturnValueOnce(sel(null));
    // freshUser = findById(...).select('+pinHash')
    mockedUser.findById.mockReturnValue(sel(existing));

    const result = await new AuthService().signInWithFirebaseIdentity(existing.mobile, 'firebase-owner-uid');

    expect(result.user.id).toBe('user-1');
    expect(result.user.roles).toEqual(expect.arrayContaining(['CUSTOMER', 'SHOP_OWNER']));
    expect(existing.firebaseUid).toBe('firebase-owner-uid');
    expect(existing.activeMode).toBe('CUSTOMER');
    expect(existing.isOnboarded).toBe(true);
    expect(mockedUser.create).not.toHaveBeenCalled();
  });

  it('does not promote an existing onboarded customer or replace its UID', async () => {
    const existing: any = {
      _id: { toString: () => 'user-2' },
      mobile: '+919876500022',
      firebaseUid: 'customer-uid',
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      isOnboarded: true,
      status: 'ACTIVE',
      tokenVersion: 0,
      save: jest.fn(),
    };
    // findOne(mobile) returns user; findOne(firebaseUid) returns null (different-uid not found as owner)
    mockedUser.findOne.mockReturnValueOnce(sel(existing)).mockReturnValueOnce(sel(null));

    await expect(
      new AuthService().signInWithFirebaseIdentity(existing.mobile, 'different-uid'),
    ).rejects.toThrow('already linked to a different Firebase identity');

    expect(existing.firebaseUid).toBe('customer-uid');
    expect(existing.roles).toEqual(['CUSTOMER']);
    expect(existing.activeMode).toBe('CUSTOMER');
  });

  it('requires authenticated re-linking when the phone claim changes for an existing UID', async () => {
    const existing: any = {
      _id: { toString: () => 'user-3' },
      mobile: '+919876500023',
      firebaseUid: 'changed-phone-uid',
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      isOnboarded: false,
      status: 'ACTIVE',
      tokenVersion: 0,
    };
    // findOne(mobile '+919876500024') → null; findOne(firebaseUid 'changed-phone-uid') → existing (different mobile)
    mockedUser.findOne.mockReturnValueOnce(sel(null)).mockReturnValueOnce(sel(existing));

    await expect(
      new AuthService().signInWithFirebaseIdentity('+919876500024', 'changed-phone-uid'),
    ).rejects.toMatchObject({ code: 'PHONE_RELINK_REQUIRED' });
    expect(mockedUser.create).not.toHaveBeenCalled();
  });
});
