/**
 * Phase 9: Role-Based Routing, Account Switching & Multi-Store Access Tests
 *
 * Covers:
 * 1. Role behavior:
 *    - Customer login vs Shop Owner login
 *    - Customer access to customer portal
 *    - Customer forbidden from shop owner APIs (credits, payments, dashboard, shop creation)
 *    - Shop owner retaining CUSTOMER role and access
 *    - Rejection of client-supplied roles/permissions
 * 2. Account switching:
 *    - Shop Owner switches between CUSTOMER and SHOP_OWNER activeMode
 *    - Customer blocked from switching to SHOP_OWNER activeMode (403 ROLE_REQUIRED)
 *    - User ID and session tokens remain valid
 *    - Invalid mode strings rejected (400 INVALID_MODE)
 * 3. Customer upgrade to Shop Owner:
 *    - Customer upgrades to SHOP_OWNER
 *    - CUSTOMER role is preserved; SHOP_OWNER role is added
 *    - User ID remains unchanged; customer transactions/records preserved
 *    - Duplicate/repeated upgrade calls rejected (409)
 * 4. Multi-store integration:
 *    - Shop creation and primary store assignment
 *    - Listing owned shops
 *    - Switching active shop and primary shop designation
 *    - Shop ownership authorization check (403 FORBIDDEN when accessing another owner's shop)
 *    - Data isolation between different shops (customers, credits, metrics)
 * 5. Security & Tamper resistance:
 *    - Manipulated shop IDs rejected with 400/403
 *    - Accessing unauthorized shop metrics rejected
 */

import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { ShopCustomer } from '../src/models/ShopCustomer';
import { CreditEntry } from '../src/models/CreditEntry';
import { Payment } from '../src/models/Payment';
import { RefreshToken } from '../src/models/RefreshToken';
import { signAccessToken } from '../src/utils/security';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3009,
  corsOrigins: [],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_test_phase9',
  jwtSecret: 'test_jwt_secret_at_least_32_characters_long_for_security',
  jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

