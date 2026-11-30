import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import { envConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { ShopCustomer } from '../src/models/ShopCustomer';
import { CreditEntry } from '../src/models/CreditEntry';
import { AuditLog } from '../src/models/AuditLog';
import { signAccessToken } from '../src/utils/security';

const TEST_DB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/hisaab_test_rbac';

describe('Hitasoft Super Admin: Roles & RBAC Integration Suite', () => {
  let app: any;

  // 1. Super Admin Account
  let superAdminUser: any;
  let superAdminToken: string;

  // 2. Operations Admin Account
  let opsAdminUser: any;
  let opsAdminToken: string;

  // 3. Support Agent Account
  let supportAgentUser: any;
  let supportAgentToken: string;

  // 4. Compliance Auditor Account
  let auditorUser: any;
  let auditorToken: string;

  // 5. Test Merchant, Shop, Customer & Transaction
  let testShop: any;
  let testCustomer: any;
  let testCreditEntry: any;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_DB_URI);
    app = createApp(envConfig);

    await User.deleteMany({});
    await Shop.deleteMany({});
    await ShopCustomer.deleteMany({});
    await CreditEntry.deleteMany({});
    await AuditLog.deleteMany({});

    // 1. Seed Super Admin
    superAdminUser = await User.create({
      mobile: '+919999900001',
      name: 'Hitasoft Super Administrator',
      roles: ['ADMIN'],
      adminRole: 'SUPER_ADMIN',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    superAdminToken = signAccessToken({
      userId: superAdminUser._id.toString(),
      mobile: superAdminUser.mobile,
      roles: superAdminUser.roles,
      tokenVersion: 0,
    });

    // 2. Seed Operations Admin
    opsAdminUser = await User.create({
      mobile: '+919999900002',
      name: 'Prakash Operations Lead',
      roles: ['ADMIN'],
      adminRole: 'ADMIN',
      adminDepartment: 'Platform Operations',
      adminTitle: 'Operations Manager',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    opsAdminToken = signAccessToken({
      userId: opsAdminUser._id.toString(),
      mobile: opsAdminUser.mobile,
      roles: opsAdminUser.roles,
      tokenVersion: 0,
    });

    // 3. Seed Support Agent
    supportAgentUser = await User.create({
      mobile: '+919999900003',
      name: 'Anitha Support Specialist',
      roles: ['ADMIN'],
      adminRole: 'SUPPORT_AGENT',
      adminDepartment: 'Customer Care',
      adminTitle: 'Senior Support Agent',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    supportAgentToken = signAccessToken({
      userId: supportAgentUser._id.toString(),
      mobile: supportAgentUser.mobile,
      roles: supportAgentUser.roles,
      tokenVersion: 0,
    });

    // 4. Seed Auditor
    auditorUser = await User.create({
      mobile: '+919999900004',
      name: 'Meenakshi Auditor',
      roles: ['ADMIN'],
      adminRole: 'AUDITOR',
      adminDepartment: 'Financial Compliance',
      adminTitle: 'Statutory Auditor',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    auditorToken = signAccessToken({
      userId: auditorUser._id.toString(),
      mobile: auditorUser.mobile,
      roles: auditorUser.roles,
      tokenVersion: 0,
    });

    // 5. Seed Test Business Domain
    const merchantUser = await User.create({
      mobile: '+919777700020',
      name: 'Balaji Stores Merchant',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });

    testShop = await Shop.create({
      ownerId: merchantUser._id,
      name: 'Balaji Super Stores',
      category: 'General Kirana',
      phone: '+919777700020',
      status: 'ACTIVE',
    });

    testCustomer = await ShopCustomer.create({
      shopId: testShop._id,
      customerName: 'Karthik Subramanian',
      customerPhone: '+919666600021',
      status: 'ACTIVE',
    });

    testCreditEntry = await CreditEntry.create({
      shopId: testShop._id,
      shopCustomerId: testCustomer._id,
      amountMinor: 50000,
      currency: 'INR',
      description: 'Monthly grocery bill',
      status: 'FINALIZED',
      effectiveDate: new Date(),
      createdBy: merchantUser._id,
    });
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('1. RBAC Overview & Taxonomy Catalog', () => {
    it('retrieves RBAC dashboard overview with role distribution and categories', async () => {
      const res = await request(app)
        .get('/api/v1/admin/rbac/overview')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.totalAdmins).toBe(4);
      expect(data.superAdminsCount).toBe(1);
      expect(data.adminsCount).toBe(1);
      expect(data.supportAgentsCount).toBe(1);
      expect(data.auditorsCount).toBe(1);
      expect(data.activeAdminsCount).toBe(4);
      expect(data.rolesMatrix).toBeInstanceOf(Array);
      expect(data.rolesMatrix.length).toBe(4);
      expect(data.categories).toBeInstanceOf(Array);
      expect(data.categories.length).toBeGreaterThanOrEqual(10);
    });

    it('allows an Operations Admin to view the RBAC overview', async () => {
      const res = await request(app)
        .get('/api/v1/admin/rbac/overview')
        .set('Authorization', `Bearer ${opsAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('2. Administrators Directory & Search', () => {
    it('lists all administrators with role and department information', async () => {
      const res = await request(app)
        .get('/api/v1/admin/admins')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(4);

      const superAdmin = res.body.data.find((a: any) => a.adminRole === 'SUPER_ADMIN');
      expect(superAdmin).toBeDefined();
      expect(superAdmin.name).toBe('Hitasoft Super Administrator');
      expect(superAdmin.effectivePermissionsCount).toBeGreaterThan(20);
    });

    it('filters administrators by role', async () => {
      const res = await request(app)
        .get('/api/v1/admin/admins?role=SUPPORT_AGENT')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].name).toBe('Anitha Support Specialist');
      expect(res.body.data[0].adminRole).toBe('SUPPORT_AGENT');
    });

    it('filters administrators by search keyword across name, department, and phone', async () => {
      const res = await request(app)
        .get('/api/v1/admin/admins?search=Compliance')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].name).toBe('Meenakshi Auditor');
    });
  });

  describe('3. Provisioning Administrators & Super Admin Authority', () => {
    it('allows a Super Admin to provision a new administrator with audit justification', async () => {
      const res = await request(app)
        .post('/api/v1/admin/admins')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Vikram Sundaram',
          mobile: '9840011223',
          email: 'vikram.s@hitasoft.com',
          adminRole: 'ADMIN',
          department: 'Security & Risk',
          title: 'Senior Risk Analyst',
          mfaEnforced: true,
          reason: 'Authorized hiring for internal security risk auditing team',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Vikram Sundaram');
      expect(res.body.data.mobile).toBe('+919840011223');
      expect(res.body.data.adminRole).toBe('ADMIN');
      expect(res.body.data.mfaEnforced).toBe(true);

      // Verify audit log
      const audit = await AuditLog.findOne({
        action: 'ADMIN_USER_PROVISIONED',
        entityId: res.body.data.id,
      });
      expect(audit).toBeDefined();
      expect(audit?.reason).toBe('Authorized hiring for internal security risk auditing team');
    });

    it('prohibits non-Super Admins from provisioning administrators', async () => {
      const res = await request(app)
        .post('/api/v1/admin/admins')
        .set('Authorization', `Bearer ${opsAdminToken}`)
        .send({
          name: 'Rogue Admin Attempt',
          mobile: '9840099887',
          adminRole: 'ADMIN',
          reason: 'Unauthorized attempt',
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('SUPER_ADMIN_REQUIRED');
    });

    it('rejects provisioning when mandatory justification reason is missing', async () => {
      const res = await request(app)
        .post('/api/v1/admin/admins')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Missing Reason Admin',
          mobile: '9840055443',
          adminRole: 'SUPPORT_AGENT',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('CREATE_ADMIN_FAILED');
    });
  });

  describe('4. Granular RBAC Permission Enforcement', () => {
    it('allows Support Agent to view store information and transactions', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/shops/${testShop._id}/transactions`)
        .set('Authorization', `Bearer ${supportAgentToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('strictly prohibits Support Agent from executing transaction corrections', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/shops/${testShop._id}/transactions/${testCreditEntry._id}/correct`)
        .set('Authorization', `Bearer ${supportAgentToken}`)
        .send({
          type: 'CREDIT',
          newAmountMinor: 40000,
          reason: 'Unauthorized correction attempt by support agent',
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN_PERMISSION');
      expect(res.body.error.message).toContain('transactions:correct');
    });

    it('strictly prohibits Auditor from suspending user accounts', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/users/${testCustomer._id}/status`)
        .set('Authorization', `Bearer ${auditorToken}`)
        .send({
          status: 'SUSPENDED',
          reason: 'Auditor trying to suspend user account',
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN_PERMISSION');
      expect(res.body.error.message).toContain('users:suspend');
    });

    it('allows Operations Admin with transactions:correct to execute atomic ledger corrections', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/shops/${testShop._id}/transactions/${testCreditEntry._id}/correct`)
        .set('Authorization', `Bearer ${opsAdminToken}`)
        .send({
          type: 'CREDIT',
          newAmountMinor: 42000,
          reason: 'Authorized correction by operations manager',
          description: 'Billing error adjusted',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.adjustment.amountMinor).toBe(42000);
    });
  });

  describe('5. Updating Admin Roles & Custom Permissions', () => {
    it('allows Super Admin to elevate Support Agent to Operations Admin', async () => {
      const res = await request(app)
        .put(`/api/v1/admin/admins/${supportAgentUser._id}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          adminRole: 'ADMIN',
          department: 'Advanced Operations',
          title: 'Promoted Operations Associate',
          reason: 'Performance promotion approved by executive management',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.adminRole).toBe('ADMIN');
      expect(res.body.data.department).toBe('Advanced Operations');

      // Verify audit log entry
      const audit = await AuditLog.findOne({
        action: 'ADMIN_ROLE_ASSIGNED',
        entityId: supportAgentUser._id,
      });
      expect(audit).toBeDefined();
    });

    it('enforces safety guardrail: Super Admin cannot revoke their own Super Admin role', async () => {
      const res = await request(app)
        .put(`/api/v1/admin/admins/${superAdminUser._id}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          adminRole: 'SUPPORT_AGENT',
          reason: 'Accidental self-downgrade',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('cannot revoke your own Super Administrator authority');
    });
  });

  describe('6. Revoking Administrator Access', () => {
    let tempAdmin: any;
    let tempToken: string;

    beforeAll(async () => {
      tempAdmin = await User.create({
        mobile: '+919888800099',
        name: 'Temporary Staff Member',
        roles: ['ADMIN'],
        adminRole: 'AUDITOR',
        status: 'ACTIVE',
        tokenVersion: 0,
      });
      tempToken = signAccessToken({
        userId: tempAdmin._id.toString(),
        mobile: tempAdmin.mobile,
        roles: tempAdmin.roles,
        tokenVersion: 0,
      });
    });

    it('enforces safety guardrail: Super Admin cannot revoke their own admin access', async () => {
      const res = await request(app)
        .delete(`/api/v1/admin/admins/${superAdminUser._id}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ reason: 'Self revocation' });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('cannot revoke your own administrative access');
    });

    it('revokes administrative privileges and invalidates active sessions', async () => {
      const res = await request(app)
        .delete(`/api/v1/admin/admins/${tempAdmin._id}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ reason: 'Contract period completed' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify user model no longer has ADMIN role
      const freshUser = await User.findById(tempAdmin._id);
      expect(freshUser?.roles).not.toContain('ADMIN');
      expect(freshUser?.adminRole).toBeUndefined();

      // Subsequent request using old token must be rejected
      const attemptRes = await request(app)
        .get('/api/v1/admin/admins')
        .set('Authorization', `Bearer ${tempToken}`);

      // Session revoked because tokenVersion was incremented
      expect([401, 403]).toContain(attemptRes.status);
    });
  });
});
