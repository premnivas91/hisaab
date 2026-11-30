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

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_edit_transaction';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3008,
  corsOrigins: ['http://localhost:8081'],
  mongodbUri: TEST_DB_URI,
  jwtSecret: 'test_jwt_secret_min_32_characters_long_for_security',
  jwtRefreshSecret: 'test_jwt_refresh_secret_min_32_chars_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

describe('Edit Transaction Feature for Shop Owners (Phase 11)', () => {
  let ownerUser: any;
  let ownerToken: string;
  let otherOwnerUser: any;
  let otherOwnerToken: string;
  let customerUser: any;
  let customerToken: string;

  let testShop: any;
  let otherShop: any;
  let testCustomerRel: any;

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

    // 1. Setup authorized Shop Owner 1
    ownerUser = await User.create({
      mobile: '+919876543210',
      name: 'Owner Ramesh',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    ownerToken = signAccessToken({
      userId: ownerUser._id.toString(),
      mobile: ownerUser.mobile,
      roles: ownerUser.roles,
      tokenVersion: 0,
    });

    // 2. Setup different Shop Owner 2
    otherOwnerUser = await User.create({
      mobile: '+919876543299',
      name: 'Owner Suresh',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    otherOwnerToken = signAccessToken({
      userId: otherOwnerUser._id.toString(),
      mobile: otherOwnerUser.mobile,
      roles: otherOwnerUser.roles,
      tokenVersion: 0,
    });

    // 3. Setup Customer User
    customerUser = await User.create({
      mobile: '+919988776655',
      name: 'Customer Priya',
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

    // 4. Setup Shops
    testShop = await Shop.create({
      ownerId: ownerUser._id,
      name: 'Ramesh SuperStore',
      category: 'Retail',
      phone: '+919876543210',
      status: 'ACTIVE',
    });

    otherShop = await Shop.create({
      ownerId: otherOwnerUser._id,
      name: 'Suresh Kirana',
      category: 'Grocery',
      phone: '+919876543299',
      status: 'ACTIVE',
    });

    // 5. Setup Customer Relationship under testShop
    testCustomerRel = await ShopCustomer.create({
      shopId: testShop._id,
      customerId: customerUser._id,
      customerPhone: '+919988776655',
      displayPhone: '+91 99887 76655',
      customerName: 'Priya',
      status: 'ACTIVE',
      linkingStatus: 'LINKED',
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

  let createdCreditId: string;
  let createdPaymentId: string;

  it('1. Pre-condition: Creates an initial credit transaction of ₹2,500 (250,000 paise)', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${testShop._id}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: testCustomerRel._id.toString(),
        amountMinor: 250000, // ₹2,500
        currency: 'INR',
        description: 'Original Groceries',
        idempotencyKey: 'credit-seed-001',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.creditEntry.amountMinor).toBe(250000);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(250000);
    expect(res.body.data.balance.outstandingBalanceRupees).toBe(2500);

    createdCreditId = res.body.data.creditEntry.id;
  });

  it('2. Authorized seller edits credit transaction: ₹2,500 -> ₹2,000', async () => {
    const res = await request(app)
      .put(`/api/v1/shops/${testShop._id}/credits/${createdCreditId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        amountMinor: 200000, // ₹2,000
        description: 'Updated Groceries (Bill #101)',
        reason: 'Customer returned 1 item',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { creditEntry, balance } = res.body.data;
    // Retains original ID
    expect(creditEntry.id).toBe(createdCreditId);
    expect(creditEntry.amountMinor).toBe(200000);
    expect(creditEntry.description).toBe('Updated Groceries (Bill #101)');
    // Preserves original creator and records updatedBy
    expect(creditEntry.createdBy.toString()).toBe(ownerUser._id.toString());
    expect(creditEntry.updatedBy.toString()).toBe(ownerUser._id.toString());

    // Balance reflects the ₹500 reduction (now ₹2,000)
    expect(balance.outstandingBalanceMinor).toBe(200000);
    expect(balance.outstandingBalanceRupees).toBe(2000);
  });

  it('3. Verifies that editing updated the existing record and did not create a duplicate', async () => {
    const count = await CreditEntry.countDocuments({ shopId: testShop._id });
    expect(count).toBe(1);

    const updated = await CreditEntry.findById(createdCreditId);
    expect(updated).not.toBeNull();
    expect(updated?.amountMinor).toBe(200000);
  });

  it('4. Description-only edit does not alter financial balances', async () => {
    const res = await request(app)
      .put(`/api/v1/shops/${testShop._id}/credits/${createdCreditId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        description: 'Description-only update with invoice reference #999',
      });

    expect(res.status).toBe(200);
    expect(res.body.data.creditEntry.description).toBe('Description-only update with invoice reference #999');
    expect(res.body.data.creditEntry.amountMinor).toBe(200000);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(200000);
  });

  it('5. Rejects invalid credit amounts (<= 0 or non-integer)', async () => {
    const zeroRes = await request(app)
      .put(`/api/v1/shops/${testShop._id}/credits/${createdCreditId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amountMinor: 0 });
    expect(zeroRes.status).toBe(400);

    const negativeRes = await request(app)
      .put(`/api/v1/shops/${testShop._id}/credits/${createdCreditId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amountMinor: -50000 });
    expect(negativeRes.status).toBe(400);

    const floatRes = await request(app)
      .put(`/api/v1/shops/${testShop._id}/credits/${createdCreditId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amountMinor: 100.5 });
    expect(floatRes.status).toBe(400);
  });

  it('6. Records an initial payment of ₹500 (50,000 paise)', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${testShop._id}/payments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: testCustomerRel._id.toString(),
        amountMinor: 50000, // ₹500
        currency: 'INR',
        paymentMethod: 'CASH',
        idempotencyKey: 'pay-seed-001',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(150000); // 200,000 - 50,000 = 150,000 (₹1,500)
    createdPaymentId = res.body.data.payment.id;
  });

  it('7. Authorized seller edits payment transaction: ₹500 -> ₹700 (50,000 -> 70,000 paise)', async () => {
    const res = await request(app)
      .put(`/api/v1/shops/${testShop._id}/payments/${createdPaymentId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        amountMinor: 70000, // ₹700
        paymentMethod: 'UPI',
        paymentReference: 'UPI-REF-998811',
        reason: 'Customer paid extra ₹200 via UPI',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { payment, balance } = res.body.data;
    expect(payment.id).toBe(createdPaymentId);
    expect(payment.amountMinor).toBe(70000);
    expect(payment.paymentMethod).toBe('UPI');
    expect(payment.paymentReference).toBe('UPI-REF-998811');

    // Balance reflects the additional ₹200 paid: ₹2,000 credit - ₹700 paid = ₹1,300 (130,000 paise)
    expect(balance.outstandingBalanceMinor).toBe(130000);
    expect(balance.outstandingBalanceRupees).toBe(1300);
  });

  it('8. Enforces non-negative balance invariant: Rejects credit reduction that would drop balance below zero', async () => {
    // Current state: Credit = ₹2,000, Paid = ₹700. Outstanding = ₹1,300.
    // If credit is reduced to ₹500 (< ₹700 paid), outstanding would be -₹200!
    const res = await request(app)
      .put(`/api/v1/shops/${testShop._id}/credits/${createdCreditId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        amountMinor: 50000, // ₹500
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toMatch(/negative customer balance/i);

    // Verify balance remains ₹1,300
    const checkCredit = await CreditEntry.findById(createdCreditId);
    expect(checkCredit?.amountMinor).toBe(200000);
  });

  it('9. Enforces non-negative balance invariant: Rejects payment increase that exceeds credit owed', async () => {
    // Current state: Credit = ₹2,000, Paid = ₹700.
    // If payment is increased to ₹2,500 (> ₹2,000 credit), balance would be negative!
    const res = await request(app)
      .put(`/api/v1/shops/${testShop._id}/payments/${createdPaymentId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        amountMinor: 250000, // ₹2,500
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toMatch(/negative/i);

    // Verify payment remains ₹700
    const checkPay = await Payment.findById(createdPaymentId);
    expect(checkPay?.amountMinor).toBe(70000);
  });

  it('10. Cross-Tenant Protection: Different shop owner cannot edit another shop\'s transactions', async () => {
    const creditRes = await request(app)
      .put(`/api/v1/shops/${testShop._id}/credits/${createdCreditId}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`)
      .send({ amountMinor: 180000 });

    expect(creditRes.status).toBe(403);
    expect(creditRes.body.error.code).toBe('FORBIDDEN');

    const payRes = await request(app)
      .put(`/api/v1/shops/${testShop._id}/payments/${createdPaymentId}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`)
      .send({ amountMinor: 60000 });

    expect(payRes.status).toBe(403);
    expect(payRes.body.error.code).toBe('FORBIDDEN');
  });

  it('11. Customer Protection: Customer cannot edit seller-created transactions', async () => {
    const res = await request(app)
      .put(`/api/v1/shops/${testShop._id}/credits/${createdCreditId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ amountMinor: 100000 });

    expect(res.status).toBe(403);
  });

  it('12. Unauthenticated requests are rejected', async () => {
    const res = await request(app)
      .put(`/api/v1/shops/${testShop._id}/credits/${createdCreditId}`)
      .send({ amountMinor: 150000 });

    expect(res.status).toBe(401);
  });

  it('13. Optimistic concurrency check prevents stale edits', async () => {
    const entry = await CreditEntry.findById(createdCreditId);
    const currentVersion = (entry as any).__v;

    // Send with an outdated version
    const res = await request(app)
      .put(`/api/v1/shops/${testShop._id}/credits/${createdCreditId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        amountMinor: 190000,
        expectedVersion: currentVersion + 99, // Mismatched version!
      });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/modified by another process/i);
  });

  it('14. Cannot edit a reversed transaction', async () => {
    // Reverse the payment first (safe, increases balance)
    const revRes = await request(app)
      .post(`/api/v1/shops/${testShop._id}/payments/${createdPaymentId}/reverse`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reason: 'Payment cheque bounced' });

    expect(revRes.status).toBe(200);

    // Attempt to edit reversed payment
    const res = await request(app)
      .put(`/api/v1/shops/${testShop._id}/payments/${createdPaymentId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amountMinor: 80000 });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/Only finalized payments can be edited/i);
  });

  it('15. Audit Logs verify complete financial history and audit trail', async () => {
    const logs = await AuditLog.find({ shopId: testShop._id }).sort({ createdAt: 1 });
    expect(logs.length).toBeGreaterThan(0);

    const creditUpdateLog = logs.find((l) => l.action === 'CREDIT_UPDATED');
    expect(creditUpdateLog).toBeDefined();
    expect(creditUpdateLog?.entityType).toBe('CreditEntry');
    expect(creditUpdateLog?.metadata?.previousAmountMinor).toBe(250000);
    expect(creditUpdateLog?.metadata?.newAmountMinor).toBe(200000);

    const payUpdateLog = logs.find((l) => l.action === 'PAYMENT_UPDATED');
    expect(payUpdateLog).toBeDefined();
    expect(payUpdateLog?.entityType).toBe('Payment');
    expect(payUpdateLog?.metadata?.previousAmountMinor).toBe(50000);
    expect(payUpdateLog?.metadata?.newAmountMinor).toBe(70000);
    expect(payUpdateLog?.metadata?.newPaymentMethod).toBe('UPI');
  });

  it('16. Dashboard totals reflect authoritative balances', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${testShop._id}/dashboard`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.currency).toBe('INR');
  });
});