describe('Phase 9: Role-Based Routing, Account Switching & Multi-Store Integration', () => {
  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(testConfig.mongodbUri);
    }
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await User.deleteMany({});
    await Shop.deleteMany({});
    await ShopCustomer.deleteMany({});
    await CreditEntry.deleteMany({});
    await Payment.deleteMany({});
    await RefreshToken.deleteMany({});
  });

  // Helper to issue tokens for test users
  function createAuthToken(user: any): string {
    return signAccessToken({
      userId: user._id.toString(),
      mobile: user.mobile,
      roles: user.roles,
      tokenVersion: user.tokenVersion || 0,
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 1. Role Behavior & Access Control
  // ───────────────────────────────────────────────────────────────────────────
  describe('1. Role Behavior & Access Control', () => {
    it('allows CUSTOMER to access customer portal routes', async () => {
      const customer = await User.create({
        mobile: '+919111111111',
        roles: ['CUSTOMER'],
        accountType: 'CUSTOMER',
        activeMode: 'CUSTOMER',
        isOnboarded: true,
        status: 'ACTIVE',
      });
      const token = createAuthToken(customer);

      const res = await request(app)
        .get('/api/v1/customer/shops')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.relationships)).toBe(true);
    });

    it('blocks CUSTOMER from accessing SHOP_OWNER protected routes (403)', async () => {
      const customer = await User.create({
        mobile: '+919111111112',
        roles: ['CUSTOMER'],
        accountType: 'CUSTOMER',
        activeMode: 'CUSTOMER',
        isOnboarded: true,
        status: 'ACTIVE',
      });
      const token = createAuthToken(customer);

      // Attempt shop creation
      const resShopCreate = await request(app)
        .post('/api/v1/shops')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Unauthorized Shop' });

      expect(resShopCreate.status).toBe(403);
      expect(resShopCreate.body.error.code).toBe('FORBIDDEN');

      // Attempt fetching dashboard of a fake shop
      const fakeShopId = new mongoose.Types.ObjectId().toString();
      const resDashboard = await request(app)
        .get(`/api/v1/shops/${fakeShopId}/dashboard`)
        .set('Authorization', `Bearer ${token}`);

      expect(resDashboard.status).toBe(403);
      expect(resDashboard.body.error.code).toBe('FORBIDDEN');
    });

    it('Shop Owner retains CUSTOMER role and access', async () => {
      const shopOwner = await User.create({
        mobile: '+919222222222',
        roles: ['CUSTOMER', 'SHOP_OWNER'],
        accountType: 'SHOP_OWNER',
        activeMode: 'SHOP_OWNER',
        isOnboarded: true,
        status: 'ACTIVE',
      });
      const token = createAuthToken(shopOwner);

      // Can access Customer Portal
      const resCustomer = await request(app)
        .get('/api/v1/customer/shops')
        .set('Authorization', `Bearer ${token}`);

      expect(resCustomer.status).toBe(200);
      expect(resCustomer.body.success).toBe(true);

      // Can access Shop Owner routes (listing shops)
      const resShop = await request(app)
        .get('/api/v1/shops')
        .set('Authorization', `Bearer ${token}`);

      expect(resShop.status).toBe(200);
      expect(resShop.body.success).toBe(true);
    });

    it('rejects client attempt to inject unauthorized roles', async () => {
      const customer = await User.create({
        mobile: '+919111111113',
        roles: ['CUSTOMER'],
        accountType: 'CUSTOMER',
        activeMode: 'CUSTOMER',
        isOnboarded: true,
        status: 'ACTIVE',
      });
      const token = createAuthToken(customer);

      const res = await request(app)
        .post('/api/v1/auth/upgrade-to-shop-owner')
        .set('Authorization', `Bearer ${token}`)
        .send({ roles: ['ADMIN', 'SUPER_ADMIN'], accountType: 'ADMIN' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ROLE_ASSIGNMENT_NOT_ALLOWED');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Account Switching
  // ───────────────────────────────────────────────────────────────────────────
  describe('2. Account Switching', () => {
    it('allows Shop Owner to switch between SHOP_OWNER and CUSTOMER modes safely', async () => {
      const shopOwner = await User.create({
        mobile: '+919333333333',
        roles: ['CUSTOMER', 'SHOP_OWNER'],
        accountType: 'SHOP_OWNER',
        activeMode: 'SHOP_OWNER',
        isOnboarded: true,
        status: 'ACTIVE',
      });
      const token = createAuthToken(shopOwner);

      // Switch to CUSTOMER mode
      const resToCust = await request(app)
        .post('/api/v1/auth/switch-mode')
        .set('Authorization', `Bearer ${token}`)
        .send({ mode: 'CUSTOMER' });

      expect(resToCust.status).toBe(200);
      expect(resToCust.body.success).toBe(true);
      expect(resToCust.body.data.user.activeMode).toBe('CUSTOMER');
      expect(resToCust.body.data.user.id).toBe(shopOwner._id.toString());

      // Verify DB updated
      const updatedUser1 = await User.findById(shopOwner._id);
      expect(updatedUser1?.activeMode).toBe('CUSTOMER');
      expect(updatedUser1?.roles).toEqual(expect.arrayContaining(['CUSTOMER', 'SHOP_OWNER']));

      // Switch back to SHOP_OWNER mode
      const resToShop = await request(app)
        .post('/api/v1/auth/switch-mode')
        .set('Authorization', `Bearer ${token}`)
        .send({ mode: 'SHOP_OWNER' });

      expect(resToShop.status).toBe(200);
      expect(resToShop.body.success).toBe(true);
      expect(resToShop.body.data.user.activeMode).toBe('SHOP_OWNER');
      expect(resToShop.body.data.user.id).toBe(shopOwner._id.toString());
    });

    it('rejects CUSTOMER attempt to switch to SHOP_OWNER mode (403 ROLE_REQUIRED)', async () => {
      const customer = await User.create({
        mobile: '+919444444444',
        roles: ['CUSTOMER'],
        accountType: 'CUSTOMER',
        activeMode: 'CUSTOMER',
        isOnboarded: true,
        status: 'ACTIVE',
      });
      const token = createAuthToken(customer);

      const res = await request(app)
        .post('/api/v1/auth/switch-mode')
        .set('Authorization', `Bearer ${token}`)
        .send({ mode: 'SHOP_OWNER' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ROLE_REQUIRED');

      // Verify user DB mode remains unchanged
      const freshUser = await User.findById(customer._id);
      expect(freshUser?.activeMode).toBe('CUSTOMER');
    });

    it('rejects invalid mode strings (400 INVALID_MODE)', async () => {
      const shopOwner = await User.create({
        mobile: '+919555555555',
        roles: ['CUSTOMER', 'SHOP_OWNER'],
        accountType: 'SHOP_OWNER',
        activeMode: 'SHOP_OWNER',
        isOnboarded: true,
        status: 'ACTIVE',
      });
      const token = createAuthToken(shopOwner);

      const res = await request(app)
        .post('/api/v1/auth/switch-mode')
        .set('Authorization', `Bearer ${token}`)
        .send({ mode: 'SUPER_ADMIN' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_MODE');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. Customer Upgrade to Shop Owner
  // ───────────────────────────────────────────────────────────────────────────
  describe('3. Customer Upgrade to Shop Owner', () => {
    it('successfully upgrades Customer to Shop Owner without duplicating account', async () => {
      const customer = await User.create({
        mobile: '+919666666666',
        roles: ['CUSTOMER'],
        accountType: 'CUSTOMER',
        activeMode: 'CUSTOMER',
        isOnboarded: false,
        status: 'ACTIVE',
      });
      const token = createAuthToken(customer);

      const res = await request(app)
        .post('/api/v1/auth/upgrade-to-shop-owner')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Ramesh Patel', shopName: 'Ramesh Kirana Store' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.roles).toContain('CUSTOMER');
      expect(res.body.data.user.roles).toContain('SHOP_OWNER');
      expect(res.body.data.user.accountType).toBe('SHOP_OWNER');
      expect(res.body.data.user.activeMode).toBe('SHOP_OWNER');
      expect(res.body.data.user.id).toBe(customer._id.toString());

      // Verify store was created and assigned
      const createdShop = await Shop.findOne({ ownerId: customer._id });
      expect(createdShop).not.toBeNull();
      expect(createdShop?.name).toBe('Ramesh Kirana Store');
      expect(createdShop?.isPrimary).toBe(true);

      // Verify DB state
      const updatedUser = await User.findById(customer._id);
      expect(updatedUser?.isOnboarded).toBe(true);
      expect(updatedUser?.primaryShopId?.toString()).toBe(createdShop?._id.toString());
    });

    it('rejects duplicate upgrade calls (409 ONBOARDING_ALREADY_COMPLETE)', async () => {
      const alreadyOwner = await User.create({
        mobile: '+919777777777',
        roles: ['CUSTOMER', 'SHOP_OWNER'],
        accountType: 'SHOP_OWNER',
        activeMode: 'SHOP_OWNER',
        isOnboarded: true,
        status: 'ACTIVE',
      });
      const token = createAuthToken(alreadyOwner);

      const res = await request(app)
        .post('/api/v1/auth/upgrade-to-shop-owner')
        .set('Authorization', `Bearer ${token}`)
        .send({ shopName: 'Another Store' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ONBOARDING_ALREADY_COMPLETE');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 4. Multi-Store Integration & Isolation
  // ───────────────────────────────────────────────────────────────────────────
  describe('4. Multi-Store Integration & Data Isolation', () => {
    it('manages multiple shops, auto-designating the first shop as primary', async () => {
      const owner = await User.create({
        mobile: '+919888888888',
        roles: ['CUSTOMER', 'SHOP_OWNER'],
        accountType: 'SHOP_OWNER',
        activeMode: 'SHOP_OWNER',
        isOnboarded: true,
        status: 'ACTIVE',
      });
      const token = createAuthToken(owner);

      // Create Store 1
      const resShop1 = await request(app)
        .post('/api/v1/shops')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Central Branch', category: 'Grocery' });

      expect(resShop1.status).toBe(201);
      expect(resShop1.body.data.isPrimary).toBe(true);
      const shop1Id = resShop1.body.data.id;

      // Create Store 2
      const resShop2 = await request(app)
        .post('/api/v1/shops')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'North Branch', category: 'Hardware' });

      expect(resShop2.status).toBe(201);
      expect(resShop2.body.data.isPrimary).toBe(false);
      const shop2Id = resShop2.body.data.id;

      // List shops
      const resList = await request(app)
        .get('/api/v1/shops')
        .set('Authorization', `Bearer ${token}`);

      expect(resList.status).toBe(200);
      expect(resList.body.data.length).toBe(2);

      // Designate Store 2 as Primary
      const resPrimary = await request(app)
        .post(`/api/v1/shops/${shop2Id}/primary`)
        .set('Authorization', `Bearer ${token}`);

      expect(resPrimary.status).toBe(200);
      expect(resPrimary.body.data.isPrimary).toBe(true);

      // Verify Store 1 demoted
      const freshShop1 = await Shop.findById(shop1Id);
      expect(freshShop1?.isPrimary).toBe(false);

      const freshShop2 = await Shop.findById(shop2Id);
      expect(freshShop2?.isPrimary).toBe(true);
    });

    it('strictly isolates customer records and transactions across shops', async () => {
      // Owner A
      const ownerA = await User.create({
        mobile: '+919999900001',
        roles: ['CUSTOMER', 'SHOP_OWNER'],
        accountType: 'SHOP_OWNER',
        status: 'ACTIVE',
      });
      const tokenA = createAuthToken(ownerA);

      const shopA = await Shop.create({
        ownerId: ownerA._id,
        name: 'Shop A',
        isPrimary: true,
        status: 'ACTIVE',
      });

      // Owner B
      const ownerB = await User.create({
        mobile: '+919999900002',
        roles: ['CUSTOMER', 'SHOP_OWNER'],
        accountType: 'SHOP_OWNER',
        status: 'ACTIVE',
      });
      const tokenB = createAuthToken(ownerB);

      const shopB = await Shop.create({
        ownerId: ownerB._id,
        name: 'Shop B',
        isPrimary: true,
        status: 'ACTIVE',
      });

      // Add customer to Shop A
      const resAddCustA = await request(app)
        .post(`/api/v1/shops/${shopA._id}/customers`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ phone: '9876543210', name: 'Customer In Shop A' });

      expect(resAddCustA.status).toBe(201);
      const custAId = resAddCustA.body.data.id;

      // Record Credit in Shop A
      const resCreditA = await request(app)
        .post(`/api/v1/shops/${shopA._id}/credits`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          shopCustomerId: custAId,
          amountMinor: 50000, // 500.00 INR
          description: 'Flour & Rice',
        });

      expect(resCreditA.status).toBe(201);

      // Owner B cannot access Shop A details or dashboard
      const resShopAccess = await request(app)
        .get(`/api/v1/shops/${shopA._id}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(resShopAccess.status).toBe(403);
      expect(resShopAccess.body.error.code).toBe('FORBIDDEN');

      const resDashboardAccess = await request(app)
        .get(`/api/v1/shops/${shopA._id}/dashboard`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(resDashboardAccess.status).toBe(403);
      expect(resDashboardAccess.body.error.code).toBe('FORBIDDEN');

      // Owner B cannot post credit into Shop A
      const resCreditTamper = await request(app)
        .post(`/api/v1/shops/${shopA._id}/credits`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          shopCustomerId: custAId,
          amountMinor: 10000,
        });

      expect(resCreditTamper.status).toBe(403);
    });

    it('rejects invalid shop IDs (400 INVALID_ID)', async () => {
      const owner = await User.create({
        mobile: '+919999900003',
        roles: ['CUSTOMER', 'SHOP_OWNER'],
        accountType: 'SHOP_OWNER',
        status: 'ACTIVE',
      });
      const token = createAuthToken(owner);

      const res = await request(app)
        .get('/api/v1/shops/invalid-id-string')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_ID');
    });
  });
});
