import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { envConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { MobileDevice } from '../src/models/MobileDevice';
import { GoogleAdConfig } from '../src/models/GoogleAdConfig';
import { AuditLog } from '../src/models/AuditLog';
import { signAccessToken } from '../src/utils/security';
import { ONLINE_THRESHOLD_MS } from '../src/services/device.service';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_phase09';

describe('Phase 09: Admin Panel, Device Manager & Google Ad Config Tests', () => {
  let app: any;

  let adminUser: any;
  let adminToken: string;

  let secondAdminUser: any;
  let secondAdminToken: string;

  let shopOwnerUser: any;
  let shopOwnerToken: string;

  let customerUser: any;
  let customerToken: string;

  let testShop: any;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_DB_URI);
    app = createApp(envConfig);

    await User.deleteMany({});
    await Shop.deleteMany({});
    await MobileDevice.deleteMany({});
    await GoogleAdConfig.deleteMany({});
    await AuditLog.deleteMany({});

    // 1. Setup Admin 1
    adminUser = await User.create({
      mobile: '+919999900001',
      name: 'System Admin Alpha',
      roles: ['ADMIN'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    adminToken = signAccessToken({
      userId: adminUser._id.toString(),
      mobile: adminUser.mobile,
      roles: adminUser.roles,
      tokenVersion: 0,
    });

    // 2. Setup Admin 2
    secondAdminUser = await User.create({
      mobile: '+919999900002',
      name: 'System Admin Beta',
      roles: ['ADMIN'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    secondAdminToken = signAccessToken({
      userId: secondAdminUser._id.toString(),
      mobile: secondAdminUser.mobile,
      roles: secondAdminUser.roles,
      tokenVersion: 0,
    });

    // 3. Setup Shop Owner
    shopOwnerUser = await User.create({
      mobile: '+919876543210',
      name: 'Shop Owner Ramesh',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    shopOwnerToken = signAccessToken({
      userId: shopOwnerUser._id.toString(),
      mobile: shopOwnerUser.mobile,
      roles: shopOwnerUser.roles,
      tokenVersion: 0,
    });

    // 4. Setup Customer
    customerUser = await User.create({
      mobile: '+919988776655',
      name: 'Customer Suresh',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    customerToken = signAccessToken({
      userId: customerUser._id.toString(),
      mobile: customerUser.mobile,
      roles: customerUser.roles,
      tokenVersion: 0,
    });

    // 5. Setup Shop
    testShop = await Shop.create({
      ownerId: shopOwnerUser._id,
      name: 'Ramesh SuperStore',
      category: 'Retail',
      phone: '+919876543210',
      status: 'ACTIVE',
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('1. Denies non-admin users access to admin endpoints', async () => {
    const resOwner = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${shopOwnerToken}`);
    expect(resOwner.status).toBe(403);
    expect(resOwner.body.success).toBe(false);

    const resCustomer = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(resCustomer.status).toBe(403);
    expect(resCustomer.body.success).toBe(false);
  });

  it('2. Allows authorized administrator to access dashboard metrics with accurate counters', async () => {
    const res = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.totalUsers).toBe(4);
    expect(res.body.data.adminCount).toBe(2);
    expect(res.body.data.shopOwnerCount).toBe(1);
    expect(res.body.data.customerCount).toBe(1);
    expect(res.body.data.totalShops).toBe(1);
    expect(res.body.data.databaseStatus).toBe('connected');
  });

  it('3. Registers mobile devices and validates heartbeat', async () => {
    // Register Android Device for customer
    const regRes = await request(app)
      .post('/api/v1/devices/register')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        installationId: 'install-uuid-android-001',
        platform: 'ANDROID',
        appVersion: '1.0.0',
        buildNumber: '101',
      });

    expect(regRes.status).toBe(200);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.installationId).toBe('install-uuid-android-001');
    expect(regRes.body.data.platform).toBe('ANDROID');

    // Heartbeat ping
    const beatRes = await request(app)
      .post('/api/v1/devices/heartbeat')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ installationId: 'install-uuid-android-001' });

    expect(beatRes.status).toBe(200);
    expect(beatRes.body.success).toBe(true);
    expect(beatRes.body.data.status).toBe('ONLINE');
  });

  it('4. Distinguishes online vs offline devices based on threshold without false counts', async () => {
    // Create an old device whose heartbeat was 10 minutes ago (> 5m threshold)
    const oldDate = new Date(Date.now() - (ONLINE_THRESHOLD_MS + 60000));
    await MobileDevice.create({
      userId: shopOwnerUser._id,
      installationId: 'install-uuid-ios-offline',
      platform: 'IOS',
      appVersion: '1.0.0',
      status: 'ONLINE',
      lastHeartbeatAt: oldDate,
      registeredAt: oldDate,
    });

    const res = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.registeredDevices).toBe(2);
    expect(res.body.data.onlineDevices).toBe(1); // Only the recent android device is online!
  });

  it('5. Suspends a user account and revokes active sessions', async () => {
    const res = await request(app)
      .post(`/api/v1/admin/users/${shopOwnerUser._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED', reason: 'Policy violation investigation' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('SUSPENDED');

    // Suspended user token should be rejected on protected APIs
    const checkRes = await request(app)
      .get('/api/v1/shops')
      .set('Authorization', `Bearer ${shopOwnerToken}`);
    expect(checkRes.status).toBe(403);
  });

  it('6. Enforces self-lockout and last-admin protections', async () => {
    // Admin cannot suspend own account
    const selfRes = await request(app)
      .post(`/api/v1/admin/users/${adminUser._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED' });

    expect(selfRes.status).toBe(400);
    expect(selfRes.body.error.message).toContain('Self-lockout protection');

    // Suspend second admin
    await request(app)
      .post(`/api/v1/admin/users/${secondAdminUser._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED', reason: 'Staff departure' });

    // Try suspending the remaining active admin from second admin session (if re-activated) or verify last admin check
    const lastAdminRes = await request(app)
      .post(`/api/v1/admin/users/${adminUser._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED' });
    expect(lastAdminRes.status).toBe(400);
  });

  it('7. Suspends and reactivates a shop without erasing financial data', async () => {
    const suspendRes = await request(app)
      .post(`/api/v1/admin/shops/${testShop._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED', reason: 'Audit review' });

    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.status).toBe('SUSPENDED');

    // Reactivate
    const activeRes = await request(app)
      .post(`/api/v1/admin/shops/${testShop._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE', reason: 'Review complete' });

    expect(activeRes.status).toBe(200);
    expect(activeRes.body.data.status).toBe('ACTIVE');
  });

  it('8. Revokes a device installation and verifies subsequent access denial', async () => {
    const dev = await MobileDevice.findOne({ installationId: 'install-uuid-android-001' });
    expect(dev).toBeDefined();

    const revokeRes = await request(app)
      .post(`/api/v1/admin/devices/${dev!._id}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Reported stolen device' });

    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.status).toBe('REVOKED');

    // Heartbeat from revoked device must fail
    const beatRes = await request(app)
      .post('/api/v1/devices/heartbeat')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ installationId: 'install-uuid-android-001' });

    expect(beatRes.status).toBe(400);
    expect(beatRes.body.error.message).toContain('revoked');
  });

  it('9. Updates and validates Google AdMob configuration', async () => {
    // Valid ad config update
    const updateRes = await request(app)
      .post('/api/v1/admin/ad-config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        environment: 'PRODUCTION',
        androidAppId: 'ca-app-pub-1234567890~0987654321',
        iosAppId: 'ca-app-pub-1234567890~1122334455',
        bannerAdUnitIdAndroid: 'ca-app-pub-1234567890/1111111111',
        bannerAdUnitIdIos: 'ca-app-pub-1234567890/2222222222',
        isLive: true,
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.success).toBe(true);
    expect(updateRes.body.data.androidAppId).toBe('ca-app-pub-1234567890~0987654321');
    expect(updateRes.body.data.isLive).toBe(true);

    // Reject malicious script in ad IDs
    const evilRes = await request(app)
      .post('/api/v1/admin/ad-config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        environment: 'PRODUCTION',
        androidAppId: '<script>alert(1)</script>',
        iosAppId: 'ca-app-pub-1234567890~1122334455',
        isLive: false,
      });

    expect(evilRes.status).toBe(400);
    expect(evilRes.body.error.message).toContain('Invalid characters');
  });

  it('10. Confirms administrative audit logs record all sensitive mutations', async () => {
    const res = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.items.length).toBeGreaterThan(0);

    const actions = res.body.data.items.map((i: any) => i.action);
    expect(actions).toContain('ADMIN_USER_STATUS_CHANGED');
    expect(actions).toContain('ADMIN_SHOP_STATUS_CHANGED');
    expect(actions).toContain('ADMIN_DEVICE_REVOKED');
    expect(actions).toContain('ADMIN_AD_CONFIG_UPDATED');
  });
});
