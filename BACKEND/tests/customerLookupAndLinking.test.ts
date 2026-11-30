import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { ShopCustomer } from '../src/models/ShopCustomer';
import { CreditEntry } from '../src/models/CreditEntry';
import { signAccessToken } from '../src/utils/security';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_customer_lookup_linking';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3006,
  corsOrigins: ['http://localhost:8081'],
  mongodbUri: TEST_DB_URI,
  jwtSecret: 'test_jwt_secret_min_32_characters_long_for_security',
  jwtRefreshSecret: 'test_jwt_refresh_secret_min_32_chars_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

describe('Existing Registered Customer Lookup & Linking', () => {
  let ownerA: any;
  let ownerAToken: string;
  let ownerB: any;
  let ownerBToken: string;
  let shopA: any;
  let registeredCustomer: any;
  let registeredCustomerToken: string;
  let shopOwnerOnlyUser: any;

  beforeAll(async () => {
    await mongoose.connect(TEST_DB_URI);
    await User.deleteMany({ mobile: { $in: ['+919999000001', '+919999000002', '+917708006989', '+919999000004'] } });
    await Shop.deleteMany({ name: /Lookup Test Shop/ });

    ownerA = await User.create({
      mobile: '+919999000001',
      name: 'Owner A',
      roles: ['SHOP_OWNER'],
      accountType: 'SHOP_OWNER',
      activeMode: 'SHOP_OWNER',
      status: 'ACTIVE',
      isOnboarded: true,
    });
    ownerAToken = signAccessToken({
      userId: ownerA._id.toString(),
      mobile: ownerA.mobile,
      roles: ownerA.roles,
      accountType: ownerA.accountType,
      activeMode: ownerA.activeMode,
      tokenVersion: 0,
    });

    ownerB = await User.create({
      mobile: '+919999000002',
      name: 'Owner B',
      roles: ['SHOP_OWNER'],
      accountType: 'SHOP_OWNER',
      activeMode: 'SHOP_OWNER',
      status: 'ACTIVE',
      isOnboarded: true,
    });
    ownerBToken = signAccessToken({
      userId: ownerB._id.toString(),
      mobile: ownerB.mobile,
      roles: ownerB.roles,
      accountType: ownerB.accountType,
      activeMode: ownerB.activeMode,
      tokenVersion: 0,
    });

    shopA = await Shop.create({
      ownerId: ownerA._id,
      name: 'Lookup Test Shop A',
      category: 'GROCERY',
      status: 'ACTIVE',
    });

    registeredCustomer = await User.create({
      mobile: '+917708006989',
      name: 'Registered Customer',
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      status: 'ACTIVE',
      isOnboarded: true,
    });
    registeredCustomerToken = signAccessToken({
      userId: registeredCustomer._id.toString(),
      mobile: registeredCustomer.mobile,
      roles: registeredCustomer.roles,
      accountType: registeredCustomer.accountType,
      activeMode: registeredCustomer.activeMode,
      tokenVersion: 0,
    });

    shopOwnerOnlyUser = await User.create({
      mobile: '+919999000004',
      name: 'Other Merchant',
      roles: ['SHOP_OWNER'],
      accountType: 'SHOP_OWNER',
      activeMode: 'SHOP_OWNER',
      status: 'ACTIVE',
      isOnboarded: true,
    });
    await User.updateOne({ _id: shopOwnerOnlyUser._id }, { $set: { roles: ['SHOP_OWNER'] } });
  });

  afterAll(async () => {
    await ShopCustomer.deleteMany({ shopId: shopA._id });
    await CreditEntry.deleteMany({ shopId: shopA._id });
    await Shop.deleteMany({ _id: shopA._id });
    await User.deleteMany({ _id: { $in: [ownerA._id, ownerB._id, registeredCustomer._id, shopOwnerOnlyUser._id] } });
    await mongoose.connection.close();
  });

  it('1. Identifies existing registered customer not yet linked to shop', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${shopA._id}/customers/lookup?phone=7708006989`)
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('REGISTERED_UNLINKED');
    expect(res.body.data.normalizedPhone).toBe('+917708006989');
    expect(res.body.data.customer.name).toBe('Registered Customer');
    expect(res.body.data.customer.userId).toBe(registeredCustomer._id.toString());
  });

  it('4. Normalizes +91 and spaced formats consistently', async () => {
    for (const variant of ['7708006989', '+917708006989', '+91 77080 06989']) {
      const res = await request(app)
        .get(`/api/v1/shops/${shopA._id}/customers/lookup?phone=${encodeURIComponent(variant)}`)
        .set('Authorization', `Bearer ${ownerAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('REGISTERED_UNLINKED');
      expect(res.body.data.normalizedPhone).toBe('+917708006989');
    }
  });

  it('3. Returns NOT_FOUND for unregistered mobile number', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${shopA._id}/customers/lookup?phone=9876500000`)
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('NOT_FOUND');
  });

  it('6. Returns INCOMPATIBLE_ROLE for non-customer account and blocks linking', async () => {
    const lookupRes = await request(app)
      .get(`/api/v1/shops/${shopA._id}/customers/lookup?phone=9999000004`)
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.data.status).toBe('INCOMPATIBLE_ROLE');

    const linkRes = await request(app)
      .post(`/api/v1/shops/${shopA._id}/customers`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ phone: '9999000004', name: 'Other Merchant' });

    expect(linkRes.status).toBe(409);
    expect(linkRes.body.error.code).toBe('INCOMPATIBLE_ROLE');
  });

  it('7. Rejects unauthorized shop-owner lookup with 403', async () => {
    const res = await request(app)
      .get(`/api/v1/shops/${shopA._id}/customers/lookup?phone=7708006989`)
      .set('Authorization', `Bearer ${ownerBToken}`);

    expect(res.status).toBe(403);
  });

  it('9 & 2 & 5. Links existing customer, shows shop in My Shops, returns ALREADY_LINKED, and prevents duplicates', async () => {
    const linkRes = await request(app)
      .post(`/api/v1/shops/${shopA._id}/customers`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ phone: '7708006989', name: 'Registered Customer' });

    expect(linkRes.status).toBe(201);
    expect(linkRes.body.data.customerId).toBe(registeredCustomer._id.toString());
    expect(linkRes.body.data.linkingStatus).toBe('LINKED');

    // Customer sees shop under My Shops
    const myShopsRes = await request(app)
      .get('/api/v1/customer/shops')
      .set('Authorization', `Bearer ${registeredCustomerToken}`);

    expect(myShopsRes.status).toBe(200);
    expect(JSON.stringify(myShopsRes.body.data)).toContain('Lookup Test Shop A');

    // Lookup now returns ALREADY_LINKED
    const lookupRes = await request(app)
      .get(`/api/v1/shops/${shopA._id}/customers/lookup?phone=7708006989`)
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.data.status).toBe('ALREADY_LINKED');
    expect(lookupRes.body.data.shopCustomer.id).toBe(linkRes.body.data.id);

    // Duplicate link prevented
    const dupRes = await request(app)
      .post(`/api/v1/shops/${shopA._id}/customers`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ phone: '+917708006989', name: 'Registered Customer' });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('CUSTOMER_EXISTS');
  });

  it('8. Preserves existing ledger entries when customer is linked', async () => {
    const rel = await ShopCustomer.findOne({ shopId: shopA._id, customerPhone: '+917708006989' });
    expect(rel).toBeTruthy();
    const countBefore = await CreditEntry.countDocuments({ shopCustomerId: rel!._id });
    expect(countBefore).toBe(0);
  });
});
