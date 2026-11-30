import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { OtpChallenge } from '../src/models/OtpChallenge';
import { RefreshToken } from '../src/models/RefreshToken';
import { migrateUserRolesAndModes } from '../src/services/userMigration.service';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3004,
  corsOrigins: ['http://allowed-origin.com'],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_role_arch_test',
  jwtSecret: 'test_jwt_secret_at_least_32_characters_long_for_security',
  jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

describe('Phase 1: Role-Based Account Architecture', () => {
  beforeAll(async () => {
    await mongoose.connect(testConfig.mongodbUri);
    await User.deleteMany({});
    await Shop.deleteMany({});
    await OtpChallenge.deleteMany({});
    await RefreshToken.deleteMany({});
  });

  afterAll(async () => {
    await User.deleteMany({});
    await Shop.deleteMany({});
    await OtpChallenge.deleteMany({});
    await RefreshToken.deleteMany({});
    await mongoose.disconnect();
  });

  const customerMobile = '9876500001';
  const normalizedCustomerMobile = '+919876500001';
  let customerDevOtp = '';
  let customerToken = '';
  let customerUserId = '';

  // 1. Initial OTP signup creates default CUSTOMER account
  it('Creates a new user with CUSTOMER role, accountType: CUSTOMER, activeMode: CUSTOMER, and isOnboarded: false', async () => {
    const otpRes = await request(app)
      .post('/api/v1/auth/request-otp')
      .send({ mobile: customerMobile });
    expect(otpRes.status).toBe(200);
    customerDevOtp = otpRes.body.data._devOtp;

    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: customerMobile, otp: customerDevOtp });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    const user = verifyRes.body.data.user;

    expect(user.mobile).toBe(normalizedCustomerMobile);
    expect(user.roles).toEqual(['CUSTOMER']);
    expect(user.accountType).toBe('CUSTOMER');
    expect(user.activeMode).toBe('CUSTOMER');
    expect(user.isOnboarded).toBe(false);

    customerToken = verifyRes.body.data.tokens.accessToken;
    customerUserId = user.id;

    // Verify GET /me
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.accountType).toBe('CUSTOMER');
    expect(meRes.body.data.activeMode).toBe('CUSTOMER');
    expect(meRes.body.data.roles).toContain('CUSTOMER');
  });

  // 2. Authorization middleware for customer mode
  it('Permits access to customer-mode route and rejects shop-owner-only route for pure customer', async () => {
    const custModeRes = await request(app)
      .get('/api/v1/auth/test/customer-mode')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(custModeRes.status).toBe(200);
    expect(custModeRes.body.message).toContain('Customer mode access granted');

    const shopOwnerRes = await request(app)
      .get('/api/v1/auth/test/shop-owner-only')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(shopOwnerRes.status).toBe(403);
    expect(shopOwnerRes.body.error.code).toBe('FORBIDDEN');
  });

  // 3. Customer cannot switch to SHOP_OWNER mode without holding role
  it('Rejects mode switch to SHOP_OWNER when user does not possess SHOP_OWNER role', async () => {
    const switchRes = await request(app)
      .post('/api/v1/auth/switch-mode')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ mode: 'SHOP_OWNER' });

    expect(switchRes.status).toBe(403);
    expect(switchRes.body.success).toBe(false);
    expect(switchRes.body.error.code).toBe('ROLE_REQUIRED');
  });

  // 4. Secure role upgrade to SHOP_OWNER modifies the same user account (no duplicates)
  let upgradedToken = '';
  it('Upgrades existing customer to SHOP_OWNER retaining CUSTOMER access without creating duplicate account', async () => {
    const upgradeRes = await request(app)
      .post('/api/v1/auth/upgrade-to-shop-owner')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        name: 'Sunil Retailer',
        shopName: 'Sunil Provision Store',
      });

    expect(upgradeRes.status).toBe(200);
    expect(upgradeRes.body.success).toBe(true);

    const upgradedUser = upgradeRes.body.data.user;
    expect(upgradedUser.id).toBe(customerUserId); // Same account ID preserved
    expect(upgradedUser.name).toBe('Sunil Retailer');
    expect(upgradedUser.accountType).toBe('SHOP_OWNER');
    expect(upgradedUser.activeMode).toBe('SHOP_OWNER');
    expect(upgradedUser.isOnboarded).toBe(true);

    // Rule: Must retain CUSTOMER role AND have SHOP_OWNER role
    expect(upgradedUser.roles).toContain('CUSTOMER');
    expect(upgradedUser.roles).toContain('SHOP_OWNER');

    // Primary shop created and linked
    expect(upgradedUser.primaryShopId).toBeDefined();
    expect(upgradeRes.body.data.shop).toBeDefined();
    expect(upgradeRes.body.data.shop.name).toBe('Sunil Provision Store');

    upgradedToken = upgradeRes.body.data.tokens.accessToken;

    // Verify database state: exactly ONE user with this mobile number
    const count = await User.countDocuments({ mobile: normalizedCustomerMobile });
    expect(count).toBe(1);

    // Verify GET /me returns upgraded state
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${upgradedToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.roles).toContain('CUSTOMER');
    expect(meRes.body.data.roles).toContain('SHOP_OWNER');
    expect(meRes.body.data.accountType).toBe('SHOP_OWNER');
    expect(meRes.body.data.activeMode).toBe('SHOP_OWNER');
    expect(meRes.body.data.isOnboarded).toBe(true);
  });

  // 5. Upgraded user can access both shop-owner and customer routes
  it('Allows upgraded SHOP_OWNER to access shop owner routes and retain CUSTOMER access', async () => {
    const shopOwnerRes = await request(app)
      .get('/api/v1/auth/test/shop-owner-only')
      .set('Authorization', `Bearer ${upgradedToken}`);
    expect(shopOwnerRes.status).toBe(200);
    expect(shopOwnerRes.body.message).toBe('Shop owner access granted');

    const customerRes = await request(app)
      .get('/api/v1/auth/test/customer-only')
      .set('Authorization', `Bearer ${upgradedToken}`);
    expect(customerRes.status).toBe(200);
    expect(customerRes.body.message).toBe('Customer access granted');

    const shopOwnerModeRes = await request(app)
      .get('/api/v1/auth/test/shop-owner-mode')
      .set('Authorization', `Bearer ${upgradedToken}`);
    expect(shopOwnerModeRes.status).toBe(200);
  });

  // 6. Mode switching for SHOP_OWNER
  it('Allows SHOP_OWNER to switch activeMode between CUSTOMER and SHOP_OWNER', async () => {
    // Switch to CUSTOMER mode
    const toCustRes = await request(app)
      .post('/api/v1/auth/switch-mode')
      .set('Authorization', `Bearer ${upgradedToken}`)
      .send({ mode: 'CUSTOMER' });

    expect(toCustRes.status).toBe(200);
    expect(toCustRes.body.data.user.activeMode).toBe('CUSTOMER');
    const custModeToken = toCustRes.body.data.tokens.accessToken;

    // Check mode enforcement
    const checkCustMode = await request(app)
      .get('/api/v1/auth/test/customer-mode')
      .set('Authorization', `Bearer ${custModeToken}`);
    expect(checkCustMode.status).toBe(200);

    const checkShopModeFail = await request(app)
      .get('/api/v1/auth/test/shop-owner-mode')
      .set('Authorization', `Bearer ${custModeToken}`);
    expect(checkShopModeFail.status).toBe(403);
    expect(checkShopModeFail.body.error.code).toBe('MODE_MISMATCH');

    // Switch back to SHOP_OWNER mode
    const toShopRes = await request(app)
      .post('/api/v1/auth/switch-mode')
      .set('Authorization', `Bearer ${custModeToken}`)
      .send({ mode: 'SHOP_OWNER' });

    expect(toShopRes.status).toBe(200);
    expect(toShopRes.body.data.user.activeMode).toBe('SHOP_OWNER');
    const restoredShopToken = toShopRes.body.data.tokens.accessToken;

    const checkShopModeSuccess = await request(app)
      .get('/api/v1/auth/test/shop-owner-mode')
      .set('Authorization', `Bearer ${restoredShopToken}`);
    expect(checkShopModeSuccess.status).toBe(200);
  });

  // 7. Safe migration of legacy users
  it('Safely reconciles legacy users missing CUSTOMER role, accountType, or activeMode', async () => {
    const legacyMobile = '+919876599999';
    // Insert a raw legacy user directly into MongoDB without pre-save hooks
    await User.collection.insertOne({
      mobile: legacyMobile,
      name: 'Legacy Merchant',
      roles: ['SHOP_OWNER'], // Legacy record without CUSTOMER
      status: 'ACTIVE',
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Run migration utility
    await migrateUserRolesAndModes();

    const migrated = await User.findOne({ mobile: legacyMobile });
    expect(migrated).toBeDefined();
    // Rule: Every account must retain CUSTOMER access
    expect(migrated!.roles).toContain('CUSTOMER');
    expect(migrated!.roles).toContain('SHOP_OWNER');
    expect(migrated!.accountType).toBe('SHOP_OWNER');
    expect(migrated!.activeMode).toBe('SHOP_OWNER');
    expect(migrated!.isOnboarded).toBe(true);
  });

  // 8. Complete onboarding endpoint
  it('Completes onboarding flow via POST /api/v1/auth/complete-onboarding', async () => {
    const newMobile = '9876588888';
    const otpRes = await request(app).post('/api/v1/auth/request-otp').send({ mobile: newMobile });
    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: newMobile, otp: otpRes.body.data._devOtp });
    const token = verifyRes.body.data.tokens.accessToken;
    expect(verifyRes.body.data.user.isOnboarded).toBe(false);

    const onboardRes = await request(app)
      .post('/api/v1/auth/complete-onboarding')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Fresh User' });

    expect(onboardRes.status).toBe(200);
    expect(onboardRes.body.data.user.isOnboarded).toBe(true);
    expect(onboardRes.body.data.user.name).toBe('Fresh User');
  });

  // 9. Phase 2: First-time account selection as CUSTOMER
  it('Phase 2: First-time account selection as CUSTOMER grants CUSTOMER role only and completes onboarding', async () => {
    const custSignupMobile = '9876577771';
    const otpRes = await request(app).post('/api/v1/auth/request-otp').send({ mobile: custSignupMobile });
    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: custSignupMobile, otp: otpRes.body.data._devOtp });

    const token = verifyRes.body.data.tokens.accessToken;
    expect(verifyRes.body.data.user.isOnboarded).toBe(false);

    // Call first-time selection screen API
    const selectRes = await request(app)
      .post('/api/v1/auth/select-account-type')
      .set('Authorization', `Bearer ${token}`)
      .send({
        accountType: 'CUSTOMER',
        name: 'Aarav Patel',
      });

    expect(selectRes.status).toBe(200);
    expect(selectRes.body.success).toBe(true);
    const user = selectRes.body.data.user;

    // Must grant CUSTOMER role only
    expect(user.roles).toEqual(['CUSTOMER']);
    expect(user.accountType).toBe('CUSTOMER');
    expect(user.activeMode).toBe('CUSTOMER');
    expect(user.isOnboarded).toBe(true);
    expect(user.name).toBe('Aarav Patel');
    expect(selectRes.body.data.tokens.accessToken).toBeDefined();

    // Verify GET /me
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${selectRes.body.data.tokens.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.isOnboarded).toBe(true);
    expect(meRes.body.data.accountType).toBe('CUSTOMER');
    expect(meRes.body.data.roles).toEqual(['CUSTOMER']);
  });

  // 10. Phase 2: First-time account selection as SHOP_OWNER
  it('Phase 2: First-time account selection as SHOP_OWNER grants both CUSTOMER and SHOP_OWNER roles and completes onboarding', async () => {
    const merchantSignupMobile = '9876577772';
    const otpRes = await request(app).post('/api/v1/auth/request-otp').send({ mobile: merchantSignupMobile });
    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: merchantSignupMobile, otp: otpRes.body.data._devOtp });

    const token = verifyRes.body.data.tokens.accessToken;
    expect(verifyRes.body.data.user.isOnboarded).toBe(false);

    // Call first-time selection screen API selecting SHOP_OWNER
    const selectRes = await request(app)
      .post('/api/v1/auth/select-account-type')
      .set('Authorization', `Bearer ${token}`)
      .send({
        accountType: 'SHOP_OWNER',
        name: 'Kiran Store Owner',
        shopName: 'Kiran Super Mart',
      });

    expect(selectRes.status).toBe(200);
    expect(selectRes.body.success).toBe(true);
    const user = selectRes.body.data.user;

    // Must grant both CUSTOMER and SHOP_OWNER roles
    expect(user.roles).toContain('CUSTOMER');
    expect(user.roles).toContain('SHOP_OWNER');
    expect(user.accountType).toBe('SHOP_OWNER');
    expect(user.activeMode).toBe('SHOP_OWNER');
    expect(user.isOnboarded).toBe(true);
    expect(user.primaryShopId).toBeDefined();
    expect(selectRes.body.data.shop).toBeDefined();
    expect(selectRes.body.data.shop.name).toBe('Kiran Super Mart');

    // Verify GET /me reflects onboarded state with both roles
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${selectRes.body.data.tokens.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.isOnboarded).toBe(true);
    expect(meRes.body.data.accountType).toBe('SHOP_OWNER');
    expect(meRes.body.data.roles).toContain('CUSTOMER');
    expect(meRes.body.data.roles).toContain('SHOP_OWNER');
  });

  // 11. Phase 2: Rejects invalid account type selection
  it('Phase 2: Rejects invalid account type payloads', async () => {
    const invalidMobile = '9876577773';
    const otpRes = await request(app).post('/api/v1/auth/request-otp').send({ mobile: invalidMobile });
    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: invalidMobile, otp: otpRes.body.data._devOtp });

    const token = verifyRes.body.data.tokens.accessToken;

    const res = await request(app)
      .post('/api/v1/auth/select-account-type')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountType: 'INVALID_TYPE' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_ACCOUNT_TYPE');
  });

  // 12. Phase 3: Customer Route & API Protection
  it('Phase 3: Customer cannot create shops or access merchant routes (enforced backend authorization)', async () => {
    // 1. Create pure customer
    const custPhone = '9876566601';
    const otpRes = await request(app).post('/api/v1/auth/request-otp').send({ mobile: custPhone });
    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: custPhone, otp: otpRes.body.data._devOtp });
    const custToken = verifyRes.body.data.tokens.accessToken;

    // Select CUSTOMER
    await request(app)
      .post('/api/v1/auth/select-account-type')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ accountType: 'CUSTOMER' });

    // Fetch fresh customer token after selection
    const loginOtp = await request(app).post('/api/v1/auth/request-otp').send({ mobile: custPhone });
    const loginVerify = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: custPhone, otp: loginOtp.body.data._devOtp });
    const activeCustomerToken = loginVerify.body.data.tokens.accessToken;

    // A. Customer cannot create a shop (POST /api/v1/shops)
    const createShopRes = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${activeCustomerToken}`)
      .send({ name: 'Illegal Customer Shop' });
    expect(createShopRes.status).toBe(403);
    expect(createShopRes.body.error.code).toBe('FORBIDDEN');

    // B. Customer cannot list merchant shops (GET /api/v1/shops)
    const listShopsRes = await request(app)
      .get('/api/v1/shops')
      .set('Authorization', `Bearer ${activeCustomerToken}`);
    expect(listShopsRes.status).toBe(403);
    expect(listShopsRes.body.error.code).toBe('FORBIDDEN');

    // C. Customer cannot access shop owner dashboard (GET /api/v1/shops/:shopId/dashboard)
    const fakeShopId = new mongoose.Types.ObjectId().toString();
    const dashboardRes = await request(app)
      .get(`/api/v1/shops/${fakeShopId}/dashboard`)
      .set('Authorization', `Bearer ${activeCustomerToken}`);
    expect(dashboardRes.status).toBe(403);
    expect(dashboardRes.body.error.code).toBe('FORBIDDEN');

    // D. Customer cannot manage shop customers (POST /api/v1/shops/:shopId/customers)
    const addCustRes = await request(app)
      .post(`/api/v1/shops/${fakeShopId}/customers`)
      .set('Authorization', `Bearer ${activeCustomerToken}`)
      .send({ phone: '9876543210', name: 'Someone' });
    expect(addCustRes.status).toBe(403);
    expect(addCustRes.body.error.code).toBe('FORBIDDEN');

    // E. Customer cannot record credits (POST /api/v1/shops/:shopId/credits)
    const creditRes = await request(app)
      .post(`/api/v1/shops/${fakeShopId}/credits`)
      .set('Authorization', `Bearer ${activeCustomerToken}`)
      .send({ amountMinor: 5000 });
    expect(creditRes.status).toBe(403);
    expect(creditRes.body.error.code).toBe('FORBIDDEN');

    // F. Customer cannot record payments / collections (POST /api/v1/shops/:shopId/payments)
    const paymentRes = await request(app)
      .post(`/api/v1/shops/${fakeShopId}/payments`)
      .set('Authorization', `Bearer ${activeCustomerToken}`)
      .send({ amountMinor: 2000 });
    expect(paymentRes.status).toBe(403);
    expect(paymentRes.body.error.code).toBe('FORBIDDEN');

    // G. Customer cannot create merchant invitations (POST /api/v1/shops/:shopId/invitations)
    const inviteRes = await request(app)
      .post(`/api/v1/shops/${fakeShopId}/invitations`)
      .set('Authorization', `Bearer ${activeCustomerToken}`)
      .send({ shopCustomerId: fakeShopId });
    expect(inviteRes.status).toBe(403);
    expect(inviteRes.body.error.code).toBe('FORBIDDEN');

    // H. Customer CAN access their own customer portal routes (GET /api/v1/customer/shops)
    const custShopsRes = await request(app)
      .get('/api/v1/customer/shops')
      .set('Authorization', `Bearer ${activeCustomerToken}`);
    expect(custShopsRes.status).toBe(200);
    expect(custShopsRes.body.success).toBe(true);
    expect(Array.isArray(custShopsRes.body.data.relationships)).toBe(true);
  });

  // 13. Phase 3: Dual-role Shop Owner retains access to both merchant and customer APIs
  it('Phase 3: Dual-role Shop Owner retains access to both merchant and customer APIs', async () => {
    // 1. Create shop owner
    const ownerPhone = '9876566602';
    const otpRes = await request(app).post('/api/v1/auth/request-otp').send({ mobile: ownerPhone });
    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: ownerPhone, otp: otpRes.body.data._devOtp });
    const token = verifyRes.body.data.tokens.accessToken;

    const selectRes = await request(app)
      .post('/api/v1/auth/select-account-type')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountType: 'SHOP_OWNER', storeName: 'Owner Super Market' });
    const ownerToken = selectRes.body.data.tokens.accessToken;
    const shopId = selectRes.body.data.shop?.id || selectRes.body.data.shop?._id || selectRes.body.data.user.primaryShopId;

    // A. Shop owner CAN list their shops
    const listRes = await request(app)
      .get('/api/v1/shops')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(1);

    // B. Shop owner CAN view shop dashboard
    const dashRes = await request(app)
      .get(`/api/v1/shops/${shopId}/dashboard`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.success).toBe(true);

    // C. Shop owner CAN ALSO view customer portal (/customer/shops)
    const custRes = await request(app)
      .get('/api/v1/customer/shops')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(custRes.status).toBe(200);
    expect(custRes.body.success).toBe(true);
  });

  // 14. Phase 5: Rejects unauthenticated and duplicate upgrade attempts
  it('Phase 5: Prevents duplicate upgrades and unauthorized upgrade requests', async () => {
    // A. Unauthenticated request rejected
    const unauthRes = await request(app)
      .post('/api/v1/auth/upgrade-to-shop-owner')
      .send({ shopName: 'Hacker Mart' });
    expect(unauthRes.status).toBe(401);

    // B. Duplicate upgrade on already upgraded account rejected
    const duplicateRes = await request(app)
      .post('/api/v1/auth/upgrade-to-shop-owner')
      .set('Authorization', `Bearer ${upgradedToken}`)
      .send({ shopName: 'Another Store' });
    expect([400, 409]).toContain(duplicateRes.status);
    expect(duplicateRes.body.error.code).toMatch(/ALREADY_UPGRADED|UPGRADE_FAILED/);
  });

  // 15. Phase 6: Role-based routing, deep-link backend protection, session expiry, and persistence
  it('Phase 6: Enforces deep-link route protection, handles session expiry, and validates active mode persistence', async () => {
    // A. Deep-link protection: pure customer cannot access shop-owner endpoints
    const pureCustPhone = '9876543291';
    const otpRes = await request(app).post('/api/v1/auth/request-otp').send({ mobile: pureCustPhone });
    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile: pureCustPhone, otp: otpRes.body.data._devOtp });
    const custTokens = verifyRes.body.data.tokens;

    // Customer selects CUSTOMER type
    const selectRes = await request(app)
      .post('/api/v1/auth/select-account-type')
      .set('Authorization', `Bearer ${custTokens.accessToken}`)
      .send({ accountType: 'CUSTOMER' });
    const activeCustToken = selectRes.body.data.tokens.accessToken;

    // Direct deep-link calls to Shop Owner routes MUST return 403
    const shopListDeepLink = await request(app)
      .get('/api/v1/shops')
      .set('Authorization', `Bearer ${activeCustToken}`);
    expect(shopListDeepLink.status).toBe(403);
    expect(shopListDeepLink.body.error.code).toBe('FORBIDDEN');

    // Customer CAN access Customer routes
    const custPortalDeepLink = await request(app)
      .get('/api/v1/customer/shops')
      .set('Authorization', `Bearer ${activeCustToken}`);
    expect(custPortalDeepLink.status).toBe(200);

    // B. Session handling & expiry: invalid/expired token returns 401
    const expiredRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.invalid.expired');
    expect(expiredRes.status).toBe(401);
    expect(['UNAUTHORIZED', 'TOKEN_EXPIRED']).toContain(expiredRes.body.error.code);

    // Token refresh with valid refreshToken succeeds
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: custTokens.refreshToken });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeDefined();
    expect(refreshRes.body.data.refreshToken).toBeDefined();

    // C. Mode persistence: backend returns authoritative activeMode
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshRes.body.data.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.activeMode).toBe('CUSTOMER');
    expect(meRes.body.data.roles).toEqual(['CUSTOMER']);
  });
});
