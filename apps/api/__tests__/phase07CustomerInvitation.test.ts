import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { envConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { ShopCustomer } from '../src/models/ShopCustomer';
import { ShopInvitation } from '../src/models/ShopInvitation';
import { CreditEntry } from '../src/models/CreditEntry';
import { Payment } from '../src/models/Payment';
import { signAccessToken } from '../src/utils/security';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_phase07';

describe('Phase 07: Customer Invitations and Portal Integration Tests', () => {
  let app: any;

  let ownerUser: any;
  let ownerToken: string;
  let otherOwnerUser: any;
  let otherOwnerToken: string;

  let customerUser: any;
  let customerToken: string;
  let unauthorizedCustomerUser: any;
  let unauthorizedCustomerToken: string;

  let testShop: any;
  let testCustomerRel: any;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_DB_URI);
    app = createApp(envConfig);

    await User.deleteMany({});
    await Shop.deleteMany({});
    await ShopCustomer.deleteMany({});
    await ShopInvitation.deleteMany({});
    await CreditEntry.deleteMany({});
    await Payment.deleteMany({});

    // Setup shop owner
    ownerUser = await User.create({
      mobile: '+919876543210',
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

    // Setup another shop owner (for unauthorized checks)
    otherOwnerUser = await User.create({
      mobile: '+919876543299',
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

    // Setup customer user (matching recipient phone)
    customerUser = await User.create({
      mobile: '+919988776655',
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

    // Setup another customer user (different phone)
    unauthorizedCustomerUser = await User.create({
      mobile: '+919123456789',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    unauthorizedCustomerToken = signAccessToken({
      userId: unauthorizedCustomerUser._id.toString(),
      mobile: unauthorizedCustomerUser.mobile,
      roles: unauthorizedCustomerUser.roles,
      tokenVersion: 0,
    });

    // Setup shop
    testShop = await Shop.create({
      ownerId: ownerUser._id,
      name: 'SuperMart Phase07',
      phone: '+919876543210',
      category: 'Grocery',
      status: 'ACTIVE',
    });

    // Setup shop customer relationship
    testCustomerRel = await ShopCustomer.create({
      shopId: testShop._id,
      customerPhone: '+919988776655',
      customerName: 'Aarav Sharma',
      invitationStatus: 'NONE',
      status: 'ACTIVE',
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  let plainInviteToken: string;
  let createdInviteId: string;

  it('1. Rejects invitation creation by an unauthorized shop owner', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${testShop._id}/invitations`)
      .set('Authorization', `Bearer ${otherOwnerToken}`)
      .send({ shopCustomerId: testCustomerRel._id.toString() });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('2. Creates a valid invitation with hashed token storage and audit entry', async () => {
    const res = await request(app)
      .post(`/api/v1/shops/${testShop._id}/invitations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ shopCustomerId: testCustomerRel._id.toString(), expiresInDays: 7 });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeDefined();
    expect(res.body.data.invitationUrl).toContain('/invite?token=');
    expect(res.body.data.recipientMobile).toBe('+919988776655');

    plainInviteToken = res.body.data.token;
    createdInviteId = res.body.data.id;

    // Verify token is hashed in DB, never stored plain
    const dbInvite = await ShopInvitation.findById(createdInviteId).select('+tokenHash');
    expect(dbInvite?.tokenHash).toBeDefined();
    expect(dbInvite?.tokenHash).not.toBe(plainInviteToken);
  });

  it('3. Inspects invitation publicly without revealing private ledger data', async () => {
    const res = await request(app).get(`/api/v1/invitations/${plainInviteToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.isValid).toBe(true);
    expect(res.body.data.shopName).toBe('SuperMart Phase07');
    expect(res.body.data.recipientMobileMasked).toBe('+9199****6655');
    // Financial data should NOT be present
    expect(res.body.data.outstandingBalanceMinor).toBeUndefined();
  });

  it('4. Rejects acceptance when authenticated phone does not match recipient', async () => {
    const res = await request(app)
      .post(`/api/v1/invitations/${plainInviteToken}/accept`)
      .set('Authorization', `Bearer ${unauthorizedCustomerToken}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toContain('This invitation was sent to');
  });

  it('5. Successfully accepts invitation with verified matching phone and links account', async () => {
    const res = await request(app)
      .post(`/api/v1/invitations/${plainInviteToken}/accept`)
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accepted).toBe(true);
    expect(res.body.data.shopId).toBe(testShop._id.toString());

    // Verify relationship is linked to customerUser._id
    const updatedRel = await ShopCustomer.findById(testCustomerRel._id);
    expect(updatedRel?.customerId?.toString()).toBe(customerUser._id.toString());
    expect(updatedRel?.invitationStatus).toBe('REGISTERED');
  });

  it('6. Rejects duplicate acceptance of an already accepted invitation', async () => {
    const res = await request(app)
      .post(`/api/v1/invitations/${plainInviteToken}/accept`)
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toContain('already been accepted');
  });

  it('7. Handles invitation revocation properly', async () => {
    // Create new invite for another customer
    const cust2 = await ShopCustomer.create({
      shopId: testShop._id,
      customerPhone: '+919988776644',
      customerName: 'Pooja Verma',
      status: 'ACTIVE',
    });

    const createRes = await request(app)
      .post(`/api/v1/shops/${testShop._id}/invitations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ shopCustomerId: cust2._id.toString() });

    const invite2Token = createRes.body.data.token;
    const invite2Id = createRes.body.data.id;

    // Revoke
    const revokeRes = await request(app)
      .post(`/api/v1/shops/${testShop._id}/invitations/${invite2Id}/revoke`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.status).toBe('REVOKED');

    // Attempt accept should fail
    const acceptRes = await request(app)
      .post(`/api/v1/invitations/${invite2Token}/accept`)
      .set('Authorization', `Bearer ${customerToken}`);

    expect(acceptRes.status).toBe(400);
    expect(acceptRes.body.error.message).toContain('revoked');
  });

  it('8. Customer views their linked shops with server balances (/api/v1/customer/shops)', async () => {
    // Record credit entry for testCustomerRel
    await CreditEntry.create({
      shopId: testShop._id,
      shopCustomerId: testCustomerRel._id,
      amountMinor: 35000, // ₹350.00
      currency: 'INR',
      description: 'Grocery supply',
      effectiveDate: new Date(),
      status: 'FINALIZED',
      createdBy: ownerUser._id,
    });

    const res = await request(app)
      .get('/api/v1/customer/shops')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.relationships.length).toBeGreaterThanOrEqual(1);
    const shopItem = res.body.data.relationships.find(
      (r: any) => r.shopCustomerId === testCustomerRel._id.toString()
    );
    expect(shopItem).toBeDefined();
    expect(shopItem.outstandingBalanceMinor).toBe(35000);
    expect(shopItem.outstandingBalanceRupees).toBe(350);
  });

  it('9. Customer views itemized statement with shop info (/api/v1/customer/shops/:id/statement)', async () => {
    const res = await request(app)
      .get(`/api/v1/customer/shops/${testCustomerRel._id}/statement`)
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.shop.name).toBe('SuperMart Phase07');
    expect(res.body.data.balance.outstandingBalanceMinor).toBe(35000);
    expect(res.body.data.credits.length).toBe(1);
  });

  it('10. Privacy check: Unauthorized customer cannot access another customer statement', async () => {
    const res = await request(app)
      .get(`/api/v1/customer/shops/${testCustomerRel._id}/statement`)
      .set('Authorization', `Bearer ${unauthorizedCustomerToken}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
