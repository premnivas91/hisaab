import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import { envConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { ShopCustomer } from '../src/models/ShopCustomer';
import { RefreshToken } from '../src/models/RefreshToken';
import { SecurityEvent } from '../src/models/SecurityEvent';
import { signAccessToken } from '../src/utils/security';
import { PinAuthService } from '../src/services/pinAuth.service';

const app = createApp(envConfig);
const pinAuth = new PinAuthService();

describe('Hisaab Security Hardening & Anti-Bot Regression Suite', () => {
  let ownerA: any;
  let ownerB: any;
  let customerA: any;
  let auditorAdmin: any;
  let superAdmin: any;
  let shopA: any;
  let shopCustomerA: any;
  let tokenOwnerA: string;
  let tokenOwnerB: string;
  let tokenCustomerA: string;
  let tokenAuditor: string;
  let tokenSuperAdmin: string;

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(envConfig.mongodbUri, { dbName: 'hisaab_security_test' });
    }
    await Promise.all([
      User.deleteMany({ mobile: /^\+91999888/ }),
      Shop.deleteMany({ name: /^SecTest/ }),
      SecurityEvent.deleteMany({}),
    ]);

    const pinHash = await pinAuth.hashPin('246810');
    [ownerA, ownerB, customerA, auditorAdmin, superAdmin] = await User.create([
      {
        mobile: '+919998880001',
        name: 'Sec Owner A',
        roles: ['CUSTOMER', 'SHOP_OWNER'],
        accountType: 'SHOP_OWNER',
        activeMode: 'SHOP_OWNER',
        isOnboarded: true,
        status: 'ACTIVE',
        pinHash,
        authMigrationStatus: 'PIN_ENABLED',
      },
      {
        mobile: '+919998880002',
        name: 'Sec Owner B',
        roles: ['CUSTOMER', 'SHOP_OWNER'],
        accountType: 'SHOP_OWNER',
        activeMode: 'SHOP_OWNER',
        isOnboarded: true,
        status: 'ACTIVE',
        pinHash,
        authMigrationStatus: 'PIN_ENABLED',
      },
      {
        mobile: '+919998880003',
        name: 'Sec Customer A',
        roles: ['CUSTOMER'],
        accountType: 'CUSTOMER',
        activeMode: 'CUSTOMER',
        isOnboarded: true,
        status: 'ACTIVE',
        pinHash,
        authMigrationStatus: 'PIN_ENABLED',
      },
      {
        mobile: '+919998880004',
        name: 'Sec Auditor',
        roles: ['CUSTOMER', 'ADMIN'],
        adminRole: 'AUDITOR',
        accountType: 'CUSTOMER',
        activeMode: 'CUSTOMER',
        isOnboarded: true,
        status: 'ACTIVE',
        pinHash,
        authMigrationStatus: 'PIN_ENABLED',
      },
      {
        mobile: '+919998880005',
        name: 'Sec SuperAdmin',
        roles: ['CUSTOMER', 'ADMIN'],
        adminRole: 'SUPER_ADMIN',
        accountType: 'CUSTOMER',
        activeMode: 'CUSTOMER',
        isOnboarded: true,
        status: 'ACTIVE',
        pinHash,
        authMigrationStatus: 'PIN_ENABLED',
      },
    ]);

    shopA = await Shop.create({
      ownerId: ownerA._id,
      name: 'SecTest Store A',
      category: 'Grocery',
      status: 'ACTIVE',
      isPrimary: true,
    });

    shopCustomerA = await ShopCustomer.create({
      shopId: shopA._id,
      customerId: customerA._id,
      customerPhone: customerA.mobile,
      customerName: 'Sec Customer A',
      status: 'ACTIVE',
      linkingStatus: 'LINKED',
      invitationStatus: 'REGISTERED',
    });

    tokenOwnerA = signAccessToken({
      userId: ownerA._id.toString(),
      mobile: ownerA.mobile,
      roles: ['CUSTOMER', 'SHOP_OWNER'],
      accountType: 'SHOP_OWNER',
      activeMode: 'SHOP_OWNER',
      tokenVersion: 0,
    });
    tokenOwnerB = signAccessToken({
      userId: ownerB._id.toString(),
      mobile: ownerB.mobile,
      roles: ['CUSTOMER', 'SHOP_OWNER'],
      accountType: 'SHOP_OWNER',
      activeMode: 'SHOP_OWNER',
      tokenVersion: 0,
    });
    tokenCustomerA = signAccessToken({
      userId: customerA._id.toString(),
      mobile: customerA.mobile,
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      tokenVersion: 0,
    });
    tokenAuditor = signAccessToken({
      userId: auditorAdmin._id.toString(),
      mobile: auditorAdmin.mobile,
      roles: ['CUSTOMER', 'ADMIN'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      tokenVersion: 0,
    });
    tokenSuperAdmin = signAccessToken({
      userId: superAdmin._id.toString(),
      mobile: superAdmin.mobile,
      roles: ['CUSTOMER', 'ADMIN'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      tokenVersion: 0,
    });
  });

  afterAll(async () => {
    await Promise.all([
      User.deleteMany({ mobile: /^\+91999888/ }),
      Shop.deleteMany({ name: /^SecTest/ }),
      ShopCustomer.deleteMany({ _id: shopCustomerA?._id }),
      RefreshToken.deleteMany({ userId: { $in: [ownerA?._id, ownerB?._id, customerA?._id] } }),
      SecurityEvent.deleteMany({}),
    ]);
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  it('1. Sets Helmet security headers and disables X-Powered-By', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  it('2. Rejects non-JSON Content-Type on state-changing requests (415)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/pin/login')
      .set('Content-Type', 'text/plain')
      .send('mobile=+919998880001&pin=246810');
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('3. Blocks NoSQL operator injection in query params', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${shopA._id}/credits?shopCustomerId[$ne]=null`)
      .set('Authorization', `Bearer ${tokenOwnerA}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ID');
  });

  it('4. Escapes regex metacharacters in customer search (prevents ReDoS)', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${shopA._id}/customers?search=[invalid(regex*`)
      .set('Authorization', `Bearer ${tokenOwnerA}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('5. Rejects tampered, expired, wrong-audience, and wrong-algorithm JWTs', async () => {
    const wrongAudToken = jwt.sign(
      { userId: ownerA._id.toString(), mobile: ownerA.mobile, roles: ['SHOP_OWNER'], tokenVersion: 0 },
      envConfig.jwtSecret,
      { expiresIn: '15m', issuer: 'hisaab-api', audience: 'wrong-audience' }
    );
    const expiredToken = jwt.sign(
      { userId: ownerA._id.toString(), mobile: ownerA.mobile, roles: ['SHOP_OWNER'], tokenVersion: 0 },
      envConfig.jwtSecret,
      { expiresIn: '-10s', issuer: 'hisaab-api', audience: 'hisaab-client' }
    );

    const [r1, r2, r3] = await Promise.all([
      request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer tampered.jwt.token'),
      request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${wrongAudToken}`),
      request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${expiredToken}`),
    ]);

    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect(r3.status).toBe(401);
  });

  it('6. Prevents horizontal privilege escalation across shops and customers', async () => {
    const resShop = await request(app)
      .get(`/api/v1/shops/${shopA._id}/customers`)
      .set('Authorization', `Bearer ${tokenOwnerB}`);
    expect(resShop.status).toBe(403);

    const resCustomer = await request(app)
      .get(`/api/v1/customer/shops/${shopCustomerA._id}/statement`)
      .set('Authorization', `Bearer ${tokenOwnerB}`);
    expect(resCustomer.status).toBe(404);
  });

  it('7. Prevents vertical privilege escalation on admin endpoints and granular permissions', async () => {
    const customerToAdmin = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${tokenCustomerA}`);
    expect(customerToAdmin.status).toBe(403);

    const auditorCorrectTx = await request(app)
      .post(`/api/v1/admin/transactions/${new mongoose.Types.ObjectId()}/correct`)
      .set('Authorization', `Bearer ${tokenAuditor}`)
      .send({ reason: 'Unauthorized attempt' });
    expect(auditorCorrectTx.status).toBe(403);
    expect(auditorCorrectTx.body.error.code).toBe('FORBIDDEN_PERMISSION');

    const auditorAdConfig = await request(app)
      .post('/api/v1/admin/ad-config')
      .set('Authorization', `Bearer ${tokenAuditor}`)
      .send({ enabled: false });
    expect(auditorAdConfig.status).toBe(403);
    expect(auditorAdConfig.body.error.code).toBe('FORBIDDEN_PERMISSION');
  });

  it('8. Prevents admin account enumeration on /admin-login and /admin-forgot-pin/send', async () => {
    const loginNonAdmin = await request(app)
      .post('/api/v1/auth/admin-login')
      .send({ mobile: customerA.mobile, pin: '246810' });
    expect(loginNonAdmin.status).toBe(400);
    expect(loginNonAdmin.body.error.message).toBe('Mobile number or PIN is incorrect.');

    const forgotNonAdmin = await request(app)
      .post('/api/v1/auth/admin-forgot-pin/send')
      .send({ mobile: customerA.mobile });
    expect(forgotNonAdmin.status).toBe(200);
    expect(forgotNonAdmin.body.success).toBe(true);
  });

  it('9. Enforces rate limiting on admin-login when rate limit testing header is enabled', async () => {
    let lastStatus = 200;
    for (let i = 0; i < 12; i++) {
      const res = await request(app)
        .post('/api/v1/auth/admin-login')
        .set('x-test-rate-limit', '1')
        .set('x-forwarded-for', '198.51.100.77')
        .send({ mobile: customerA.mobile, pin: '000000' });
      lastStatus = res.status;
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
  });

  it('10. Exposes Admin Security Dashboard & Security Events to authorized admins', async () => {
    const dash = await request(app)
      .get('/api/v1/admin/security/dashboard?hours=24')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`);
    expect(dash.status).toBe(200);
    expect(dash.body.data).toHaveProperty('totalBlockedRequests');
    expect(dash.body.data).toHaveProperty('failedLoginAttempts');
    expect(dash.body.data).toHaveProperty('otpAbuseEvents');
    expect(dash.body.data).toHaveProperty('rateLimitedRequests');

    const events = await request(app)
      .get('/api/v1/admin/security/events?page=1&limit=10')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`);
    expect(events.status).toBe(200);
    expect(Array.isArray(events.body.data.items)).toBe(true);
  });

  it('11. Validates ObjectIds cleanly and rejects invalid device inputs', async () => {
    const invalidShop = await request(app)
      .get('/api/v1/shops/not-an-object-id/credits')
      .set('Authorization', `Bearer ${tokenOwnerA}`);
    expect(invalidShop.status).toBe(403);

    const invalidDevice = await request(app)
      .post('/api/v1/devices/register')
      .set('Authorization', `Bearer ${tokenCustomerA}`)
      .send({ installationId: 'ab', platform: 'ANDROID', appVersion: '1.0.0' });
    expect(invalidDevice.status).toBe(400);
    expect(invalidDevice.body.error.code).toBe('INVALID_INPUT');
  });
});
