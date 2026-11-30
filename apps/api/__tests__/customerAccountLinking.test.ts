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
import { CustomerIdentityService } from '../src/services/customerIdentity.service';
import { runReconciliation } from '../src/scripts/reconcileCustomerIdentities';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_customer_linking';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3004,
  corsOrigins: ['http://localhost:8081'],
  mongodbUri: TEST_DB_URI,
  jwtSecret: 'test_jwt_secret_min_32_characters_long_for_security',
  jwtRefreshSecret: 'test_jwt_refresh_secret_min_32_chars_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

describe('Phase 10 — Mobile Number-Based Customer Linking & Transaction Preservation Tests', () => {
  let shopOwner1: any;
  let shopOwner2: any;
  let owner1Token: string;
  let owner2Token: string;
  let shop1Id: string;
  let shop2Id: string;

  const testMobile = '+919840055555'; // Unregistered customer mobile
  let provisionalShopCustomerId1: string;
  let provisionalShopCustomerId2: string;
  let originalCreditId: string;
  let originalPaymentId: string;
  let customerUserToken: string;
  let customerUserId: string;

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

    // Create Shop Owner 1
    shopOwner1 = await User.create({
      mobile: '+919840010001',
      name: 'Owner Kannan',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    owner1Token = signAccessToken({
      userId: shopOwner1._id.toString(),
      mobile: shopOwner1.mobile,
      roles: shopOwner1.roles,
      tokenVersion: 0,
    });

    // Create Shop Owner 2
    shopOwner2 = await User.create({
      mobile: '+919840010002',
      name: 'Owner Murugan',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    owner2Token = signAccessToken({
      userId: shopOwner2._id.toString(),
      mobile: shopOwner2.mobile,
      roles: shopOwner2.roles,
      tokenVersion: 0,
    });

    // Create Shop 1
    const s1 = await Shop.create({
      ownerId: shopOwner1._id,
      name: 'Kannan Departmental Store',
      phone: '9840010001',
      status: 'ACTIVE',
    });
    shop1Id = s1._id.toString();

    // Create Shop 2
    const s2 = await Shop.create({
      ownerId: shopOwner2._id,
      name: 'Murugan Fresh Veggies',
      phone: '9840010002',
      status: 'ACTIVE',
    });
    shop2Id = s2._id.toString();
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

  // Scenario 1: Shop owner adds a customer whose mobile number is not registered
  it('Scenario 1: Shop owner adds a customer whose mobile number is not registered', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${shop1Id}/customers`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({
        phone: '9840055555',
        name: 'Vimal Provisional',
        address: '12 Gandhi Nagar',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.customerPhone).toBe(testMobile);
    expect(res.body.data.linkingStatus).toBe('PROVISIONAL');
    expect(res.body.data.customerId).toBeUndefined();
    expect(res.body.data.invitationStatus).toBe('NONE');
    provisionalShopCustomerId1 = res.body.data.id;
  });

  // Scenario 2: A provisional customer is created successfully with stable DB ID
  it('Scenario 2: A provisional customer is created successfully and stored with stable DB ID', async () => {
    const dbCustomer = await ShopCustomer.findById(provisionalShopCustomerId1);
    expect(dbCustomer).not.toBeNull();
    expect(dbCustomer?.customerPhone).toBe(testMobile);
    expect(dbCustomer?.linkingStatus).toBe('PROVISIONAL');
    expect(dbCustomer?.customerId).toBeUndefined();
    expect(dbCustomer?.displayPhone).toBe('+91 98400 55555');
  });

  // Scenario 3: Credit is recorded before customer signup
  it('Scenario 3: Credit is recorded before customer signup and stored against provisional ID', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${shop1Id}/credits`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({
        shopCustomerId: provisionalShopCustomerId1,
        amountMinor: 35000, // Rs. 350.00
        description: 'Provisional Credit: Groceries',
        idempotencyKey: 'prov_credit_001',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.creditEntry.amountMinor).toBe(35000);
    expect(res.body.data.creditEntry.shopCustomerId).toBe(provisionalShopCustomerId1);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(35000);
    originalCreditId = res.body.data.creditEntry.id;
  });

  // Scenario 4: Payment is recorded before customer signup
  it('Scenario 4: Payment is recorded before customer signup and reduces outstanding balance', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${shop1Id}/payments`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({
        shopCustomerId: provisionalShopCustomerId1,
        amountMinor: 10000, // Rs. 100.00
        paymentMethod: 'CASH',
        idempotencyKey: 'prov_pay_001',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.payment.amountMinor).toBe(10000);
    expect(res.body.data.payment.shopCustomerId).toBe(provisionalShopCustomerId1);
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(25000); // 35000 - 10000 = 25000
    originalPaymentId = res.body.data.payment.id;
  });

  // Scenario 10 (Part A): Multi-shop setup: Shop 2 also adds the provisional customer before signup
  it('Scenario 10 (Part A): Another shop owner also adds the same customer and records credit before signup', async () => {
    const resAdd = await request(app)
      .post(`/api/v1/shops/${shop2Id}/customers`)
      .set('Authorization', `Bearer ${owner2Token}`)
      .send({
        phone: '9840055555',
        name: 'Vimal V.',
      });

    expect(resAdd.status).toBe(201);
    expect(resAdd.body.data.linkingStatus).toBe('PROVISIONAL');
    provisionalShopCustomerId2 = resAdd.body.data.id;

    // Record credit in Shop 2
    const resCredit = await request(app)
      .post(`/api/v1/shops/${shop2Id}/credits`)
      .set('Authorization', `Bearer ${owner2Token}`)
      .send({
        shopCustomerId: provisionalShopCustomerId2,
        amountMinor: 12000, // Rs. 120.00
        description: 'Veggies Credit',
        idempotencyKey: 'prov_credit_shop2_001',
      });

    expect(resCredit.status).toBe(201);
    expect(resCredit.body.data.balance.outstandingBalanceMinor).toBe(12000);
  });

  // Scenario 5: Customer signs up using the same number and verifies it through OTP
  it('Scenario 5: Customer signs up with the same number and successfully verifies OTP', async () => {
    // 1. Request OTP
    const reqRes = await request(app)
      .post('/api/v1/auth/request-otp')
      .send({ mobile: '9840055555' });

    expect(reqRes.status).toBe(200);
    expect(reqRes.body.data._devOtp).toBeDefined();
    const devOtp = reqRes.body.data._devOtp;

    // 2. Verify OTP
    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({
        mobile: '9840055555',
        otp: devOtp,
      });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.data.isNewUser).toBe(true);
    expect(verifyRes.body.data.user.mobile).toBe(testMobile);
    customerUserId = verifyRes.body.data.user.id;
    customerUserToken = verifyRes.body.data.tokens.accessToken;
  });

  // Scenario 6: The account links to the existing customer identity
  it('Scenario 6: The account links to the existing provisional customer identity across shops', async () => {
    // Check ShopCustomer 1
    const sc1 = await ShopCustomer.findById(provisionalShopCustomerId1);
    expect(sc1?.customerId?.toString()).toBe(customerUserId);
    expect(sc1?.linkingStatus).toBe('LINKED');
    expect(sc1?.invitationStatus).toBe('REGISTERED');
    expect(sc1?.linkedAt).toBeDefined();

    // Check ShopCustomer 2
    const sc2 = await ShopCustomer.findById(provisionalShopCustomerId2);
    expect(sc2?.customerId?.toString()).toBe(customerUserId);
    expect(sc2?.linkingStatus).toBe('LINKED');
    expect(sc2?.invitationStatus).toBe('REGISTERED');

    // Audit logs recorded
    const auditLogs = await AuditLog.find({
      action: 'CUSTOMER_LINKED',
      actorId: new mongoose.Types.ObjectId(customerUserId),
    });
    expect(auditLogs.length).toBeGreaterThanOrEqual(2);
  });

  // Scenario 7: All historical transactions remain unchanged
  it('Scenario 7: All historical transactions remain completely unchanged (same IDs, amounts, dates, status)', async () => {
    const credit = await CreditEntry.findById(originalCreditId);
    expect(credit).not.toBeNull();
    expect(credit?.amountMinor).toBe(35000);
    expect(credit?.shopCustomerId.toString()).toBe(provisionalShopCustomerId1);
    expect(credit?.shopId.toString()).toBe(shop1Id);
    expect(credit?.status).toBe('FINALIZED');

    const payment = await Payment.findById(originalPaymentId);
    expect(payment).not.toBeNull();
    expect(payment?.amountMinor).toBe(10000);
    expect(payment?.shopCustomerId.toString()).toBe(provisionalShopCustomerId1);
    expect(payment?.shopId.toString()).toBe(shop1Id);
    expect(payment?.status).toBe('FINALIZED');
  });

  // Scenario 8: The customer sees the correct outstanding balance after signup
  it('Scenario 8: Customer sees correct outstanding balances immediately after signup in customer portal', async () => {
    const res = await request(app)
      .get('/api/v1/customer/shops')
      .set('Authorization', `Bearer ${customerUserToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    // Both shop relationships are returned
    expect(res.body.data.relationships).toHaveLength(2);

    const rel1 = res.body.data.relationships.find((r: any) => r.shopCustomerId === provisionalShopCustomerId1);
    expect(rel1).toBeDefined();
    expect(rel1.outstandingBalanceMinor).toBe(25000);
    expect(rel1.outstandingBalanceRupees).toBe(250.0);

    const rel2 = res.body.data.relationships.find((r: any) => r.shopCustomerId === provisionalShopCustomerId2);
    expect(rel2).toBeDefined();
    expect(rel2.outstandingBalanceMinor).toBe(12000);
    expect(rel2.outstandingBalanceRupees).toBe(120.0);

    // Total outstanding sum
    expect(res.body.data.totalOutstandingMinor).toBe(37000); // 25000 + 12000
    expect(res.body.data.totalOutstandingRupees).toBe(370.0);
  });

  // Scenario 9: The shop owner still sees the same transaction history
  it('Scenario 9: Shop owner still sees the same customer, balance, and transaction history in shop dashboard', async () => {
    const resCust = await request(app)
      .get(`/api/v1/shops/${shop1Id}/customers/${provisionalShopCustomerId1}`)
      .set('Authorization', `Bearer ${owner1Token}`);

    expect(resCust.status).toBe(200);
    expect(resCust.body.data.outstandingBalanceMinor).toBe(25000);
    expect(resCust.body.data.linkingStatus).toBe('LINKED');

    const resDash = await request(app)
      .get(`/api/v1/shops/${shop1Id}/dashboard`)
      .set('Authorization', `Bearer ${owner1Token}`);

    expect(resDash.status).toBe(200);
    expect(resDash.body.data.totalReceivablesMinor).toBe(35000);
    expect(resDash.body.data.totalReceivedMinor).toBe(10000);
    expect(resDash.body.data.netOutstandingMinor).toBe(25000);
  });

  // Scenario 10 (Part B): The same customer has segregated records with multiple shops
  it('Scenario 10 (Part B): Customer statements are properly segregated and private to each shop', async () => {
    // Statement for Shop 1
    const resStmt1 = await request(app)
      .get(`/api/v1/customer/shops/${provisionalShopCustomerId1}/statement`)
      .set('Authorization', `Bearer ${customerUserToken}`);

    expect(resStmt1.status).toBe(200);
    expect(resStmt1.body.data.balance.outstandingBalanceMinor).toBe(25000);
    expect(resStmt1.body.data.credits).toHaveLength(1);
    expect(resStmt1.body.data.payments).toHaveLength(1);

    // Statement for Shop 2
    const resStmt2 = await request(app)
      .get(`/api/v1/customer/shops/${provisionalShopCustomerId2}/statement`)
      .set('Authorization', `Bearer ${customerUserToken}`);

    expect(resStmt2.status).toBe(200);
    expect(resStmt2.body.data.balance.outstandingBalanceMinor).toBe(12000);
    expect(resStmt2.body.data.credits).toHaveLength(1);
    expect(resStmt2.body.data.payments).toHaveLength(0);
  });

  // Scenario 11: Linking does not duplicate customer relationships
  it('Scenario 11: Linking does not duplicate customer relationships per shop', async () => {
    const countShop1 = await ShopCustomer.countDocuments({ shopId: shop1Id, customerPhone: testMobile });
    expect(countShop1).toBe(1);

    const countShop2 = await ShopCustomer.countDocuments({ shopId: shop2Id, customerPhone: testMobile });
    expect(countShop2).toBe(1);
  });

  // Scenario 12: Repeating signup or linking does not duplicate transactions
  it('Scenario 12: Repeating signup or calling linking service repeatedly is idempotent and does not duplicate transactions', async () => {
    const identityService = new CustomerIdentityService();

    // Call linking service again
    const linkResult = await identityService.linkProvisionalCustomersToUser(customerUserId, testMobile);
    expect(linkResult.linkedCount).toBe(0);
    expect(linkResult.alreadyLinkedCount).toBe(2);

    // Verify transaction count in DB
    const creditsCount = await CreditEntry.countDocuments({ shopCustomerId: provisionalShopCustomerId1 });
    expect(creditsCount).toBe(1);

    const paymentsCount = await Payment.countDocuments({ shopCustomerId: provisionalShopCustomerId1 });
    expect(paymentsCount).toBe(1);
  });

  // Scenario 13: Two concurrent requests cannot create duplicate identities
  it('Scenario 13: Concurrent customer creation requests for the same shop and mobile cannot create duplicates', async () => {
    const concurrentPhone = '9840066666';

    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/api/v1/shops/${shop1Id}/customers`)
        .set('Authorization', `Bearer ${owner1Token}`)
        .send({ phone: concurrentPhone, name: 'Concurrent Test 1' }),
      request(app)
        .post(`/api/v1/shops/${shop1Id}/customers`)
        .set('Authorization', `Bearer ${owner1Token}`)
        .send({ phone: concurrentPhone, name: 'Concurrent Test 2' }),
    ]);

    // Exactly one must succeed (201) and one must be rejected (409)
    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const count = await ShopCustomer.countDocuments({ shopId: shop1Id, customerPhone: '+919840066666' });
    expect(count).toBe(1);
  });

  // Scenario 14: An unverified number cannot claim an existing customer's records
  it('Scenario 14: Direct linking without verified session is prevented; unverified identity cannot claim records', async () => {
    const identityService = new CustomerIdentityService();
    const fakeUserId = new mongoose.Types.ObjectId().toString();

    // Non-existent user
    await expect(
      identityService.linkProvisionalCustomersToUser(fakeUserId, '+919840066666')
    ).rejects.toThrow();

    // Mismatched phone security violation
    await expect(
      identityService.linkProvisionalCustomersToUser(customerUserId, '+919840011111')
    ).rejects.toThrow(/Security violation/);
  });

  // Scenario 15: Two different mobile numbers cannot access each other's records
  it('Scenario 15: Two different mobile numbers cannot access each other statements or ledger', async () => {
    // Create another user
    const otherUser = await User.create({
      mobile: '+919840099991',
      name: 'Intruder User',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    const otherToken = signAccessToken({
      userId: otherUser._id.toString(),
      mobile: otherUser.mobile,
      roles: otherUser.roles,
      tokenVersion: 0,
    });

    // Attempt to access ShopCustomer 1 statement
    const res = await request(app)
      .get(`/api/v1/customer/shops/${provisionalShopCustomerId1}/statement`)
      .set('Authorization', `Bearer ${otherToken}`);

    expect(res.status).toBe(404);
  });

  // Scenario 16: An ambiguous duplicate identity is not automatically merged
  it('Scenario 16: An ambiguous duplicate identity claimed by another user is flagged and NOT automatically merged', async () => {
    const identityService = new CustomerIdentityService();

    // Create User X and User Y
    const userX = await User.create({
      mobile: '+919840077771',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    const userY = await User.create({
      mobile: '+919840077772',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });

    // Ambiguous record: Phone is User Y's mobile, but customerId was manually/erroneously set to User X!
    const ambiguousSc = await ShopCustomer.create({
      shopId: new mongoose.Types.ObjectId(shop1Id),
      customerId: userX._id,
      customerPhone: userY.mobile,
      customerName: 'Ambiguous Customer',
      linkingStatus: 'PROVISIONAL',
      status: 'ACTIVE',
    });

    // When User Y tries to link their records
    const result = await identityService.linkProvisionalCustomersToUser(userY._id.toString(), userY.mobile);

    expect(result.ambiguousCount).toBe(1);
    expect(result.ambiguousIds).toContain(ambiguousSc._id.toString());
    expect(result.linkedCount).toBe(0);

    // Verify record was NOT overwritten to User Y
    const checkSc = await ShopCustomer.findById(ambiguousSc._id);
    expect(checkSc?.customerId?.toString()).toBe(userX._id.toString());
  });

  // Scenario 17: Existing registered customers continue to work
  it('Scenario 17: Adding an already registered customer directly associates in LINKED state', async () => {
    // Register customer beforehand
    const registeredCust = await User.create({
      mobile: '+919840088888',
      name: 'Pre-registered Priya',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });

    const res = await request(app)
      .post(`/api/v1/shops/${shop1Id}/customers`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({
        phone: '9840088888',
        name: 'Priya',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.linkingStatus).toBe('LINKED');
    expect(res.body.data.customerId).toBe(registeredCust._id.toString());
    expect(res.body.data.invitationStatus).toBe('REGISTERED');
  });

  // Scenario 18: Existing payment and credit APIs remain compatible
  it('Scenario 18: Existing payment and credit APIs remain completely compatible throughout customer lifecycle', async () => {
    // Record additional credit after linking
    const resCredit = await request(app)
      .post(`/api/v1/shops/${shop1Id}/credits`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({
        shopCustomerId: provisionalShopCustomerId1,
        amountMinor: 5000,
        description: 'Post-linking item',
      });

    expect(resCredit.status).toBe(201);
    expect(resCredit.body.data.balance.outstandingBalanceMinor).toBe(30000); // 25000 + 5000

    // Settle balance fully with payment
    const resPay = await request(app)
      .post(`/api/v1/shops/${shop1Id}/payments`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({
        shopCustomerId: provisionalShopCustomerId1,
        amountMinor: 30000,
        paymentMethod: 'UPI',
      });

    expect(resPay.status).toBe(201);
    expect(resPay.body.data.balance.outstandingBalanceMinor).toBe(0); // Fully settled!
    expect(resPay.body.data.balance.outstandingBalanceRupees).toBe(0);

    // Verify Customer statement reflects zero balance and all 3 credits/payments
    const resStmt = await request(app)
      .get(`/api/v1/customer/shops/${provisionalShopCustomerId1}/statement`)
      .set('Authorization', `Bearer ${customerUserToken}`);

    expect(resStmt.status).toBe(200);
    expect(resStmt.body.data.balance.outstandingBalanceMinor).toBe(0);
    expect(resStmt.body.data.credits).toHaveLength(2);
    expect(resStmt.body.data.payments).toHaveLength(2);
  });

  // Scenario 19: Identity reconciliation utility accurately identifies states in dry-run mode
  it('Scenario 19: Identity reconciliation utility accurately identifies states in dry-run mode without modifying data', async () => {
    // Run dry-run
    const reportDry = await runReconciliation({ dryRun: true });
    expect(reportDry.isDryRun).toBe(true);
    expect(reportDry.totalShopCustomers).toBeGreaterThan(0);
    expect(reportDry.ambiguousConflictCount).toBeGreaterThanOrEqual(1); // from Scenario 16

    // Run apply
    const reportApply = await runReconciliation({ dryRun: false, systemActorId: shopOwner1._id.toString() });
    expect(reportApply.isDryRun).toBe(false);
  });
});
