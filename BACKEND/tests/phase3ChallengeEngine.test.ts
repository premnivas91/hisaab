import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { verifyFirebasePhoneIdentity, firebaseAdminVerifier, EXPECTED_FIREBASE_PROJECT_ID } from '../src/services/firebaseAdmin.service';
import { ChallengeService, AuthError } from '../src/services/challenge.service';
import { RegistrationChallenge } from '../src/models/RegistrationChallenge';
import { PinRecoveryChallenge } from '../src/models/PinRecoveryChallenge';
import { User } from '../src/models/User';
import { hashString, normalizePhoneNumber } from '../src/utils/security';

const mockedVerifyIdToken = jest.spyOn(firebaseAdminVerifier, 'verifyFirebaseIdToken');

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3002,
  corsOrigins: [],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_test_phase3',
  jwtSecret: 'test_jwt_secret_at_least_32_characters_long_for_security',
  jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);
const challengeService = new ChallengeService();

describe('Phase 3: Firebase Phone Identity Verification', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects missing or overly long ID tokens', async () => {
    await expect(verifyFirebasePhoneIdentity('', '+919876543210'))
      .rejects.toThrow('A valid Firebase ID token is required.');

    await expect(verifyFirebasePhoneIdentity('a'.repeat(10001), '+919876543210'))
      .rejects.toThrow('A valid Firebase ID token is required.');
  });

  it('rejects invalid or empty requested mobile number', async () => {
    await expect(verifyFirebasePhoneIdentity('valid-mock-token', 'invalid-phone'))
      .rejects.toThrow('Enter a valid mobile number with country code.');
  });

  it('handles expired Firebase ID tokens with descriptive error', async () => {
    mockedVerifyIdToken.mockRejectedValue({ code: 'auth/id-token-expired' });
    await expect(verifyFirebasePhoneIdentity('expired-token', '+919876543210'))
      .rejects.toMatchObject({
        code: 'INVALID_FIREBASE_TOKEN',
        statusCode: 401,
        message: 'Firebase session expired. Please request a new verification code.',
      });
  });

  it('handles generic Firebase verification errors without leaking internal details', async () => {
    mockedVerifyIdToken.mockRejectedValue(new Error('private gcp key parse failure'));
    await expect(verifyFirebasePhoneIdentity('bad-token', '+919876543210'))
      .rejects.toMatchObject({
        code: 'INVALID_FIREBASE_TOKEN',
        statusCode: 401,
        message: 'Firebase sign-in could not be verified.',
      });
  });

  it('rejects tokens issued for a different Firebase project / audience', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'user-uid-1',
      phone_number: '+919876543210',
      aud: 'malicious-untrusted-project',
      firebase: { project_id: 'malicious-untrusted-project' },
    } as any);

    await expect(verifyFirebasePhoneIdentity('token-from-other-project', '+919876543210'))
      .rejects.toMatchObject({
        code: 'INVALID_FIREBASE_TOKEN',
        statusCode: 401,
        message: 'Firebase token was not issued for this application.',
      });
  });

  it('rejects tokens that do not contain a verified phone_number claim', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'user-uid-without-phone',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    await expect(verifyFirebasePhoneIdentity('token-without-phone', '+919876543210'))
      .rejects.toMatchObject({
        code: 'FIREBASE_PHONE_REQUIRED',
        statusCode: 401,
        message: 'Firebase token is missing a verified phone number claim.',
      });
  });

  it('rejects tokens where verified phone does not match requested mobile', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'user-uid-1',
      phone_number: '+919876500000',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    await expect(verifyFirebasePhoneIdentity('valid-token', '+919876543210'))
      .rejects.toMatchObject({
        code: 'FIREBASE_PHONE_MISMATCH',
        statusCode: 401,
        message: 'The verified phone number does not match the requested mobile number.',
      });
  });

  it('accepts valid token matching requested mobile number with equivalent format', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'firebase-uid-abc',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    // Testing with formatting differences (spaces, dashes) that normalize to +919876543210
    const result = await verifyFirebasePhoneIdentity('valid-token', '98765 43210');
    expect(result).toEqual({
      uid: 'firebase-uid-abc',
      phoneNumber: '+919876543210',
      normalizedPhone: '+919876543210',
    });
  });
});

