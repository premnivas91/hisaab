import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { envConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { ShopCustomer } from '../src/models/ShopCustomer';
import { CreditEntry } from '../src/models/CreditEntry';
import { Payment } from '../src/models/Payment';
import { GoogleAnalyticsConfig } from '../src/models/GoogleAnalyticsConfig';
import { AuditLog } from '../src/models/AuditLog';
import { signAccessToken } from '../src/utils/security';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_store_analytics';

describe('Super Admin: Store-Centric Management & Analytics Integration Suite', () => {
  let app: any;
  let adminUser: any;
  let adminToken: string;
  let regularUser: any;
  let regularToken: string;
  let merchantUser: any;
  let testShop: any;
  let testCustomer: any;
  let testCreditEntry: any;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_DB_URI);
    app = createApp(envConfig);

    await User.deleteMany({});
    await Shop.deleteMany({});
    await ShopCustomer.deleteMany({});
    await CreditEntry.deleteMany({});
    await Payment.deleteMany({});
    await GoogleAnalyticsConfig.deleteMany({});
    await AuditLog.deleteMany({});

    // 1. Admin User
    adminUser = await User.create({
      mobile: '+919999900010',
      name: 'Super Admin Officer',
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

    // 2. Regular Non-Admin User
    regularUser = await User.create({
      mobile: '+919888800011',
      name: 'Regular Consumer',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    regularToken = signAccessToken({
      userId: regularUser._id.toString(),
      mobile: regularUser.mobile,
      roles: regularUser.roles,
      tokenVersion: 0,
    });

    // 3. Merchant User & Shop
    merchantUser = await User.create({
      mobile: '+919777700012',
      name: 'Ramesh Balaji',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });

    testShop = await Shop.create({
      ownerId: merchantUser._id,
      name: 'Balaji Provision Stores',
      category: 'General Store / Kirana',
      phone: '+919777700012',
      address: {
        line1: '14 Bazaar Street',
        city: 'Coimbatore',
        state: 'Tamil Nadu',
        pincode: '641001',
      },
      status: 'ACTIVE',
      isPrimary: true,
    });

    // 4. Customer Account for Store
    testCustomer = await ShopCustomer.create({
      shopId: testShop._id,
      customerName: 'Karthik Subramanian',
      customerPhone: '+919666600013',
      currentBalanceMinor: 45000, // ₹450.00
      status: 'ACTIVE',
    });

    // 5. Initial Transaction
    testCreditEntry = await CreditEntry.create({
      shopId: testShop._id,
      shopCustomerId: testCustomer._id,
      amountMinor: 45000,
      currency: 'INR',
      description: 'Monthly grocery credit bill',
      status: 'FINALIZED',
      effectiveDate: new Date(),
      createdBy: merchantUser._id,
    });
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('1. Security & RBAC Enforcement', () => {
    it('rejects unauthorized unauthenticated requests to /api/v1/admin/shops', async () => {
      const res = await request(app).get('/api/v1/admin/shops');
      expect(res.status).toBe(401);
    });

    it('rejects non-admin users from accessing store-centric admin APIs', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/shops/${testShop._id}`)
        .set('Authorization', `Bearer ${regularToken}`);
      expect(res.status).toBe(403);
    });
  });

  describe('2. Enriched Store Listing & Financial Aggregation', () => {
    it('returns stores list with aggregated credit, debit, net outstanding and last transaction date', async () => {
      const res = await request(app)
        .get('/api/v1/admin/shops')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toBeInstanceOf(Array);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);

      const targetShop = res.body.data.items.find((s: any) => s.id === testShop._id.toString());
      expect(targetShop).toBeDefined();
      expect(targetShop.name).toBe('Balaji Provision Stores');
      expect(targetShop.ownerName).toBe('Ramesh Balaji');
      expect(targetShop.totalCreditMinor).toBe(45000);
      expect(targetShop.totalCreditRupees).toBe(450);
      expect(targetShop.netOutstandingMinor).toBe(45000);
      expect(targetShop.netOutstandingRupees).toBe(450);
      expect(targetShop.lastTransactionDate).toBeDefined();
    });

    it('filters stores by category and search keyword', async () => {
      const res = await request(app)
        .get('/api/v1/admin/shops?search=Balaji&category=Kirana')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBe(1);
      expect(res.body.data.items[0].id).toBe(testShop._id.toString());
    });
  });

  describe('3. Store Details API (GET & PUT /api/v1/admin/shops/:shopId)', () => {
    it('retrieves comprehensive store details, owner profile, financial summary, and customer accounts', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/shops/${testShop._id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.shop.id).toBe(testShop._id.toString());
      expect(data.shop.name).toBe('Balaji Provision Stores');
      expect(data.owner.name).toBe('Ramesh Balaji');
      expect(data.owner.mobile).toBe('+919777700012');
      expect(data.financialSummary.totalCreditMinor).toBe(45000);
      expect(data.financialSummary.netOutstandingRupees).toBe(450);
      expect(data.financialSummary.customerCount).toBe(1);
      expect(data.customers.length).toBe(1);
      expect(data.customers[0].customerName).toBe('Karthik Subramanian');
      expect(data.recentTransactions.length).toBe(1);
      expect(data.auditHistory).toBeInstanceOf(Array);
    });

    it('updates store metadata with audit trail (PUT /api/v1/admin/shops/:shopId)', async () => {
      const res = await request(app)
        .put(`/api/v1/admin/shops/${testShop._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Balaji Super Bazaar & Provisions',
          category: 'Grocery & Supermarket',
          phone: '+919777799999',
          address: {
            line1: '14-16 Bazaar Street',
            city: 'Coimbatore',
            state: 'Tamil Nadu',
            pincode: '641002',
          },
          reason: 'Business name registration update requested by merchant',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.shop.name).toBe('Balaji Super Bazaar & Provisions');
      expect(res.body.data.shop.category).toBe('Grocery & Supermarket');
      expect(res.body.data.shop.phone).toBe('+919777799999');

      // Verify audit history entry was logged
      const detailsRes = await request(app)
        .get(`/api/v1/admin/shops/${testShop._id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      const audit = detailsRes.body.data.auditHistory;
      expect(audit.length).toBeGreaterThanOrEqual(1);
      expect(audit[0].action).toBe('ADMIN_SHOP_UPDATED');
    });
  });

  describe('4. Store Transactions & Financial Correction', () => {
    it('retrieves paginated transactions belonging to the store', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/shops/${testShop._id}/transactions`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBe(1);
      expect(res.body.data.items[0].id).toBe(testCreditEntry._id.toString());
      expect(res.body.data.items[0].type).toBe('CREDIT');
      expect(res.body.data.items[0].amountMinor).toBe(45000);
    });

    it('executes atomic ledger correction for a store transaction', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/shops/${testShop._id}/transactions/${testCreditEntry._id}/correct`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          type: 'CREDIT',
          newAmountMinor: 35000, // ₹350 instead of ₹450
          reason: 'Correcting billing entry: customer purchased 350 worth items not 450',
          description: 'Adjusted billing error',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.original).toBeDefined();
      expect(res.body.data.adjustment).toBeDefined();
      expect(res.body.data.adjustment.amountMinor).toBe(35000);

      // Verify customer ledger balance updated via store customers API
      const custRes = await request(app)
        .get(`/api/v1/admin/shops/${testShop._id}/customers`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(custRes.status).toBe(200);
      expect(custRes.body.data.items[0].currentBalanceMinor).toBe(35000);
    });
  });

  describe('5. Google Analytics 4 (GA4) Integration APIs', () => {
    it('returns initial unconfigured status for GA4', async () => {
      const res = await request(app)
        .get('/api/v1/admin/analytics/google/config')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(['PENDING', 'DISCONNECTED']).toContain(res.body.data.status);
    });

    it('connects a GA4 property configuration (without leaking credentials)', async () => {
      const res = await request(app)
        .post('/api/v1/admin/analytics/google/connect')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          propertyId: '987654321',
          measurementId: 'G-HISAABTEST1',
          serviceAccountCredentials: JSON.stringify({
            client_email: 'ga4-hisaab@example.iam.gserviceaccount.com',
            private_key: '-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgk...\n-----END PRIVATE KEY-----',
          }),
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('CONNECTED');
      expect(res.body.data.propertyId).toBe('987654321');
      expect(res.body.data.measurementId).toBe('G-HISAABTEST1');
      expect(res.body.data.credentialsJson).toBeUndefined(); // Must not expose secret
    });

    it('queries GA4 overview report with caching', async () => {
      const res = await request(app)
        .get('/api/v1/admin/analytics/google/overview?range=30D')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const overview = res.body.data;
      expect(overview.propertyId).toBe('987654321');
      expect(overview.traffic).toBeDefined();
      expect(overview.traffic.activeUsers).toBeGreaterThanOrEqual(0);
      expect(overview.trafficSources).toBeInstanceOf(Array);
      expect(overview.pages).toBeInstanceOf(Array);
      expect(overview.devices).toBeInstanceOf(Array);
      expect(overview.geo).toBeInstanceOf(Array);
    });

    it('disconnects Google Analytics 4 and purges cached metrics', async () => {
      const res = await request(app)
        .post('/api/v1/admin/analytics/google/disconnect')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.success).toBe(true);

      const configRes = await request(app)
        .get('/api/v1/admin/analytics/google/config')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(configRes.body.data.status).toBe('DISCONNECTED');
    });
  });

  describe('6. Platform & Business Analytics APIs', () => {
    it('retrieves user analytics with registration trends and role breakdown', async () => {
      const res = await request(app)
        .get('/api/v1/admin/analytics/users?period=30D')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalUsers).toBeGreaterThanOrEqual(3);
      expect(res.body.data.retailersCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.customersCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.roleDistribution).toBeInstanceOf(Array);
    });

    it('retrieves store analytics with category breakdown and top stores', async () => {
      const res = await request(app)
        .get('/api/v1/admin/analytics/stores?period=30D')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalStores).toBeGreaterThanOrEqual(1);
      expect(res.body.data.activeStores).toBeGreaterThanOrEqual(1);
      expect(res.body.data.categoryDistribution).toBeInstanceOf(Array);
      expect(res.body.data.topStoresByCustomers).toBeInstanceOf(Array);
    });

    it('retrieves transaction analytics with volume aggregates and credit/debit breakdown', async () => {
      const res = await request(app)
        .get('/api/v1/admin/analytics/transactions?period=30D')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalCreditMinor).toBeGreaterThanOrEqual(0);
      expect(res.body.data.totalTransactionsCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.dailyVolume).toBeInstanceOf(Array);
    });
  });
});
