import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { ShopCustomer } from '../src/models/ShopCustomer';
import { CreditEntry } from '../src/models/CreditEntry';
import { Payment } from '../src/models/Payment';
import { AuditLog } from '../src/models/AuditLog';
import { signAccessToken } from '../src/utils/security';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_shop_management';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3009,
  corsOrigins: ['http://localhost:8081'],
  mongodbUri: TEST_DB_URI,
  jwtSecret: 'test_jwt_secret_min_32_characters_long_for_security',
  jwtRefreshSecret: 'test_jwt_refresh_secret_min_32_chars_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

describe('Hisaab — Store Edit, Delete, Primary Selection & Data Protection', () => {
  let ownerUserA: any;
  let ownerTokenA: string;

  let ownerUserB: any;
  let ownerTokenB: string;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_DB_URI);

    await Promise.all([
      User.deleteMany({}),
      Shop.deleteMany({}),
      ShopCustomer.deleteMany({}),
      CreditEntry.deleteMany({}),
      Payment.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);

    await Shop.syncIndexes();
    await ShopCustomer.syncIndexes();
    await CreditEntry.syncIndexes();
    await Payment.syncIndexes();

    // Owner A
    ownerUserA = await User.create({
      mobile: '+919876500001',
      name: 'Owner Alice',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    ownerTokenA = signAccessToken({
      userId: ownerUserA._id.toString(),
      mobile: ownerUserA.mobile,
      roles: ownerUserA.roles,
      tokenVersion: 0,
    });

    // Owner B
    ownerUserB = await User.create({
      mobile: '+919876500002',
      name: 'Owner Bob',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    ownerTokenB = signAccessToken({
      userId: ownerUserB._id.toString(),
      mobile: ownerUserB.mobile,
      roles: ownerUserB.roles,
      tokenVersion: 0,
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  describe('1. Store Creation & Primary Designation Defaults', () => {
    let firstShopId: string;
    let secondShopId: string;

    it('should automatically mark the first created shop as primary and set User.primaryShopId', async () => {
      const res = await request(app)
        .post('/api/v1/shops')
        .set('Authorization', `Bearer ${ownerTokenA}`)
        .send({
          name: 'Alice Provisions',
          category: 'Grocery',
          phone: '9876500001',
          address: { city: 'Chennai', state: 'Tamil Nadu' },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Alice Provisions');
      expect(res.body.data.isPrimary).toBe(true);
      firstShopId = res.body.data.id;

      // Check User record
      const updatedUser = await User.findById(ownerUserA._id);
      expect(updatedUser?.primaryShopId?.toString()).toBe(firstShopId);
    });

    it('should NOT mark the second created shop as primary by default', async () => {
      const res = await request(app)
        .post('/api/v1/shops')
        .set('Authorization', `Bearer ${ownerTokenA}`)
        .send({
          name: 'Alice Textiles',
          category: 'Clothing',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Alice Textiles');
      expect(res.body.data.isPrimary).toBe(false);
      secondShopId = res.body.data.id;

      // Primary shop remains the first shop
      const updatedUser = await User.findById(ownerUserA._id);
      expect(updatedUser?.primaryShopId?.toString()).toBe(firstShopId);
    });
  });

  describe('2. Store Editing & Validation', () => {
    let shopToEditId: string;

    beforeAll(async () => {
      const shop = await Shop.findOne({ ownerId: ownerUserA._id, isPrimary: true });
      shopToEditId = shop!._id.toString();
    });

    it('should allow the store owner to update store name, category, phone, and address', async () => {
      const res = await request(app)
        .put(`/api/v1/shops/${shopToEditId}`)
        .set('Authorization', `Bearer ${ownerTokenA}`)
        .send({
          name: 'Alice Super Provisions',
          category: 'Supermarket',
          phone: '9840012345',
          address: {
            line1: '123 Market Street',
            city: 'Chennai',
            state: 'TN',
            pincode: '600001',
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(shopToEditId); // ID unchanged
      expect(res.body.data.name).toBe('Alice Super Provisions');
      expect(res.body.data.category).toBe('Supermarket');
      expect(res.body.data.phone).toBe('9840012345');
      expect(res.body.data.address.line1).toBe('123 Market Street');
      expect(res.body.data.address.city).toBe('Chennai');

      // Audit log created
      const audit = await AuditLog.findOne({
        shopId: new mongoose.Types.ObjectId(shopToEditId),
        action: 'SHOP_UPDATED',
      });
      expect(audit).toBeDefined();
    });

    it('should reject editing if the name is shorter than 2 characters or blank', async () => {
      const res = await request(app)
        .put(`/api/v1/shops/${shopToEditId}`)
        .set('Authorization', `Bearer ${ownerTokenA}`)
        .send({ name: ' ' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_INPUT');
    });

    it('should reject editing a shop owned by another user (403 Forbidden)', async () => {
      const res = await request(app)
        .put(`/api/v1/shops/${shopToEditId}`)
        .set('Authorization', `Bearer ${ownerTokenB}`)
        .send({ name: 'Hijacked Store Name' });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should reject invalid shop IDs (400 Bad Request)', async () => {
      const res = await request(app)
        .put('/api/v1/shops/not-a-valid-id')
        .set('Authorization', `Bearer ${ownerTokenA}`)
        .send({ name: 'Valid Name' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_ID');
    });
  });

  describe('3. Primary Store Switching & Atomic Integrity', () => {
    let shopA1Id: string;
    let shopA2Id: string;

    beforeAll(async () => {
      const shops = await Shop.find({ ownerId: ownerUserA._id }).sort({ createdAt: 1 });
      shopA1Id = shops[0]._id.toString();
      shopA2Id = shops[1]._id.toString();
    });

    it('should designate shopA2 as primary and atomically demote shopA1', async () => {
      const res = await request(app)
        .post(`/api/v1/shops/${shopA2Id}/primary`)
        .set('Authorization', `Bearer ${ownerTokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(shopA2Id);
      expect(res.body.data.isPrimary).toBe(true);

      // Verify DB state
      const dbShopA1 = await Shop.findById(shopA1Id);
      const dbShopA2 = await Shop.findById(shopA2Id);
      const dbUserA = await User.findById(ownerUserA._id);

      expect(dbShopA2?.isPrimary).toBe(true);
      expect(dbShopA1?.isPrimary).toBe(false);
      expect(dbUserA?.primaryShopId?.toString()).toBe(shopA2Id);

      // Exactly 1 primary shop exists
      const primaryCount = await Shop.countDocuments({
        ownerId: ownerUserA._id,
        isPrimary: true,
      });
      expect(primaryCount).toBe(1);
    });

    it('should forbid user B from setting user A shop as primary', async () => {
      const res = await request(app)
        .post(`/api/v1/shops/${shopA1Id}/primary`)
        .set('Authorization', `Bearer ${ownerTokenB}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('4. Store Deletion vs Safe Archival', () => {
    let emptyShopId: string;
    let populatedShopId: string;
    let customerId: string;

    beforeAll(async () => {
      // Create empty shop for User B
      const emptyShop = await Shop.create({
        ownerId: ownerUserB._id,
        name: 'Empty Shop To Delete',
        status: 'ACTIVE',
        isPrimary: false,
      });
      emptyShopId = emptyShop._id.toString();

      // Create a shop for User B that will hold financial transactions
      const populatedShop = await Shop.create({
        ownerId: ownerUserB._id,
        name: 'Bob Hardware (With Ledger)',
        status: 'ACTIVE',
        isPrimary: true,
      });
      populatedShopId = populatedShop._id.toString();
      await User.findByIdAndUpdate(ownerUserB._id, { $set: { primaryShopId: populatedShop._id } });

      // Add a customer and credit entry to populatedShop
      const shopCust = await ShopCustomer.create({
        shopId: populatedShop._id,
        customerPhone: '+919000000001',
        customerName: 'Karthik',
        invitationStatus: 'NONE',
        linkingStatus: 'PROVISIONAL',
        status: 'ACTIVE',
      });
      customerId = shopCust._id.toString();

      await CreditEntry.create({
        shopId: populatedShop._id,
        shopCustomerId: shopCust._id,
        amountMinor: 50000,
        currency: 'INR',
        effectiveDate: new Date(),
        status: 'FINALIZED',
        createdBy: ownerUserB._id,
        idempotencyKey: 'idemp-test-archive-1',
      });
    });

    it('should permanently delete an empty store with 0 ledger records', async () => {
      const res = await request(app)
        .delete(`/api/v1/shops/${emptyShopId}`)
        .set('Authorization', `Bearer ${ownerTokenB}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.deleted).toBe(true);
      expect(res.body.data.archived).toBe(false);

      // Verify it is gone from DB
      const found = await Shop.findById(emptyShopId);
      expect(found).toBeNull();
    });

    it('should SAFELY ARCHIVE (not delete) a store with existing financial records', async () => {
      const res = await request(app)
        .delete(`/api/v1/shops/${populatedShopId}`)
        .set('Authorization', `Bearer ${ownerTokenB}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.archived).toBe(true);
      expect(res.body.data.deleted).toBe(false);

      // Shop still exists in DB, but with ARCHIVED status and isPrimary = false
      const archivedShop = await Shop.findById(populatedShopId);
      expect(archivedShop).not.toBeNull();
      expect(archivedShop?.status).toBe('ARCHIVED');
      expect(archivedShop?.isPrimary).toBe(false);

      // Financial ledger records and customer remain completely preserved
      const creditEntries = await CreditEntry.find({ shopId: populatedShopId });
      expect(creditEntries.length).toBe(1);
      expect(creditEntries[0].amountMinor).toBe(50000);

      const customerRecord = await ShopCustomer.findById(customerId);
      expect(customerRecord?.customerName).toBe('Karthik');
      expect(customerRecord?.status).toBe('ACTIVE');

      // Audit log was recorded
      const audit = await AuditLog.findOne({
        shopId: new mongoose.Types.ObjectId(populatedShopId),
        action: 'SHOP_ARCHIVED',
      });
      expect(audit).toBeDefined();
    });

    it('should prevent new transactions or customer creation on an archived store', async () => {
      // Attempt to add a credit entry
      const resCredit = await request(app)
        .post(`/api/v1/shops/${populatedShopId}/credits`)
        .set('Authorization', `Bearer ${ownerTokenB}`)
        .send({
          shopCustomerId: customerId,
          amountMinor: 10000,
          idempotencyKey: 'idemp-fail-archived-1',
        });

      expect(resCredit.status).toBe(400);
      expect(resCredit.body.success).toBe(false);
      expect(resCredit.body.error.code).toBe('SHOP_ARCHIVED');

      // Attempt to add a new customer
      const resCust = await request(app)
        .post(`/api/v1/shops/${populatedShopId}/customers`)
        .set('Authorization', `Bearer ${ownerTokenB}`)
        .send({
          name: 'New Person',
          phone: '9111122222',
        });

      expect(resCust.status).toBe(400);
      expect(resCust.body.success).toBe(false);
      expect(resCust.body.error.code).toBe('SHOP_ARCHIVED');
    });

    it('should reject editing an archived shop', async () => {
      const res = await request(app)
        .put(`/api/v1/shops/${populatedShopId}`)
        .set('Authorization', `Bearer ${ownerTokenB}`)
        .send({ name: 'Attempted Rename' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('SHOP_ARCHIVED');
    });

    it('should reject designating an archived shop as primary', async () => {
      const res = await request(app)
        .post(`/api/v1/shops/${populatedShopId}/primary`)
        .set('Authorization', `Bearer ${ownerTokenB}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_STATE');
    });

    it('should promote the next active shop to primary when the primary shop is deleted/archived', async () => {
      // User A currently has shopA2 as primary and shopA1 as non-primary
      const shopA2 = await Shop.findOne({ ownerId: ownerUserA._id, isPrimary: true });
      const shopA1 = await Shop.findOne({ ownerId: ownerUserA._id, isPrimary: false, status: 'ACTIVE' });
      expect(shopA2).toBeDefined();
      expect(shopA1).toBeDefined();

      const res = await request(app)
        .delete(`/api/v1/shops/${shopA2!._id}`)
        .set('Authorization', `Bearer ${ownerTokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.primaryShopId).toBe(shopA1!._id.toString());

      // Verify that shopA1 was promoted to primary
      const updatedShopA1 = await Shop.findById(shopA1!._id);
      expect(updatedShopA1?.isPrimary).toBe(true);

      const updatedUserA = await User.findById(ownerUserA._id);
      expect(updatedUserA?.primaryShopId?.toString()).toBe(shopA1!._id.toString());
    });
  });

  describe('5. Multi-Store Data Isolation & Listing', () => {
    it('GET /api/v1/shops should return only active shops sorted with primary first', async () => {
      const res = await request(app)
        .get('/api/v1/shops')
        .set('Authorization', `Bearer ${ownerTokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      // First shop returned should be the primary shop
      expect(res.body.data[0].isPrimary).toBe(true);
    });

    it('GET /api/v1/shops?includeArchived=true should include archived shops', async () => {
      const res = await request(app)
        .get('/api/v1/shops?includeArchived=true')
        .set('Authorization', `Bearer ${ownerTokenB}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const archived = res.body.data.find((s: any) => s.status === 'ARCHIVED');
      expect(archived).toBeDefined();
    });
  });
});