describe('Phase 3: Secure Challenge Engine Unit Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('generates a cryptographically strong random token of at least 32 bytes', () => {
    const token1 = ChallengeService.generateSecureChallengeToken();
    const token2 = ChallengeService.generateSecureChallengeToken();

    expect(typeof token1).toBe('string');
    expect(token1.length).toBeGreaterThanOrEqual(43); // 32 bytes base64url is 43 chars
    expect(token1).not.toBe(token2);
  });

  it('hashes raw challenge with SHA-256 for secure database storage', () => {
    const raw = ChallengeService.generateSecureChallengeToken();
    const hash = ChallengeService.hashChallenge(raw);

    expect(hash).toBe(hashString(raw));
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toBe(raw);
  });

  it('creates registration challenge with purpose REGISTRATION, unconsumed and 10m TTL', async () => {
    const mockCreate = jest.spyOn(RegistrationChallenge, 'create').mockResolvedValue({} as any);

    const issued = await challengeService.createRegistrationChallenge('+919876543210', 'firebase-uid-123');

    expect(issued.rawChallenge).toBeDefined();
    expect(issued.tokenHash).toBe(hashString(issued.rawChallenge));
    expect(issued.expiresInSeconds).toBe(600);
    expect(issued.expiresAt.getTime()).toBeGreaterThan(Date.now());

    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      tokenHash: issued.tokenHash,
      mobile: '+919876543210',
      firebaseUid: 'firebase-uid-123',
      purpose: 'REGISTRATION',
    }));

    mockCreate.mockRestore();
  });

  it('creates recovery challenge with purpose PIN_RECOVERY, bound to userId', async () => {
    const mockCreate = jest.spyOn(PinRecoveryChallenge, 'create').mockResolvedValue({} as any);
    const mockUserId = new mongoose.Types.ObjectId();

    const issued = await challengeService.createRecoveryChallenge(mockUserId, '+919876543210', 'firebase-uid-123');

    expect(issued.rawChallenge).toBeDefined();
    expect(issued.expiresInSeconds).toBe(600);

    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      tokenHash: issued.tokenHash,
      userId: mockUserId,
      mobile: '+919876543210',
      firebaseUid: 'firebase-uid-123',
      purpose: 'PIN_RECOVERY',
    }));

    mockCreate.mockRestore();
  });

  it('validates registration challenge and enforces purpose, expiry, and single-use', async () => {
    const raw = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(raw);

    // Non-existent challenge
    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    } as any);

    await expect(challengeService.validateRegistrationChallenge(raw))
      .rejects.toMatchObject({ code: 'CHALLENGE_INVALID', statusCode: 401 });

    // Purpose mismatch
    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        tokenHash,
        purpose: 'WRONG_PURPOSE',
        consumedAt: null,
        expiresAt: new Date(Date.now() + 600000),
      }),
    } as any);

    await expect(challengeService.validateRegistrationChallenge(raw))
      .rejects.toMatchObject({ code: 'CHALLENGE_PURPOSE_MISMATCH', statusCode: 401 });

    // Already consumed
    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        tokenHash,
        purpose: 'REGISTRATION',
        consumedAt: new Date(),
        expiresAt: new Date(Date.now() + 600000),
      }),
    } as any);

    await expect(challengeService.validateRegistrationChallenge(raw))
      .rejects.toMatchObject({ code: 'CHALLENGE_ALREADY_USED', statusCode: 401 });

    // Expired
    jest.spyOn(RegistrationChallenge, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        tokenHash,
        purpose: 'REGISTRATION',
        consumedAt: null,
        expiresAt: new Date(Date.now() - 1000),
      }),
    } as any);

    await expect(challengeService.validateRegistrationChallenge(raw))
      .rejects.toMatchObject({ code: 'CHALLENGE_EXPIRED', statusCode: 401 });
  });

  it('atomically claims registration challenge and rejects second attempt', async () => {
    const raw = ChallengeService.generateSecureChallengeToken();
    const tokenHash = hashString(raw);

    // First attempt succeeds
    const mockFindOneAndUpdate = jest.spyOn(RegistrationChallenge, 'findOneAndUpdate')
      .mockResolvedValueOnce({
        tokenHash,
        purpose: 'REGISTRATION',
        mobile: '+919876543210',
        firebaseUid: 'uid-1',
        consumedAt: new Date(),
      } as any)
      .mockResolvedValueOnce(null); // Second attempt finds already consumed

    const claimed = await challengeService.claimRegistrationChallenge(raw);
    expect(claimed.tokenHash).toBe(tokenHash);

    // Second attempt fails with CHALLENGE_ALREADY_USED
    jest.spyOn(RegistrationChallenge, 'findOne').mockResolvedValueOnce({
      tokenHash,
      purpose: 'REGISTRATION',
      consumedAt: new Date(),
      expiresAt: new Date(Date.now() + 600000),
    } as any);

    await expect(challengeService.claimRegistrationChallenge(raw))
      .rejects.toMatchObject({ code: 'CHALLENGE_ALREADY_USED', statusCode: 401 });

    mockFindOneAndUpdate.mockRestore();
  });
});

