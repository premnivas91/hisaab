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

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3003,
  corsOrigins: ['http://localhost:8081'],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_business_api_test',
  jwtSecret: 'test_jwt_secret_min_32_characters_long_for_security',
  jwtRefreshSecret: 'test_jwt_refresh_secret_min_32_chars_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

describe('Phase 05 — Shared REST Business APIs', () => {
  let ownerUser: any;
  let otherOwnerUser: any;
  let customerUser: any;

  let ownerToken: string;
  let otherOwnerToken: string;
  let customerToken: string;

  let createdShopId: string;
  let createdShopCustomerId: string;

  beforeAll(async () => {
    await mongoose.connect(testConfig.mongodbUri);
    await Promise.all([
      User.deleteMany({}),
      Shop.deleteMany({}),
      ShopCustomer.deleteMany({}),
      CreditEntry.deleteMany({}),
      Payment.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);

    await ShopCustomer.syncIndexes();
    await CreditEntry.syncIndexes();
    await Payment.syncIndexes();

    // Create users
    ownerUser = await User.create({
      mobile: '+919840011111',
      name: 'Owner Senthil',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });

    otherOwnerUser = await User.create({
      mobile: '+919840022222',
      name: 'Other Owner Ramesh',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });

    customerUser = await User.create({
      mobile: '+919840033333',
      name: 'Customer Kumar',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });

    ownerToken = signAccessToken({
      userId: ownerUser._id.toString(),
      mobile: ownerUser.mobile,
      roles: ownerUser.roles,
      tokenVersion: 0,
    });

    otherOwnerToken = signAccessToken({
      userId: otherOwnerUser._id.toString(),
      mobile: otherOwnerUser.mobile,
      roles: otherOwnerUser.roles,
      tokenVersion: 0,
    });

    customerToken = signAccessToken({
      userId: customerUser._id.toString(),
      mobile: customerUser.mobile,
      roles: customerUser.roles,
      tokenVersion: 0,
    });
  });

  afterAll(async () => {
    await Promise.all([
      User.deleteMany({}),
      Shop.deleteMany({}),
      ShopCustomer.deleteMany({}),
      CreditEntry.deleteMany({}),
      Payment.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  // 1. Shop Creation
  it('POST /api/v1/shops creates a shop and assigns ownership', async () => {
    const res = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Senthil Provisions',
        category: 'Grocery Store',
        phone: '9840011111',
        address: { city: 'Chennai', state: 'Tamil Nadu' },
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.name).toBe('Senthil Provisions');
    expect(res.body.data.ownerId).toBe(ownerUser._id.toString());
    createdShopId = res.body.data.id;
  });

  // 2. Shop Listing
  it('GET /api/v1/shops lists only shops owned by the caller', async () => {
    const res = await request(app)
      .get('/api/v1/shops')
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(createdShopId);
  });

  // 3. Unauthorized Shop Access
  it('GET /api/v1/shops/:shopId blocks access by non-owners', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${createdShopId}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  // 4. Add Customer to Shop
  it('POST /api/v1/shops/:shopId/customers adds customer and links to registered user', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${createdShopId}/customers`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        phone: '9840033333',
        name: 'Kumar Regular',
        address: 'Main Bazaar',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.customerPhone).toBe('+919840033333');
    expect(res.body.data.invitationStatus).toBe('REGISTERED');
    createdShopCustomerId = res.body.data.id;
  });

  // 5. Duplicate Customer Rejection
  it('POST /api/v1/shops/:shopId/customers rejects duplicate phone numbers for same shop', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${createdShopId}/customers`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        phone: '9840033333',
        name: 'Duplicate Kumar',
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CUSTOMER_EXISTS');
  });

  // 6. Record Credit Entry
  it('POST /api/v1/shops/:shopId/credits records credit purchase and updates balance', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${createdShopId}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: createdShopCustomerId,
        amountMinor: 20000, // Rs. 200.00
        description: 'Rice and Oil purchase',
        idempotencyKey: 'api_credit_1',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.creditEntry.amountMinor).toBe(20000);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(20000);
    expect(res.body.data.balance.outstandingBalanceRupees).toBe(200.0);
  });

  // 7. Credit Idempotency
  it('POST /api/v1/shops/:shopId/credits returns existing record without double billing on retry', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${createdShopId}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: createdShopCustomerId,
        amountMinor: 20000,
        idempotencyKey: 'api_credit_1',
      });

    expect(res.status).toBe(200);
    expect(res.body.data.isDuplicate).toBe(true);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(20000);
  });

  // 8. Record Payment
  it('POST /api/v1/shops/:shopId/payments reduces outstanding debt accurately', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${createdShopId}/payments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: createdShopCustomerId,
        amountMinor: 5000, // Rs. 50.00
        paymentMethod: 'UPI',
        idempotencyKey: 'api_pay_1',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.payment.amountMinor).toBe(5000);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(15000); // 20000 - 5000
    expect(res.body.data.balance.outstandingBalanceRupees).toBe(150.0);
  });

  // 9. Payment Overpayment Rejection
  it('POST /api/v1/shops/:shopId/payments rejects payment exceeding outstanding debt', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${createdShopId}/payments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: createdShopCustomerId,
        amountMinor: 15001, // Outstanding is 15000
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PAYMENT_FAILED');
    expect(res.body.error.message).toContain('cannot exceed outstanding balance');
  });

  // 10. Shop Dashboard API
  it('GET /api/v1/shops/:shopId/dashboard returns accurate totals and transaction feeds', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${createdShopId}/dashboard`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.totalReceivablesMinor).toBe(20000);
    expect(res.body.data.totalReceivedMinor).toBe(5000);
    expect(res.body.data.netOutstandingMinor).toBe(15000);
    expect(res.body.data.netOutstandingRupees).toBe(150.0);
    expect(res.body.data.recentTransactions.length).toBeGreaterThanOrEqual(2);
  });

  // 11. Customer Multi-Shop Portal API
  it('GET /api/v1/customer/shops allows authenticated customer to view all their store balances', async () => {
    const res = await request(app)
      .get('/api/v1/customer/shops')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.relationships).toHaveLength(1);
    expect(res.body.data.relationships[0].shopName).toBe('Senthil Provisions');
    expect(res.body.data.relationships[0].outstandingBalanceMinor).toBe(15000);
    expect(res.body.data.totalOutstandingMinor).toBe(15000);
  });

  // 12. Customer Ledger Statement View
  it('GET /api/v1/customer/shops/:shopCustomerId/statement allows customer to see their itemized ledger', async () => {
    const res = await request(app)
      .get(`/api/v1/customer/shops/${createdShopCustomerId}/statement`)
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(15000);
    expect(res.body.data.credits).toHaveLength(1);
    expect(res.body.data.payments).toHaveLength(1);
  });

  // 13. Customer Access Denial to Other Customer Statement
  it('Prevents unauthorized customers from reading another customer statement', async () => {
    const unassociatedCustomer = await User.create({
      mobile: '+919840099999',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    const unassociatedToken = signAccessToken({
      userId: unassociatedCustomer._id.toString(),
      mobile: unassociatedCustomer.mobile,
      roles: ['CUSTOMER'],
      tokenVersion: 0,
    });

    const res = await request(app)
      .get(`/api/v1/customer/shops/${createdShopCustomerId}/statement`)
      .set('Authorization', `Bearer ${unassociatedToken}`);

    expect(res.status).toBe(404);
  });
});
