import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { envConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { ShopCustomer } from '../src/models/ShopCustomer';
import { CreditEntry } from '../src/models/CreditEntry';
import { Payment } from '../src/models/Payment';
import { Dispute } from '../src/models/Dispute';
import { Notification } from '../src/models/Notification';
import { AuditLog } from '../src/models/AuditLog';
import { FinancialLedgerService } from '../src/services/financialLedger.service';
import { signAccessToken } from '../src/utils/security';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_admin_control';

describe('Super Admin Control Center: End-to-End Suite', () => {
  let app: any;
  let adminUser: any;
  let adminToken: string;
  let shopOwnerUser: any;
  let shopOwnerToken: string;
  let testShop: any;
  let testCustomer: any;
  let testCredit: any;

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
    await Dispute.deleteMany({});
    await Notification.deleteMany({});
    await AuditLog.deleteMany({});

    // 1. Setup Admin
    adminUser = await User.create({
      mobile: '+919999900001',
      name: 'Super Admin Alpha',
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

    // 2. Setup Shop Owner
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

    // 3. Create Shop
    testShop = await Shop.create({
      name: 'Ramesh SuperStore',
      ownerId: shopOwnerUser._id,
      category: 'GROCERY',
      contactPhone: '+919876543210',
      status: 'ACTIVE',
    });

    // 4. Create Customer
    testCustomer = await ShopCustomer.create({
      shopId: testShop._id,
      customerPhone: '+919879815228',
      customerName: 'Toda Customer',
      status: 'ACTIVE',
    });

    // 5. Create Credit Entry (₹240.00)
    testCredit = await CreditEntry.create({
      shopId: testShop._id,
      shopCustomerId: testCustomer._id,
      amountMinor: 2400000,
      currency: 'INR',
      description: 'Groceries Invoice #102',
      effectiveDate: new Date(),
      status: 'FINALIZED',
      createdBy: shopOwnerUser._id,
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  describe('1. RBAC & Security Boundaries', () => {
    it('rejects unauthorized requests without tokens', async () => {
      const res = await request(app).get('/api/v1/admin/dashboard');
      expect(res.status).toBe(401);
    });

    it('rejects non-admin role users', async () => {
      const res = await request(app)
        .get('/api/v1/admin/dashboard')
        .set('Authorization', `Bearer ${shopOwnerToken}`);
      expect(res.status).toBe(403);
    });

    it('allows verified admin users to access the dashboard', async () => {
      const res = await request(app)
        .get('/api/v1/admin/dashboard')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalUsers).toBeGreaterThanOrEqual(2);
      expect(res.body.data.totalShops).toBe(1);
      expect(res.body.data.netOutstandingMinor).toBe(2400000);
    });
  });

  describe('2. Unified Cross-Store Transactions API', () => {
    it('lists transactions across all shops with search filter', async () => {
      const res = await request(app)
        .get('/api/v1/admin/transactions?search=Toda')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBe(1);
      expect(res.body.data.items[0].customerName).toBe('Toda Customer');
      expect(res.body.data.items[0].type).toBe('CREDIT');
    });

    it('filters transactions by type=CREDIT', async () => {
      const res = await request(app)
        .get('/api/v1/admin/transactions?type=CREDIT')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('3. Immutable Transaction Correction System', () => {
    it('atomically reverses and adjusts a credit transaction with mandatory reason', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/transactions/${testCredit._id}/correct`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          type: 'CREDIT',
          newAmountMinor: 1500000, // Reduced from 24000 to 15000 (paise)
          reason: 'Customer was billed for items they returned to counter',
          description: 'Corrected Groceries Invoice #102',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.original.status).toBe('REVERSED');
      expect(res.body.data.original.reversalReason).toContain('billed for items');
      expect(res.body.data.adjustment.status).toBe('FINALIZED');
      expect(res.body.data.adjustment.amountMinor).toBe(1500000);

      // Verify customer balance was recalculated atomically
      const ledgerService = new FinancialLedgerService();
      const updatedBalance = await ledgerService.calculateCustomerBalance(testCustomer._id.toString());
      expect(updatedBalance.outstandingBalanceMinor).toBe(1500000);

      // Verify audit log entry was written
      const audit = await AuditLog.findOne({
        action: 'ADMIN_TRANSACTION_CORRECTED',
        entityId: testCredit._id,
      });
      expect(audit).not.toBeNull();
      expect(audit?.reason).toContain('billed for items');
    });

    it('rejects transaction correction without mandatory reason', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/transactions/${testCredit._id}/correct`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          type: 'CREDIT',
          newAmountMinor: 1000000,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('4. Dispute Management Lifecycle', () => {
    let createdDisputeId: string;

    it('allows recording a dispute and lists disputes in admin panel', async () => {
      const dispute = await Dispute.create({
        disputeId: 'DISP-TEST-001',
        shopId: testShop._id,
        shopCustomerId: testCustomer._id,
        transactionId: testCredit._id,
        transactionType: 'CREDIT',
        raisedBy: 'CUSTOMER',
        raisedByUserId: shopOwnerUser._id,
        category: 'INCORRECT_AMOUNT',
        status: 'OPEN',
        claimedAmountMinor: 1500000,
        description: 'Customer claims they paid 500 cash at register',
      });
      createdDisputeId = dispute._id.toString();

      const res = await request(app)
        .get('/api/v1/admin/disputes')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].category).toBe('INCORRECT_AMOUNT');
    });

    it('updates dispute status and resolution notes', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/disputes/${createdDisputeId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'RESOLVED',
          adminNotes: 'Verified register roll slip',
          resolutionSummary: 'Adjusted customer ledger to ₹150.00',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('RESOLVED');
      expect(res.body.data.resolutionSummary).toContain('Adjusted customer ledger');
    });
  });

  describe('5. Broadcast Notifications Management', () => {
    it('broadcasts an announcement to retailers and customers', async () => {
      const res = await request(app)
        .post('/api/v1/admin/notifications/broadcast')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Scheduled System Maintenance',
          body: 'Hisaab will undergo brief database optimization at 2:00 AM IST.',
          targetAudience: 'ALL_USERS',
          channel: 'IN_APP',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toBe('Scheduled System Maintenance');
      expect(res.body.data.status).toBe('SENT');
    });

    it('lists published broadcast notifications', async () => {
      const res = await request(app)
        .get('/api/v1/admin/notifications')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].title).toBe('Scheduled System Maintenance');
    });
  });

  describe('6. Live System Health Diagnostics', () => {
    it('returns database connection state, latency ping and memory telemetry', async () => {
      const res = await request(app)
        .get('/api/v1/admin/system-health')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('OPERATIONAL');
      expect(res.body.data.database.status).toBe('CONNECTED');
      expect(typeof res.body.data.database.pingMs).toBe('number');
      expect(res.body.data.memory.usedMb).toBeGreaterThan(0);
      expect(res.body.data.uptimeSeconds).toBeGreaterThanOrEqual(0);
    });
  });
});