describe('Phase 3: Auth API Endpoints (POST /register/verify-otp & /forgot-pin/verify-otp)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('POST /register/send-otp returns 410 directing client to Firebase SDK', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register/send-otp')
      .send({ mobile: '+919876543210' });

    expect(response.status).toBe(410);
    expect(response.body.error.code).toBe('CLIENT_FIREBASE_OTP_REQUIRED');
  });

  it('POST /register/verify-otp rejects requests missing mobileNumber or idToken', async () => {
    const res1 = await request(app)
      .post('/api/v1/auth/register/verify-otp')
      .send({ mobileNumber: '+919876543210' }); // missing idToken

    expect(res1.status).toBe(400);
    expect(res1.body.error.code).toBe('INVALID_INPUT');

    const res2 = await request(app)
      .post('/api/v1/auth/register/verify-otp')
      .send({ idToken: 'some-token' }); // missing mobileNumber

    expect(res2.status).toBe(400);
    expect(res2.body.error.code).toBe('INVALID_INPUT');
  });

  it('POST /register/verify-otp rejects when account already exists with 409 ACCOUNT_ALREADY_EXISTS', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'firebase-existing-uid',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    // User already exists in DB
    jest.spyOn(User, 'findOne').mockResolvedValue({
      _id: 'existing-user-id',
      mobile: '+919876543210',
      status: 'ACTIVE',
    } as any);

    const userCreateSpy = jest.spyOn(User, 'create');

    const response = await request(app)
      .post('/api/v1/auth/register/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'valid-firebase-token',
      });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('ACCOUNT_ALREADY_EXISTS');
    expect(response.body.error.message).toContain('An account already exists for this mobile number');
    // STRICT CHECK: User.create MUST NEVER be called
    expect(userCreateSpy).not.toHaveBeenCalled();
  });

  it('POST /register/verify-otp succeeds, issues registration challenge, and NEVER creates User document', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'firebase-new-uid',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    // User does not exist
    jest.spyOn(User, 'findOne').mockResolvedValue(null);
    jest.spyOn(RegistrationChallenge, 'create').mockResolvedValue({} as any);
    const userCreateSpy = jest.spyOn(User, 'create');

    const response = await request(app)
      .post('/api/v1/auth/register/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'valid-firebase-token',
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.registrationChallenge).toBeDefined();
    expect(typeof response.body.data.registrationChallenge).toBe('string');
    expect(response.body.data.registrationChallenge.length).toBeGreaterThanOrEqual(43);
    expect(response.body.data.expiresInSeconds).toBe(600);

    // CRITICAL PHASE 3 REQUIREMENT: User document is NEVER created in verify-otp
    expect(userCreateSpy).not.toHaveBeenCalled();
  });

  it('POST /forgot-pin/send-otp returns 410 directing client to Firebase SDK', async () => {
    const response = await request(app)
      .post('/api/v1/auth/forgot-pin/send-otp')
      .send({ mobile: '+919876543210' });

    expect(response.status).toBe(410);
    expect(response.body.error.code).toBe('CLIENT_FIREBASE_OTP_REQUIRED');
  });

  it('POST /forgot-pin/verify-otp rejects when user does not exist or is not verified', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'firebase-uid-recovery',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    // User not found
    jest.spyOn(User, 'findOne').mockResolvedValue(null);

    const res1 = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'valid-token',
      });

    expect(res1.status).toBe(401);
    expect(res1.body.error.code).toBe('RECOVERY_UNAVAILABLE');

    // User found but isMobileVerified: false
    jest.spyOn(User, 'findOne').mockResolvedValue({
      _id: 'user-id-unverified',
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

  it('POST /forgot-pin/verify-otp rejects when existing Firebase UID does not match', async () => {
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

    const response = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'attacker-token',
      });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('RECOVERY_UNAVAILABLE');
  });

  it('POST /forgot-pin/verify-otp succeeds, issues recovery challenge, and binds user', async () => {
    mockedVerifyIdToken.mockResolvedValue({
      uid: 'legit-firebase-uid',
      phone_number: '+919876543210',
      aud: EXPECTED_FIREBASE_PROJECT_ID,
      firebase: { project_id: EXPECTED_FIREBASE_PROJECT_ID },
    } as any);

    const mockSave = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(User, 'findOne').mockResolvedValue({
      _id: new mongoose.Types.ObjectId(),
      mobile: '+919876543210',
      firebaseUid: 'legit-firebase-uid',
      isMobileVerified: true,
      status: 'ACTIVE',
      save: mockSave,
    } as any);

    jest.spyOn(PinRecoveryChallenge, 'create').mockResolvedValue({} as any);

    const response = await request(app)
      .post('/api/v1/auth/forgot-pin/verify-otp')
      .send({
        mobileNumber: '+919876543210',
        idToken: 'valid-token',
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.recoveryChallenge).toBeDefined();
    expect(typeof response.body.data.recoveryChallenge).toBe('string');
    expect(response.body.data.recoveryChallenge.length).toBeGreaterThanOrEqual(43);
    expect(response.body.data.expiresInSeconds).toBe(600);
  });
});
