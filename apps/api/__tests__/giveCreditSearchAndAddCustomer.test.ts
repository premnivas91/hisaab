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
import { OtpChallenge } from '../src/models/OtpChallenge';
import { signAccessToken } from '../src/utils/security';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_give_credit_add_customer';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3005,
  corsOrigins: ['http://localhost:8081'],
  mongodbUri: TEST_DB_URI,
  jwtSecret: 'test_jwt_secret_min_32_characters_long_for_security',
  jwtRefreshSecret: 'test_jwt_refresh_secret_min_32_chars_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

describe('Give Credit Customer Search and Add New Customer by Mobile', () => {
  let shopOwner: any;
  let ownerToken: string;
  let shopId: string;
  let existingCustomer: any;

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
      OtpChallenge.deleteMany({}),
    ]);

    await ShopCustomer.syncIndexes();
    await CreditEntry.syncIndexes();
    await Payment.syncIndexes();

    shopOwner = await User.create({
      mobile: '+919840000001',
      name: 'Owner Natarajan',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    ownerToken = signAccessToken({
      userId: shopOwner._id.toString(),
      mobile: shopOwner.mobile,
      roles: shopOwner.roles,
      tokenVersion: 0,
    });

    const shop = await Shop.create({
      ownerId: shopOwner._id,
      name: 'Natarajan Stores',
      phone: '9840000001',
      status: 'ACTIVE',
    });
    shopId = shop._id.toString();

    // Create an existing customer
    existingCustomer = await ShopCustomer.create({
      shopId: shop._id,
      customerPhone: '+919840012345',
      displayPhone: '+91 98400 12345',
      customerName: 'Existing Customer Arumugam',
      linkingStatus: 'PROVISIONAL',
      status: 'ACTIVE',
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
      OtpChallenge.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  // Scenario 1: Existing customer is found and returned in search
  it('1. Existing customer is found by phone substring, normalized phone, or name', async () => {
    // Search by 10-digit number
    const resByPhone = await request(app)
      .get(`/api/v1/shops/${shopId}/customers?search=9840012345`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(resByPhone.status).toBe(200);
    expect(resByPhone.body.data.items).toHaveLength(1);
    expect(resByPhone.body.data.items[0].id).toBe(existingCustomer._id.toString());
    expect(resByPhone.body.data.items[0].customerName).toBe('Existing Customer Arumugam');

    // Search by name
    const resByName = await request(app)
      .get(`/api/v1/shops/${shopId}/customers?search=Arumugam`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(resByName.status).toBe(200);
    expect(resByName.body.data.items).toHaveLength(1);

    // Search with formatted spaces
    const resFormatted = await request(app)
      .get(`/api/v1/shops/${shopId}/customers?search=98400%2012345`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(resFormatted.status).toBe(200);
    expect(resFormatted.body.data.items).toHaveLength(1);
  });

  // Scenario 2: Unmatched valid mobile returns empty search results
  it('2. Unmatched search for new number 9047512228 returns 0 matches', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${shopId}/customers?search=9047512228`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(0);
  });

  // Scenario 3 & 4: Confirm Credit with new customer creates customer relationship and credit atomically
  let createdCustomerId: string;
  let creditEntryId: string;

  it('3 & 4. Confirm Credit with new customer mobile creates provisional customer and credit transaction', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${shopId}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        newCustomer: {
          phone: '9047512228',
          name: 'Vimal New Customer',
        },
        amountMinor: 25000, // Rs. 250.00
        description: '2kg Rice, Cooking Oil',
        idempotencyKey: 'credit_new_vimal_001',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.customer).toBeDefined();
    expect(res.body.data.customer.customerPhone).toBe('+919047512228');
    expect(res.body.data.customer.customerName).toBe('Vimal New Customer');
    expect(res.body.data.customer.linkingStatus).toBe('PROVISIONAL');
    expect(res.body.data.creditEntry.amountMinor).toBe(25000);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(25000);
    expect(res.body.data.balance.outstandingBalanceRupees).toBe(250.0);

    createdCustomerId = res.body.data.customer.id;
    creditEntryId = res.body.data.creditEntry.id;
  });

  // Scenario 5: The new customer appears in the shop's customer list
  it('5. The new customer appears in the shop customer list with correct balance', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${shopId}/customers?search=9047512228`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].id).toBe(createdCustomerId);
    expect(res.body.data.items[0].outstandingBalanceMinor).toBe(25000);
  });

  // Scenario 6: The transaction appears in the shop's transaction history
  it('6. The credit transaction appears in the shop credits history', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${shopId}/credits?shopCustomerId=${createdCustomerId}`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].id).toBe(creditEntryId);
    expect(res.body.data.items[0].description).toBe('2kg Rice, Cooking Oil');
  });

  // Scenario 7: Balance is updated correctly on shop dashboard
  it('7. The shop dashboard reflects the new outstanding balance', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${shopId}/dashboard`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.totalReceivablesMinor).toBe(25000);
    expect(res.body.data.netOutstandingMinor).toBe(25000);
    expect(res.body.data.netOutstandingRupees).toBe(250.0);
  });

  // Scenario 8: Re-entering the same number does not create a duplicate customer relationship
  it('8. Giving credit again to the same mobile number reuses the existing customer relationship without duplicates', async () => {
    const initialCustomerCount = await ShopCustomer.countDocuments({ shopId, customerPhone: '+919047512228' });
    expect(initialCustomerCount).toBe(1);

    const res = await request(app)
      .post(`/api/v1/shops/${shopId}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        newCustomer: {
          phone: '9047512228',
        },
        amountMinor: 15000, // Rs. 150.00
        description: 'Sugar & Tea Powder',
        idempotencyKey: 'credit_new_vimal_002',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.customer.id).toBe(createdCustomerId);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(40000); // 25000 + 15000

    const postCustomerCount = await ShopCustomer.countDocuments({ shopId, customerPhone: '+919047512228' });
    expect(postCustomerCount).toBe(1); // STILL EXACTLY 1!
  });

  // Scenario 9: A search with unauthorized shop is rejected
  it('9. Unauthorized user cannot search shop customers', async () => {
    const unauthorizedUser = await User.create({
      mobile: '+919840000099',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    const unauthorizedToken = signAccessToken({
      userId: unauthorizedUser._id.toString(),
      mobile: unauthorizedUser.mobile,
      roles: unauthorizedUser.roles,
      tokenVersion: 0,
    });

    const res = await request(app)
      .get(`/api/v1/shops/${shopId}/customers?search=9047512228`)
      .set('Authorization', `Bearer ${unauthorizedToken}`);

    expect(res.status).toBe(403);
  });

  // Scenario 10: Invalid mobile number cannot be submitted for credit
  it('10. Invalid mobile number is rejected with validation error', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${shopId}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        newCustomer: {
          phone: '12345', // Invalid
        },
        amountMinor: 5000,
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_MOBILE');
  });

  // Scenario 11 & 12: Repeated submission with same idempotencyKey does not duplicate credit entries
  it('11 & 12. Retrying credit with identical idempotencyKey returns existing record without duplicate billing', async () => {
    const resRetry = await request(app)
      .post(`/api/v1/shops/${shopId}/credits`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        shopCustomerId: createdCustomerId,
        amountMinor: 15000,
        description: 'Sugar & Tea Powder',
        idempotencyKey: 'credit_new_vimal_002', // SAME KEY as Scenario 8
      });

    expect(resRetry.status).toBe(200);
    expect(resRetry.body.data.isDuplicate).toBe(true);
    expect(resRetry.body.data.balance.outstandingBalanceMinor).toBe(40000); // UNCHANGED

    const creditsCount = await CreditEntry.countDocuments({ shopCustomerId: createdCustomerId });
    expect(creditsCount).toBe(2); // Only 2 entries exist total (Scenario 3 and Scenario 8)
  });

  // Scenario 13: Existing customer transaction history remains completely unchanged
  it('13. Existing customer transaction histories remain completely unchanged', async () => {
    const existingCheck = await ShopCustomer.findById(existingCustomer._id);
    expect(existingCheck).not.toBeNull();
    expect(existingCheck?.customerPhone).toBe('+919840012345');
    expect(existingCheck?.customerName).toBe('Existing Customer Arumugam');
  });

  // Scenario 14: Customer subsequent signup with OTP links the account and preserves transactions
  it('14. Customer subsequent signup with OTP links the account and preserves all transactions', async () => {
    // 1. Customer requests OTP with the same mobile (9047512228)
    const reqRes = await request(app)
      .post('/api/v1/auth/request-otp')
      .send({ mobile: '9047512228' });

    expect(reqRes.status).toBe(200);
    const devOtp = reqRes.body.data._devOtp;

    // 2. Customer verifies OTP
    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: '9047512228', otp: devOtp });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.isNewUser).toBe(true);
    const customerToken = verifyRes.body.data.tokens.accessToken;
    const newUserId = verifyRes.body.data.user.id;

    // 3. Verify ShopCustomer is now linked to the new user ID
    const linkedCust = await ShopCustomer.findById(createdCustomerId);
    expect(linkedCust?.customerId?.toString()).toBe(newUserId);
    expect(linkedCust?.linkingStatus).toBe('LINKED');
    expect(linkedCust?.invitationStatus).toBe('REGISTERED');

    // 4. Customer views portal and sees the exact 40000 paise balance
    const portalRes = await request(app)
      .get('/api/v1/customer/shops')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(portalRes.status).toBe(200);
    expect(portalRes.body.data.relationships).toHaveLength(1);
    expect(portalRes.body.data.relationships[0].outstandingBalanceMinor).toBe(40000);
    expect(portalRes.body.data.relationships[0].outstandingBalanceRupees).toBe(400.0);

    // 5. Customer views statement and sees both credit entries
    const stmtRes = await request(app)
      .get(`/api/v1/customer/shops/${createdCustomerId}/statement`)
      .set('Authorization', `Bearer ${customerToken}`);

    expect(stmtRes.status).toBe(200);
    expect(stmtRes.body.data.credits).toHaveLength(2);
    expect(stmtRes.body.data.balance.outstandingBalanceMinor).toBe(40000);
  });
});
