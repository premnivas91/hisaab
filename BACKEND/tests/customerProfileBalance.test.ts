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
import { CustomerIdentityService } from '../src/services/customerIdentity.service';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_customer_profile_balance';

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

describe('Customer Profile Balance and Financial Synchronization Tests', () => {
  let ownerUser: any;
  let ownerToken: string;
  let otherOwnerUser: any;
  let otherOwnerToken: string;

  let testShop: any;
  let otherShop: any;

  let customerA: any;
  let customerB: any;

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

    // Setup Owner 1
    ownerUser = await User.create({
      mobile: '+919876543210',
      name: 'Owner Ramesh',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
      isVerified: true,
    });
    ownerToken = signAccessToken({
      userId: ownerUser._id.toString(),
      mobile: ownerUser.mobile,
      roles: ownerUser.roles,
      tokenVersion: 0,
    });

    // Setup Owner 2
    otherOwnerUser = await User.create({
      mobile: '+919876543211',
      name: 'Owner Suresh',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
      isVerified: true,
    });
    otherOwnerToken = signAccessToken({
      userId: otherOwnerUser._id.toString(),
      mobile: otherOwnerUser.mobile,
      roles: otherOwnerUser.roles,
      tokenVersion: 0,
    });

    // Setup Shops
    testShop = await Shop.create({
      ownerId: ownerUser._id,
      name: 'Ramesh General Store',
      currency: 'INR',
      status: 'ACTIVE',
    });

    otherShop = await Shop.create({
      ownerId: otherOwnerUser._id,
      name: 'Suresh Hardware',
      currency: 'INR',
      status: 'ACTIVE',
    });

    // Setup Customers for Shop 1
    customerA = await ShopCustomer.create({
      shopId: testShop._id,
      customerPhone: '+919840012345',
      displayPhone: '+91 98400 12345',
      customerName: 'Customer Anbu',
      status: 'ACTIVE',
      invitationStatus: 'NONE',
      linkingStatus: 'PROVISIONAL',
    });

    customerB = await ShopCustomer.create({
      shopId: testShop._id,
      customerPhone: '+919840054321',
      displayPhone: '+91 98400 54321',
      customerName: 'Customer Bala',
      status: 'ACTIVE',
      invitationStatus: 'NONE',
      linkingStatus: 'PROVISIONAL',
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  // Scenario 1: Customer has no transactions: all totals correctly show zero
  test('Scenario 1: Customer has no transactions -> all profile totals show 0.00', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerA._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.outstandingBalanceMinor).toBe(0);
    expect(res.body.data.outstandingBalanceRupees).toBe(0);
    expect(res.body.data.totalCreditMinor).toBe(0);
    expect(res.body.data.totalCreditRupees).toBe(0);
    expect(res.body.data.totalPaidMinor).toBe(0);
    expect(res.body.data.totalPaidRupees).toBe(0);
    expect(res.body.data.balance).toBeDefined();
    expect(res.body.data.balance.totalCreditMinor).toBe(0);
    expect(res.body.data.balance.totalPaidMinor).toBe(0);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(0);
  });

  // Scenario 2: Customer has credit transactions only
  test('Scenario 2: Customer has credit transactions only -> credit and outstanding update, paid stays 0', async () => {
    const creditRes = await request(app)
      .post(`/api/v1/shops/${testShop._id}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: customerA._id.toString(),
        amountMinor: 500000, // ₹5,000.00
        currency: 'INR',
        description: 'Initial supplies',
        idempotencyKey: 'test-credit-scen-2',
      });
    expect(creditRes.status).toBe(201);

    const profileRes = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerA._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.totalCreditMinor).toBe(500000);
    expect(profileRes.body.data.totalCreditRupees).toBe(5000);
    expect(profileRes.body.data.totalPaidMinor).toBe(0);
    expect(profileRes.body.data.totalPaidRupees).toBe(0);
    expect(profileRes.body.data.outstandingBalanceMinor).toBe(500000);
    expect(profileRes.body.data.outstandingBalanceRupees).toBe(5000);
  });

  // Scenario 3: Customer has payment transactions only (cannot exceed credit -> rejected)
  test('Scenario 3: Payment exceeding outstanding balance is rejected, preserving non-negative invariant', async () => {
    const payRes = await request(app)
      .post(`/api/v1/shops/${testShop._id}/payments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: customerA._id.toString(),
        amountMinor: 600000, // ₹6,000 > ₹5,000 outstanding
        currency: 'INR',
        paymentMethod: 'CASH',
        idempotencyKey: 'test-pay-exceed',
      });

    expect(payRes.status).toBe(400);
    expect(payRes.body.error.message).toMatch(/cannot exceed outstanding balance/i);
  });

  // Scenario 4 & 5: Credits of ₹25,000 and ₹3,000 and a payment of ₹4,000
  // Setup Customer B with ₹25,000 + ₹3,000 credit and ₹4,000 payment
  test('Scenario 4 & 5: Customer with credits of ₹25,000 & ₹3,000 and payment of ₹4,000 displays Total Credit: ₹28,000, Paid: ₹4,000, Outstanding: ₹24,000', async () => {
    // 1. Credit 1: ₹25,000 (2,500,000 paise)
    const c1 = await request(app)
      .post(`/api/v1/shops/${testShop._id}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: customerB._id.toString(),
        amountMinor: 2500000,
        currency: 'INR',
        description: 'First big order',
        idempotencyKey: 'test-custb-credit-25k',
      });
    expect(c1.status).toBe(201);

    // 2. Credit 2: ₹3,000 (300,000 paise)
    const c2 = await request(app)
      .post(`/api/v1/shops/${testShop._id}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: customerB._id.toString(),
        amountMinor: 300000,
        currency: 'INR',
        description: 'Second order',
        idempotencyKey: 'test-custb-credit-3k',
      });
    expect(c2.status).toBe(201);

    // 3. Payment: ₹4,000 (400,000 paise)
    const p1 = await request(app)
      .post(`/api/v1/shops/${testShop._id}/payments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: customerB._id.toString(),
        amountMinor: 400000,
        currency: 'INR',
        paymentMethod: 'CASH',
        idempotencyKey: 'test-custb-pay-4k',
      });
    expect(p1.status).toBe(201);

    // Verify Customer Profile API
    const profileRes = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerB._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.totalCreditMinor).toBe(2800000);
    expect(profileRes.body.data.totalCreditRupees).toBe(28000);
    expect(profileRes.body.data.totalPaidMinor).toBe(400000);
    expect(profileRes.body.data.totalPaidRupees).toBe(4000);
    expect(profileRes.body.data.outstandingBalanceMinor).toBe(2400000);
    expect(profileRes.body.data.outstandingBalanceRupees).toBe(24000);

    expect(profileRes.body.data.balance).toEqual(
      expect.objectContaining({
        totalCreditMinor: 2800000,
        totalCreditRupees: 28000,
        totalPaidMinor: 400000,
        totalPaidRupees: 4000,
        outstandingBalanceMinor: 2400000,
        outstandingBalanceRupees: 24000,
      })
    );
  });

  // Scenario 6: Dashboard and customer profile return consistent figures
  test('Scenario 6: Dashboard returns consistent aggregated figures with customer profile', async () => {
    const dashRes = await request(app)
      .get(`/api/v1/shops/${testShop._id}/dashboard`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(dashRes.status).toBe(200);
    // Total Credits in shop: Customer A (5,000) + Customer B (28,000) = 33,000 (3,300,000 paise)
    expect(dashRes.body.data.totalReceivablesMinor).toBe(3300000);
    // Total Payments in shop: Customer B (4,000) = 4,000 (400,000 paise)
    expect(dashRes.body.data.totalReceivedMinor).toBe(400000);
    // Net Outstanding: 33,000 - 4,000 = 29,000 (2,900,000 paise)
    expect(dashRes.body.data.netOutstandingMinor).toBe(2900000);
    expect(dashRes.body.data.netOutstandingRupees).toBe(29000);
  });

  // Scenario 7: A payment made for Customer A does not affect Customer B's balance
  test("Scenario 7: A payment made for Customer A does not alter Customer B's balance", async () => {
    // Record payment of ₹1,000 for Customer A
    const payA = await request(app)
      .post(`/api/v1/shops/${testShop._id}/payments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: customerA._id.toString(),
        amountMinor: 100000, // ₹1,000
        currency: 'INR',
        paymentMethod: 'UPI',
        idempotencyKey: 'test-pay-cust-a-1k',
      });
    expect(payA.status).toBe(201);

    // Customer A balance: 5,000 - 1,000 = 4,000
    const profileA = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerA._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(profileA.body.data.totalCreditRupees).toBe(5000);
    expect(profileA.body.data.totalPaidRupees).toBe(1000);
    expect(profileA.body.data.outstandingBalanceRupees).toBe(4000);

    // Customer B balance: strictly remains 28,000 credit, 4,000 paid, 24,000 outstanding
    const profileB = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerB._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(profileB.body.data.totalCreditRupees).toBe(28000);
    expect(profileB.body.data.totalPaidRupees).toBe(4000);
    expect(profileB.body.data.outstandingBalanceRupees).toBe(24000);
  });

  // Scenario 8: Transactions belonging to another shop are excluded
  test('Scenario 8: Transactions belonging to another shop are excluded from customer profile & dashboard', async () => {
    // Other shop creates customer with same phone number
    const otherShopCustomer = await ShopCustomer.create({
      shopId: otherShop._id,
      customerPhone: customerB.customerPhone,
      displayPhone: customerB.displayPhone,
      customerName: 'Customer Bala at Other Shop',
      status: 'ACTIVE',
      invitationStatus: 'NONE',
      linkingStatus: 'PROVISIONAL',
    });

    // Record credit of ₹50,000 in other shop
    const otherCredit = await request(app)
      .post(`/api/v1/shops/${otherShop._id}/credits`)
      .set('Authorization', `Bearer ${otherOwnerToken}`)
      .send({
        shopCustomerId: otherShopCustomer._id.toString(),
        amountMinor: 5000000,
        currency: 'INR',
        description: 'Other shop materials',
        idempotencyKey: 'test-other-shop-credit',
      });
    expect(otherCredit.status).toBe(201);

    // Customer B at testShop still only shows ₹28,000 / ₹4,000 / ₹24,000
    const profileB = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerB._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(profileB.body.data.totalCreditRupees).toBe(28000);
    expect(profileB.body.data.totalPaidRupees).toBe(4000);
    expect(profileB.body.data.outstandingBalanceRupees).toBe(24000);

    // Cross-tenant access is rejected with 403
    const forbiddenRes = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerB._id}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`);
    expect(forbiddenRes.status).toBe(403);
  });

  // Scenario 9: Reversed transactions follow the existing ledger rules
  test('Scenario 9: Reversing a credit reduces Total Credit and Outstanding', async () => {
    // Add a temporary credit of ₹1,000 for Customer A
    const tempCreditRes = await request(app)
      .post(`/api/v1/shops/${testShop._id}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: customerA._id.toString(),
        amountMinor: 100000,
        currency: 'INR',
        description: 'Temporary item',
        idempotencyKey: 'test-temp-credit',
      });
    expect(tempCreditRes.status).toBe(201);
    const tempCreditId = tempCreditRes.body.data.creditEntry.id;

    // Balance before reversal: Credit = 6,000, Paid = 1,000, Outstanding = 5,000
    let profA = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerA._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(profA.body.data.totalCreditRupees).toBe(6000);
    expect(profA.body.data.outstandingBalanceRupees).toBe(5000);

    // Reverse the credit
    const revRes = await request(app)
      .post(`/api/v1/shops/${testShop._id}/credits/${tempCreditId}/reverse`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reason: 'Customer returned item' });
    expect(revRes.status).toBe(200);

    // Balance after reversal: Total Credit reverts to 5,000, Outstanding reverts to 4,000
    profA = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerA._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(profA.body.data.totalCreditRupees).toBe(5000);
    expect(profA.body.data.totalPaidRupees).toBe(1000);
    expect(profA.body.data.outstandingBalanceRupees).toBe(4000);
  });

  // Scenario 10: Account linking does not duplicate historical credits or payments
  test('Scenario 10: Customer account linking preserves financial totals without duplication', async () => {
    const linkingService = new CustomerIdentityService();

    // Create a new registered user for Customer B (+919840054321)
    const registeredB = await User.create({
      mobile: '+919840054321',
      name: 'Bala Registered',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
      isVerified: true,
    });

    const linkResult = await linkingService.linkProvisionalCustomersToUser(
      registeredB._id.toString(),
      registeredB.mobile
    );
    expect(linkResult.linkedCount).toBeGreaterThanOrEqual(1);

    // Verify Customer B's profile still has exact unchanged totals: 28,000 credit, 4,000 paid, 24,000 outstanding
    const profileB = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerB._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(profileB.body.data.invitationStatus).toBe('REGISTERED');
    expect(profileB.body.data.linkingStatus).toBe('LINKED');
    expect(profileB.body.data.totalCreditRupees).toBe(28000);
    expect(profileB.body.data.totalPaidRupees).toBe(4000);
    expect(profileB.body.data.outstandingBalanceRupees).toBe(24000);
  });

  // Scenario 11: A successfully recorded payment updates the profile and dashboard
  test('Scenario 11: Recording an additional payment updates profile Paid, Outstanding, and Dashboard', async () => {
    // Record ₹500 payment for Customer B
    const payRes = await request(app)
      .post(`/api/v1/shops/${testShop._id}/payments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: customerB._id.toString(),
        amountMinor: 50000, // ₹500.00
        currency: 'INR',
        paymentMethod: 'CASH',
        idempotencyKey: 'test-custb-pay-500',
      });
    expect(payRes.status).toBe(201);

    // Profile check: Total Credit: ₹28,000, Total Paid: ₹4,500, Outstanding: ₹23,500
    const profileB = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${customerB._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(profileB.body.data.totalCreditRupees).toBe(28000);
    expect(profileB.body.data.totalPaidRupees).toBe(4500);
    expect(profileB.body.data.outstandingBalanceRupees).toBe(23500);

    // Dashboard check: totalReceived increases by ₹500, netOutstanding decreases by ₹500
    const dashRes = await request(app)
      .get(`/api/v1/shops/${testShop._id}/dashboard`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(dashRes.body.data.totalReceivedMinor).toBe(400000 + 100000 + 50000); // 4,000 + 1,000 (cust A) + 500 (cust B) = 5,500
    expect(dashRes.body.data.netOutstandingRupees).toBe(33000 - 5500); // 27,500
  });

  // Scenario 12: Failed API requests do not corrupt or return fake 0 totals
  test('Scenario 12: Non-existent customer request returns 404 NOT_FOUND instead of fabricated zeros', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const res = await request(app)
      .get(`/api/v1/shops/${testShop._id}/customers/${fakeId}`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  // Scenario 13: Existing credit and payment creation work properly with idempotency keys
  test('Scenario 13: Idempotent payment replay returns existing record with isDuplicate: true', async () => {
    const replayRes = await request(app)
      .post(`/api/v1/shops/${testShop._id}/payments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: customerB._id.toString(),
        amountMinor: 50000,
        currency: 'INR',
        paymentMethod: 'CASH',
        idempotencyKey: 'test-custb-pay-500',
      });

    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.isDuplicate).toBe(true);
    expect(replayRes.body.data.balance.outstandingBalanceRupees).toBe(23500);
  });

  // Scenario 14: Concurrent requests do not produce duplicate financial entries
  test('Scenario 14: Concurrent payments with same idempotency key create only one record', async () => {
    const idempotencyKey = 'concurrent-payment-test-key';
    const payload = {
      shopCustomerId: customerB._id.toString(),
      amountMinor: 100000, // ₹1,000
      currency: 'INR',
      paymentMethod: 'BANK_TRANSFER',
      idempotencyKey,
    };

    const results = await Promise.all([
      request(app).post(`/api/v1/shops/${testShop._id}/payments`).set('Authorization', `Bearer ${ownerToken}`).send(payload),
      request(app).post(`/api/v1/shops/${testShop._id}/payments`).set('Authorization', `Bearer ${ownerToken}`).send(payload),
    ]);

    const statusCodes = results.map((r) => r.status);
    expect(statusCodes).toContain(201);
    // The other request either returned 200 (duplicate detected) or 201 if processed first
    const paymentsInDb = await Payment.countDocuments({
      shopId: testShop._id,
      idempotencyKey,
    });
    expect(paymentsInDb).toBe(1);
  });
});
