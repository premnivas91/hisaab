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
import { signAccessToken, hashString } from '../src/utils/security';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_customer_name_signup';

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

describe('Hisaab — Customer Name Requirement and Signup Flow', () => {
  let shopOwnerA: any;
  let ownerTokenA: string;
  let shopA: any;
  let shopIdA: string;

  let shopOwnerB: any;
  let ownerTokenB: string;
  let shopB: any;
  let shopIdB: string;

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

    // Create Shop Owner A
    shopOwnerA = await User.create({
      mobile: '+919840111111',
      name: 'Ramesh Superstore Owner',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    ownerTokenA = signAccessToken({
      userId: shopOwnerA._id.toString(),
      mobile: shopOwnerA.mobile,
      roles: shopOwnerA.roles,
      tokenVersion: 0,
    });

    shopA = await Shop.create({
      ownerId: shopOwnerA._id,
      name: 'Ramesh SuperStore',
      phone: '9840111111',
      status: 'ACTIVE',
    });
    shopIdA = shopA._id.toString();

    // Create Shop Owner B
    shopOwnerB = await User.create({
      mobile: '+919840222222',
      name: 'Priya Departmental Owner',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    ownerTokenB = signAccessToken({
      userId: shopOwnerB._id.toString(),
      mobile: shopOwnerB.mobile,
      roles: shopOwnerB.roles,
      tokenVersion: 0,
    });

    shopB = await Shop.create({
      ownerId: shopOwnerB._id,
      name: 'Priya Provisions',
      phone: '9840222222',
      status: 'ACTIVE',
    });
    shopIdB = shopB._id.toString();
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

  // 1. Existing customer can be selected without creating a duplicate
  it('1. Existing customer can be selected without creating a duplicate', async () => {
    const existing = await ShopCustomer.create({
      shopId: shopA._id,
      customerPhone: '+919876500001',
      displayPhone: '+91 98765 00001',
      customerName: 'Karthik Existing',
      linkingStatus: 'PROVISIONAL',
      status: 'ACTIVE',
    });

    // Recording credit referencing existing shopCustomerId
    const res = await request(app)
      .post(`/api/v1/shops/${shopIdA}/credits`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        shopCustomerId: existing._id.toString(),
        amountMinor: 25000,
        description: 'Existing customer rice bag',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.creditEntry.shopCustomerId).toBe(existing._id.toString());

    // Verify no duplicate customer was created
    const count = await ShopCustomer.countDocuments({
      shopId: shopA._id,
      customerPhone: '+919876500001',
    });
    expect(count).toBe(1);
  });

  // 2. New customer cannot be created without a name
  it('2. New customer cannot be created without a name', async () => {
    // Attempt via Give Credit without name
    const creditRes = await request(app)
      .post(`/api/v1/shops/${shopIdA}/credits`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        newCustomer: { phone: '9876500002' },
        amountMinor: 5000,
      });

    expect(creditRes.status).toBe(400);
    expect(creditRes.body.error.code).toBe('INVALID_NAME');

    // Attempt via Accept Payment without name
    const payRes = await request(app)
      .post(`/api/v1/shops/${shopIdA}/payments`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        newCustomer: { phone: '9876500002' },
        amountMinor: 5000,
      });

    expect(payRes.status).toBe(400);
    expect(payRes.body.error.code).toBe('INVALID_NAME');

    // Verify no customer record created in DB
    const cust = await ShopCustomer.findOne({ customerPhone: '+919876500002' });
    expect(cust).toBeNull();
  });

  // 3. Whitespace-only names are rejected
  it('3. Whitespace-only names are rejected', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${shopIdA}/credits`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        newCustomer: { phone: '9876500003', name: '    ' },
        amountMinor: 10000,
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_NAME');
  });

  // 4. Valid new customer name and mobile number are saved
  it('4. Valid new customer name and mobile number are saved', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${shopIdA}/customers`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        phone: '9876500004',
        name: '  Anand Sharma  ',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.customerName).toBe('Anand Sharma');
    expect(res.body.data.customerPhone).toBe('+919876500004');
    expect(res.body.data.linkingStatus).toBe('PROVISIONAL');
  });

  // 5. Give Credit creates the correct customer and credit transaction
  it('5. Give Credit creates the correct customer and credit transaction', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${shopIdA}/credits`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        newCustomer: {
          phone: '9876500005',
          name: 'Meena Sundaram',
        },
        amountMinor: 30000, // Rs 300.00
        description: 'Cooking Oil & Dhal',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.customer.customerName).toBe('Meena Sundaram');
    expect(res.body.data.customer.customerPhone).toBe('+919876500005');
    expect(res.body.data.creditEntry.amountMinor).toBe(30000);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(30000);

    // Verify DB entry
    const savedCust = await ShopCustomer.findById(res.body.data.customer.id);
    expect(savedCust?.customerName).toBe('Meena Sundaram');
    expect(savedCust?.linkingStatus).toBe('PROVISIONAL');
  });

  // 6. Accept Payment creates the correct customer and payment transaction
  it('6. Accept Payment creates the correct customer and payment transaction', async () => {
    // For customer Meena who has 30000 paise credit, accept payment of 10000 paise
    const res = await request(app)
      .post(`/api/v1/shops/${shopIdA}/payments`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        phone: '9876500005', // References existing number
        amountMinor: 10000,
        paymentMethod: 'UPI',
        paymentReference: 'UPI-TXN-12345',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.payment.amountMinor).toBe(10000);
    expect(res.body.data.payment.paymentMethod).toBe('UPI');
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(20000); // 30000 - 10000 = 20000
    expect(res.body.data.balance.totalPaidMinor).toBe(10000);
  });

  // 7. Both flows reuse the correct provisional identity
  it('7. Both flows reuse the correct provisional identity', async () => {
    const custMeena = await ShopCustomer.findOne({
      shopId: shopA._id,
      customerPhone: '+919876500005',
    });
    expect(custMeena).toBeDefined();

    // Record additional credit for same phone
    const creditRes = await request(app)
      .post(`/api/v1/shops/${shopIdA}/credits`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        phone: '9876500005',
        amountMinor: 5000,
      });

    expect(creditRes.status).toBe(201);
    expect(creditRes.body.data.creditEntry.shopCustomerId).toBe(custMeena!._id.toString());

    // Record additional payment for same phone
    const payRes = await request(app)
      .post(`/api/v1/shops/${shopIdA}/payments`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        phone: '9876500005',
        amountMinor: 5000,
      });

    expect(payRes.status).toBe(201);
    expect(payRes.body.data.payment.shopCustomerId).toBe(custMeena!._id.toString());

    // Total customer records for this phone in shopA remains exactly 1
    const totalCount = await ShopCustomer.countDocuments({
      shopId: shopA._id,
      customerPhone: '+919876500005',
    });
    expect(totalCount).toBe(1);
  });

  // 8. Concurrent requests do not create duplicate customer relationships
  it('8. Concurrent requests do not create duplicate customer relationships', async () => {
    const concurrentPhone = '9876500008';
    const promises = [1, 2, 3].map((idx) =>
      request(app)
        .post(`/api/v1/shops/${shopIdA}/credits`)
        .set('Authorization', `Bearer ${ownerTokenA}`)
        .send({
          newCustomer: { phone: concurrentPhone, name: 'Concurrent Test Customer' },
          amountMinor: 1000 * idx,
          idempotencyKey: `concurrent-key-${idx}-${Date.now()}`,
        })
    );

    const results = await Promise.all(promises);
    for (const r of results) {
      expect([200, 201]).toContain(r.status);
    }

    const customerRecords = await ShopCustomer.find({
      shopId: shopA._id,
      customerPhone: '+919876500008',
    });
    expect(customerRecords.length).toBe(1);
  });

  // 9. Customer signup with the same verified number links the existing identity
  it('9. Customer signup with the same verified number links the existing identity', async () => {
    const targetMobile = '+919876500005';
    // Generate valid OTP Challenge
    const otp = '654321';
    await OtpChallenge.create({
      mobile: targetMobile,
      otpHash: hashString(otp),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      cooldownUntil: new Date(),
      consumed: false,
      attempts: 0,
    });

    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({
        mobile: targetMobile,
        otp,
      });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.data.isNewUser).toBe(true);

    const linkedCust = await ShopCustomer.findOne({ customerPhone: targetMobile });
    expect(linkedCust?.linkingStatus).toBe('LINKED');
    expect(linkedCust?.invitationStatus).toBe('REGISTERED');
    expect(linkedCust?.customerId?.toString()).toBe(verifyRes.body.data.user.id);
  });

  // 10. Blank optional signup name preserves the existing name
  it('10. Blank optional signup name preserves the existing name', async () => {
    const targetMobile = '+919876500005';
    const user = await User.findOne({ mobile: targetMobile });
    // In test 5, customer was created with name 'Meena Sundaram'
    expect(user?.name).toBe('Meena Sundaram');

    // Customer profile endpoint /me returns preserved name
    const customerToken = signAccessToken({
      userId: user!._id.toString(),
      mobile: user!.mobile,
      roles: user!.roles,
      tokenVersion: 0,
    });

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.name).toBe('Meena Sundaram');
  });

  // 11. Valid updated name appears in the appropriate customer profiles
  it('11. Valid updated name appears in the appropriate customer profiles', async () => {
    const targetMobile = '+919876500005';
    const user = await User.findOne({ mobile: targetMobile });
    const customerToken = signAccessToken({
      userId: user!._id.toString(),
      mobile: user!.mobile,
      roles: user!.roles,
      tokenVersion: 0,
    });

    // Update name to 'Dr. Meena Sundaram, PhD'
    const updateRes = await request(app)
      .put('/api/v1/auth/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ name: 'Dr. Meena Sundaram, PhD' });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.name).toBe('Dr. Meena Sundaram, PhD');

    // Check shop owner's customer list shows synchronized name
    const shopCustRes = await request(app)
      .get(`/api/v1/shops/${shopIdA}/customers?search=9876500005`)
      .set('Authorization', `Bearer ${ownerTokenA}`);

    expect(shopCustRes.status).toBe(200);
    expect(shopCustRes.body.data.items[0].customerName).toBe('Dr. Meena Sundaram, PhD');
  });

  // 12. Updating a name does not alter financial records
  it('12. Updating a name does not alter financial records', async () => {
    const cust = await ShopCustomer.findOne({ customerPhone: '+919876500005' });
    const credits = await CreditEntry.find({ shopCustomerId: cust!._id });
    const payments = await Payment.find({ shopCustomerId: cust!._id });

    // Ensure all credits and payments retained exact minor amounts and IDs
    expect(credits.length).toBeGreaterThanOrEqual(2);
    expect(payments.length).toBeGreaterThanOrEqual(2);

    const totalCredit = credits.reduce((sum, c) => sum + c.amountMinor, 0);
    const totalPayment = payments.reduce((sum, p) => sum + p.amountMinor, 0);

    expect(totalCredit).toBe(35000); // 30000 + 5000
    expect(totalPayment).toBe(15000); // 10000 + 5000
  });

  // 13. Updating a name does not duplicate transactions
  it('13. Updating a name does not duplicate transactions', async () => {
    const cust = await ShopCustomer.findOne({ customerPhone: '+919876500005' });
    const creditCount = await CreditEntry.countDocuments({ shopCustomerId: cust!._id });
    const paymentCount = await Payment.countDocuments({ shopCustomerId: cust!._id });

    expect(creditCount).toBe(2);
    expect(paymentCount).toBe(2);
  });

  // 14. Multiple shop relationships remain intact
  it('14. Multiple shop relationships remain intact', async () => {
    // Shop B also adds Meena with a shop-specific alias
    const shopBCreditRes = await request(app)
      .post(`/api/v1/shops/${shopIdB}/credits`)
      .set('Authorization', `Bearer ${ownerTokenB}`)
      .send({
        newCustomer: {
          phone: '9876500005',
          name: 'Meena Chemist Customer',
        },
        amountMinor: 8000,
      });

    expect(shopBCreditRes.status).toBe(201);
    expect(shopBCreditRes.body.data.balance.outstandingBalanceMinor).toBe(8000);

    // Verify Shop A balance is untouched (isolated)
    const balA = await request(app)
      .get(`/api/v1/shops/${shopIdA}/customers?search=9876500005`)
      .set('Authorization', `Bearer ${ownerTokenA}`);

    expect(balA.body.data.items[0].outstandingBalanceMinor).toBe(20000); // 35000 - 15000 = 20000

    // Customer viewing their multi-shop statements
    const user = await User.findOne({ mobile: '+919876500005' });
    const customerToken = signAccessToken({
      userId: user!._id.toString(),
      mobile: user!.mobile,
      roles: user!.roles,
      tokenVersion: 0,
    });

    const portalRes = await request(app)
      .get('/api/v1/customer/shops')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(portalRes.status).toBe(200);
    expect(portalRes.body.data.relationships.length).toBe(2);
    expect(portalRes.body.data.totalOutstandingMinor).toBe(28000); // 20000 (Shop A) + 8000 (Shop B)
  });

  // 15. Unverified mobile numbers cannot claim existing transaction history
  it('15. Unverified mobile numbers cannot claim existing transaction history', async () => {
    // Attempting to verify with wrong OTP must fail
    await OtpChallenge.create({
      mobile: '+919876500015',
      otpHash: hashString('999999'),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      cooldownUntil: new Date(),
      consumed: false,
      attempts: 0,
    });

    const failRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({
        mobile: '+919876500015',
        otp: '000000', // Invalid OTP
      });

    expect(failRes.status).toBe(400);

    const user = await User.findOne({ mobile: '+919876500015' });
    expect(user).toBeNull();
  });

  // 16. Unauthorized shop access is rejected
  it('16. Unauthorized shop access is rejected', async () => {
    // Owner A attempts to add customer to Shop B
    const res = await request(app)
      .post(`/api/v1/shops/${shopIdB}/credits`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        newCustomer: { phone: '9876500016', name: 'Unauthorized Customer' },
        amountMinor: 5000,
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  // 17. Existing registered customer workflows continue to work
  it('17. Existing registered customer workflows continue to work', async () => {
    // Create pre-existing registered user
    const preUser = await User.create({
      mobile: '+919876500017',
      name: 'Pre-registered Sanjay',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });

    // Shop A adds credit for preUser's phone
    const res = await request(app)
      .post(`/api/v1/shops/${shopIdA}/credits`)
      .set('Authorization', `Bearer ${ownerTokenA}`)
      .send({
        newCustomer: {
          phone: '9876500017',
          name: 'Sanjay Customer',
        },
        amountMinor: 12000,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.customer.customerId).toBe(preUser._id.toString());
    expect(res.body.data.customer.linkingStatus).toBe('LINKED');
    expect(res.body.data.customer.invitationStatus).toBe('REGISTERED');
  });
});
