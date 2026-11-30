import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { envConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { ShopCustomer } from '../src/models/ShopCustomer';
import { MobileDevice } from '../src/models/MobileDevice';
import { RefreshToken } from '../src/models/RefreshToken';
import { OtpChallenge } from '../src/models/OtpChallenge';
import { AuditLog } from '../src/models/AuditLog';
import { CreditEntry } from '../src/models/CreditEntry';
import { Payment } from '../src/models/Payment';
import { signAccessToken, hashString } from '../src/utils/security';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_admin_user_mgmt';

describe('Hisaab Super Admin: User Edit & Profile Management E2E', () => {
  let app: any;
  let adminUser: any;
  let adminToken: string;
  let regularUser: any;
  let secondaryAdmin: any;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_DB_URI);
    app = createApp(envConfig);

    await User.deleteMany({});
    await Shop.deleteMany({});
    await ShopCustomer.deleteMany({});
    await MobileDevice.deleteMany({});
    await RefreshToken.deleteMany({});
    await OtpChallenge.deleteMany({});
    await AuditLog.deleteMany({});
    await CreditEntry.deleteMany({});
    await Payment.deleteMany({});

    // Setup Primary Admin
    adminUser = await User.create({
      mobile: '+919876500001',
      name: 'System Root Admin',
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

    // Setup Secondary Admin
    secondaryAdmin = await User.create({
      mobile: '+919876500002',
      name: 'Secondary Admin',
      roles: ['ADMIN'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });

    // Setup Target Regular User (Retailer & Customer)
    regularUser = await User.create({
      mobile: '+919876543210',
      name: 'Ramesh Kumar',
      email: 'ramesh@example.com',
      roles: ['SHOP_OWNER', 'CUSTOMER'],
      status: 'ACTIVE',
      preferredLanguage: 'hi',
      tokenVersion: 1,
    });

    // Create a shop owned by regularUser
    const shop = await Shop.create({
      name: 'Ramesh Kirana Store',
      category: 'Grocery',
      phone: '+919876543210',
      ownerId: regularUser._id,
      status: 'ACTIVE',
    });
    regularUser.primaryShopId = shop._id;
    await regularUser.save();

    // Create customer link
    const customerRelationship = await ShopCustomer.create({
      shopId: shop._id,
      customerId: regularUser._id,
      customerPhone: regularUser.mobile,
      displayPhone: '+91 98765 43210',
      customerName: regularUser.name,
      invitationStatus: 'REGISTERED',
      linkingStatus: 'LINKED',
      status: 'ACTIVE',
    });

    // Create a credit and payment transaction for this customer
    await CreditEntry.create({
      shopId: shop._id,
      shopCustomerId: customerRelationship._id,
      amountMinor: 50000, // Rs 500
      currency: 'INR',
      description: 'Monthly groceries',
      effectiveDate: new Date(),
      status: 'FINALIZED',
      createdBy: adminUser._id,
    });

    await Payment.create({
      shopId: shop._id,
      shopCustomerId: customerRelationship._id,
      amountMinor: 20000, // Rs 200
      currency: 'INR',
      description: 'UPI Payment',
      paymentMethod: 'UPI',
      paymentDate: new Date(),
      status: 'FINALIZED',
      receivedBy: adminUser._id,
    });

    // Register a device for regularUser
    await MobileDevice.create({
      userId: regularUser._id,
      installationId: 'device-uuid-test-1',
      platform: 'ANDROID',
      appVersion: '2.4.0',
      status: 'ONLINE',
      lastHeartbeatAt: new Date(),
      registeredAt: new Date(),
    });

    // Create active refresh token
    await RefreshToken.create({
      userId: regularUser._id,
      familyId: 'mock-family-id-1',
      tokenHash: hashString('mock-refresh-token'),
      expiresAt: new Date(Date.now() + 7 * 86400000),
      isRevoked: false,
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  describe('GET /api/v1/admin/users/:userId', () => {
    it('returns full user details with associations, devices, transactions, and stats', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/users/${regularUser._id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const user = res.body.data;
      expect(user.id).toBe(regularUser._id.toString());
      expect(user.name).toBe('Ramesh Kumar');
      expect(user.mobile).toBe('+919876543210');
      expect(user.email).toBe('ramesh@example.com');
      expect(user.preferredLanguage).toBe('hi');
      expect(user.roles).toContain('SHOP_OWNER');
      expect(user.roles).toContain('CUSTOMER');

      // Check owned shops
      expect(user.shops).toHaveLength(1);
      expect(user.shops[0].name).toBe('Ramesh Kirana Store');
      expect(user.shops[0].isPrimary).toBe(true);

      // Check customer associations
      expect(user.customerLinks).toHaveLength(1);
      expect(user.customerLinks[0].currentBalanceMinor).toBe(30000); // 500 - 200 = 300

      // Check devices
      expect(user.devices).toHaveLength(1);
      expect(user.devices[0].platform).toBe('ANDROID');
      expect(user.devices[0].isOnline).toBe(true);

      // Check transactions
      expect(user.recentTransactions.length).toBeGreaterThanOrEqual(2);

      // Check aggregated stats
      expect(user.stats.totalShopsCount).toBe(1);
      expect(user.stats.totalLinkedStoresCount).toBe(1);
      expect(user.stats.totalTransactionsCount).toBe(2);
      expect(user.stats.totalDueMinor).toBe(30000);
    });

    it('returns 404 for non-existent user', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      const res = await request(app)
        .get(`/api/v1/admin/users/${fakeId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  describe('PUT /api/v1/admin/users/:userId (Profile Update)', () => {
    it('successfully updates user profile and records immutable audit diff', async () => {
      const res = await request(app)
        .put(`/api/v1/admin/users/${regularUser._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Ramesh K. Sharma',
          email: 'ramesh.sharma@example.com',
          preferredLanguage: 'ta',
          reason: 'Verified KYC documents',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Ramesh K. Sharma');
      expect(res.body.data.email).toBe('ramesh.sharma@example.com');
      expect(res.body.data.preferredLanguage).toBe('ta');

      // Verify audit log entry
      const audit = await AuditLog.findOne({
        action: 'ADMIN_USER_PROFILE_UPDATED',
        entityId: regularUser._id,
      });
      expect(audit).toBeTruthy();
      expect(audit?.reason).toBe('Verified KYC documents');
      expect(audit?.metadata?.changes?.name?.new).toBe('Ramesh K. Sharma');
    });

    it('rejects duplicate email address belonging to another user', async () => {
      // Create another user with a distinct email
      await User.create({
        mobile: '+919876599999',
        name: 'Another User',
        email: 'duplicate@example.com',
        roles: ['CUSTOMER'],
        status: 'ACTIVE',
      });

      const res = await request(app)
        .put(`/api/v1/admin/users/${regularUser._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: 'duplicate@example.com',
          reason: 'Attempting duplicate email',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/already in use/i);
    });

    it('rejects invalid email format', async () => {
      const res = await request(app)
        .put(`/api/v1/admin/users/${regularUser._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: 'not-an-email',
          reason: 'Invalid email test',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/invalid email/i);
    });
  });

  describe('POST /api/v1/admin/users/:userId/status (Account Status Transition)', () => {
    it('requires a mandatory documented reason', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/users/${regularUser._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'SUSPENDED',
          reason: '',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('REASON_REQUIRED');
    });

    it('suspends user, revokes sessions, and records audit trail', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/users/${regularUser._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'SUSPENDED',
          reason: 'Suspicious activities flagged by risk engine',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const updated = await User.findById(regularUser._id);
      expect(updated?.status).toBe('SUSPENDED');

      // Check refresh token was revoked
      const tokens = await RefreshToken.find({ userId: regularUser._id });
      expect(tokens.every((t) => t.isRevoked)).toBe(true);

      // Verify audit log
      const audit = await AuditLog.findOne({
        action: 'ADMIN_USER_STATUS_CHANGED',
        entityId: regularUser._id,
      }).sort({ createdAt: -1 });
      expect(audit?.reason).toBe('Suspicious activities flagged by risk engine');
      expect(audit?.metadata?.newStatus).toBe('SUSPENDED');
    });

    it('prevents administrative self-lockout', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/users/${adminUser._id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'SUSPENDED',
          reason: 'Accidental self suspend',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/self-lockout/i);
    });

    it('prevents suspending the last active administrator', async () => {
      // Suspend secondary admin first so adminUser is the only active admin
      await User.findByIdAndUpdate(secondaryAdmin._id, { status: 'SUSPENDED' });

      const adminService = new (require('../src/services/admin.service').AdminService)();

      await expect(
        adminService.updateUserStatus(
          adminUser._id.toString(),
          'SUSPENDED',
          secondaryAdmin._id.toString(),
          'Attempting to suspend last admin'
        )
      ).rejects.toThrow(/last active administrator/i);

      // Restore secondary admin
      await User.findByIdAndUpdate(secondaryAdmin._id, { status: 'ACTIVE' });
    });
  });

  describe('Mobile Change OTP Verification Workflow', () => {
    const newMobile = '9876511111';
    const normalizedNewMobile = '+919876511111';

    it('rejects invalid mobile numbers format', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/users/${regularUser._id}/change-mobile/request-otp`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          newMobile: '12345',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/invalid indian mobile/i);
    });

    it('prevents mobile change if new number is already registered to another account (account merge blocked)', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/users/${regularUser._id}/change-mobile/request-otp`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          newMobile: adminUser.mobile, // Already exists
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/account merge prohibited/i);
    });

    it('dispatches OTP challenge to new verified phone number', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/users/${regularUser._id}/change-mobile/request-otp`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          newMobile,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.mobile).toBe(normalizedNewMobile);
      expect(res.body.data.expiresInSeconds).toBeGreaterThan(0);
    });

    it('fails OTP verification if incorrect code is provided', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/users/${regularUser._id}/change-mobile/verify-otp`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          newMobile,
          otp: '000000',
          reason: 'Phone lost and user acquired new SIM card',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/incorrect verification code/i);
    });

    it('successfully updates mobile number, revokes previous sessions, and logs audit', async () => {
      // Find the created challenge to get its OTP
      const challenge = await OtpChallenge.findOne({
        mobile: normalizedNewMobile,
        consumed: false,
      }).sort({ createdAt: -1 });
      expect(challenge).toBeTruthy();

      // In test mode, create a challenge with known OTP hash
      const knownOtp = '654321';
      challenge!.otpHash = hashString(knownOtp);
      await challenge!.save();

      const oldMobile = regularUser.mobile;

      const res = await request(app)
        .post(`/api/v1/admin/users/${regularUser._id}/change-mobile/verify-otp`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          newMobile,
          otp: knownOtp,
          reason: 'Phone lost and user acquired new SIM card with government ID proof',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify user document was updated
      const updatedUser = await User.findById(regularUser._id);
      expect(updatedUser?.mobile).toBe(normalizedNewMobile);
      expect(updatedUser?.isMobileVerified).toBe(true);

      // Verify device was revoked
      const device = await MobileDevice.findOne({ userId: regularUser._id });
      expect(device?.status).toBe('REVOKED');
      expect(device?.revocationReason).toMatch(/mobile number updated by admin/i);

      // Verify ShopCustomer links updated to new mobile
      const shopCustomer = await ShopCustomer.findOne({ customerId: regularUser._id });
      expect(shopCustomer?.customerPhone).toBe(normalizedNewMobile);

      // Verify audit trail
      const audit = await AuditLog.findOne({
        action: 'ADMIN_USER_MOBILE_CHANGED',
        entityId: regularUser._id,
      });
      expect(audit).toBeTruthy();
      expect(audit?.metadata?.oldMobile).toBe(oldMobile);
      expect(audit?.metadata?.newMobile).toBe(normalizedNewMobile);
    });
  });

  describe('GET /api/v1/admin/users/:userId/audit-history', () => {
    it('returns change history and audit entries for the user', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/users/${regularUser._id}/audit-history`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      const actions = res.body.data.map((a: any) => a.action);
      expect(actions).toContain('ADMIN_USER_PROFILE_UPDATED');
      expect(actions).toContain('ADMIN_USER_STATUS_CHANGED');
      expect(actions).toContain('ADMIN_USER_MOBILE_CHANGED');
    });
  });
});
