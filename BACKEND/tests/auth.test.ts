import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { OtpChallenge } from '../src/models/OtpChallenge';
import { RefreshToken } from '../src/models/RefreshToken';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3002,
  corsOrigins: ['http://allowed-origin.com'],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_auth_test',
  jwtSecret: 'test_jwt_secret_at_least_32_characters_long_for_security',
  jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

describe('Authentication & Role-Based Access Control (Phase 03)', () => {
  beforeAll(async () => {
    await mongoose.connect(testConfig.mongodbUri);
    await User.deleteMany({});
    await OtpChallenge.deleteMany({});
    await RefreshToken.deleteMany({});
  });

  afterAll(async () => {
    await User.deleteMany({});
    await OtpChallenge.deleteMany({});
    await RefreshToken.deleteMany({});
    await mongoose.disconnect();
  });

  const testMobile = '9876543210';
  const normalizedMobile = '+919876543210';
  let activeDevOtp = '';
  let userAccessToken = '';
  let userRefreshToken = '';

  // 1. Request OTP - Invalid Mobile
  it('Rejects invalid phone numbers', async () => {
    const res = await request(app).post('/api/v1/auth/request-otp').send({ mobile: '12345' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_MOBILE');
  });

  // 2. Request OTP - Success
  it('Requests OTP successfully and provides dev challenge in test', async () => {
    const res = await request(app).post('/api/v1/auth/request-otp').send({ mobile: testMobile });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.mobile).toBe(normalizedMobile);
    expect(res.body.data._devOtp).toBeDefined();
    activeDevOtp = res.body.data._devOtp;
  });

  // 3. Request OTP - Cooldown rejection
  it('Enforces resend cooldown on immediate subsequent request', async () => {
    const res = await request(app).post('/api/v1/auth/request-otp').send({ mobile: testMobile });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toContain('Please wait');
  });

  // 4. Verify OTP - Incorrect code
  it('Rejects incorrect verification code and tracks attempts', async () => {
    const res = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: testMobile, otp: '000000' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VERIFICATION_FAILED');
  });

  // 5. Verify OTP - Success & User Creation
  it('Verifies OTP, creates user with CUSTOMER role and returns tokens', async () => {
    const res = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: testMobile, otp: activeDevOtp });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.mobile).toBe(normalizedMobile);
    expect(res.body.data.user.roles).toContain('CUSTOMER');
    expect(res.body.data.tokens.accessToken).toBeDefined();
    expect(res.body.data.tokens.refreshToken).toBeDefined();

    userAccessToken = res.body.data.tokens.accessToken;
    userRefreshToken = res.body.data.tokens.refreshToken;
  });

  // 6. Verify OTP - One-time consumption
  it('Prevents OTP reuse once consumed', async () => {
    const res = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: testMobile, otp: activeDevOtp });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  // 7. GET /me with Access Token
  it('Retrieves authenticated user profile via GET /api/v1/auth/me', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${userAccessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.mobile).toBe(normalizedMobile);
  });

  // 8. Refresh Token Rotation & Reuse Detection
  it('Rotates refresh tokens and blocks reuse of revoked tokens', async () => {
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: userRefreshToken });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).not.toBe(userRefreshToken);

    const oldToken = userRefreshToken;
    userAccessToken = res.body.data.accessToken;
    userRefreshToken = res.body.data.refreshToken;

    // Test token reuse detection: using oldToken must be blocked
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldToken });
    expect(reuseRes.status).toBe(403);
    expect(reuseRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    expect(reuseRes.body.error.message).toContain('compromised');
  });

  // 9. RBAC - Forbidden role test
  it('Rejects customer accessing shop-owner-only route', async () => {
    const res = await request(app)
      .get('/api/v1/auth/test/shop-owner-only')
      .set('Authorization', `Bearer ${userAccessToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  // 10. RBAC - Granted when user possesses role
  it('Permits access when user role is updated to SHOP_OWNER', async () => {
    // Elevate role on user in database
    await User.updateOne({ mobile: normalizedMobile }, { $push: { roles: 'SHOP_OWNER' } });
    
    // Request a fresh OTP and sign in to get a new token with elevated role
    const otpRes = await request(app).post('/api/v1/auth/request-otp').send({ mobile: testMobile });
    // In test environment, challenge is created or wait if in cooldown:
    let newOtp = otpRes.body.data?._devOtp;
    if (!newOtp) {
      // Fast-forward cooldown by clearing challenges
      await OtpChallenge.deleteMany({});
      const forcedOtpRes = await request(app).post('/api/v1/auth/request-otp').send({ mobile: testMobile });
      newOtp = forcedOtpRes.body.data._devOtp;
    }

    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: testMobile, otp: newOtp });
    
    expect(verifyRes.status).toBe(200);
    const elevatedToken = verifyRes.body.data.tokens.accessToken;
    userAccessToken = elevatedToken;
    userRefreshToken = verifyRes.body.data.tokens.refreshToken;

    const res = await request(app)
      .get('/api/v1/auth/test/shop-owner-only')
      .set('Authorization', `Bearer ${elevatedToken}`);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Shop owner access granted');
  });

  // 11. Suspended Account Denial
  it('Blocks suspended accounts immediately even with valid JWT', async () => {
    await User.updateOne({ mobile: normalizedMobile }, { $set: { status: 'SUSPENDED' } });
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${userAccessToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
    // Restore
    await User.updateOne({ mobile: normalizedMobile }, { $set: { status: 'ACTIVE' } });
  });

  // 12. Logout All (Immediate Revocation)
  it('Revokes all active sessions upon logout-all', async () => {
    const res = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${userAccessToken}`);
    expect(res.status).toBe(200);

    // Old token should now be rejected due to tokenVersion increment
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${userAccessToken}`);
    expect(meRes.status).toBe(401);
    expect(meRes.body.error.code).toBe('SESSION_REVOKED');
  });
});
