import request from 'supertest';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { createApp } from '../src/app';
import { envConfig } from '../src/config/env';
import { User } from '../src/models/User';
import { Feedback } from '../src/models/Feedback';
import { Notification } from '../src/models/Notification';
import { AuditLog } from '../src/models/AuditLog';
import { signAccessToken } from '../src/utils/security';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_test_feedback_suite';

describe('Feedback & Support Management System - Phase 2 Test Suite', () => {
  let app: any;

  let customerUser: any;
  let customerToken: string;

  let otherCustomerUser: any;
  let otherCustomerToken: string;

  let shopOwnerUser: any;
  let shopOwnerToken: string;

  let adminUser: any;
  let adminToken: string;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_DB_URI);
    app = createApp(envConfig);

    await User.deleteMany({});
    await Feedback.deleteMany({});
    await Notification.deleteMany({});
    await AuditLog.deleteMany({});

    // 1. Setup Customer User
    customerUser = await User.create({
      mobile: '+919876500001',
      name: 'Ramesh Customer',
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    customerToken = signAccessToken({
      userId: customerUser._id.toString(),
      mobile: customerUser.mobile,
      roles: customerUser.roles,
      tokenVersion: 0,
    });

    // 2. Setup Other Customer User
    otherCustomerUser = await User.create({
      mobile: '+919876500002',
      name: 'Suresh Second Customer',
      roles: ['CUSTOMER'],
      accountType: 'CUSTOMER',
      activeMode: 'CUSTOMER',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    otherCustomerToken = signAccessToken({
      userId: otherCustomerUser._id.toString(),
      mobile: otherCustomerUser.mobile,
      roles: otherCustomerUser.roles,
      tokenVersion: 0,
    });

    // 3. Setup Shop Owner User
    shopOwnerUser = await User.create({
      mobile: '+919876500003',
      name: 'Priya Merchant',
      roles: ['SHOP_OWNER', 'CUSTOMER'],
      accountType: 'SHOP_OWNER',
      activeMode: 'SHOP_OWNER',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    shopOwnerToken = signAccessToken({
      userId: shopOwnerUser._id.toString(),
      mobile: shopOwnerUser.mobile,
      roles: shopOwnerUser.roles,
      tokenVersion: 0,
    });

    // 4. Setup Admin User
    adminUser = await User.create({
      mobile: '+919876500099',
      name: 'Super Administrator',
      roles: ['ADMIN'],
      adminRole: 'SUPER_ADMIN',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    adminToken = signAccessToken({
      userId: adminUser._id.toString(),
      mobile: adminUser.mobile,
      roles: adminUser.roles,
      tokenVersion: 0,
    });
  });

  afterAll(async () => {
    await Feedback.deleteMany({});
    await Notification.deleteMany({});
    await AuditLog.deleteMany({});
    await User.deleteMany({});
    await mongoose.disconnect();
  });

  // ==========================================
  // 1. SUBMISSION & VALIDATION
  // ==========================================
  describe('POST /api/v1/feedback - Ticket Submission', () => {
    it('requires authentication to submit feedback', async () => {
      const res = await request(app).post('/api/v1/feedback').send({
        category: 'GENERAL',
        subject: 'General Question',
        description: 'How do I add a new store customer?',
      });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('rejects submission with empty subject or description', async () => {
      const res = await request(app)
        .post('/api/v1/feedback')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          category: 'GENERAL',
          subject: '  ',
          description: 'A',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.message).toMatch(/Subject must be between 3 and 200 characters/i);
    });

    it('rejects description longer than 2000 characters', async () => {
      const longDesc = 'A'.repeat(2001);
      const res = await request(app)
        .post('/api/v1/feedback')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          category: 'BUG_REPORT',
          subject: 'Long Description Bug',
          description: longDesc,
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/Description must be between 5 and 2000 characters/i);
    });

    it('successfully submits customer feedback with unique ticket ID', async () => {
      const res = await request(app)
        .post('/api/v1/feedback')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          category: 'FEATURE_REQUEST',
          rating: 5,
          subject: 'Monthly Ledger PDF Export',
          description: 'Please add automated WhatsApp monthly ledger summaries for customers.',
          platform: 'ANDROID',
          appVersion: '1.0.0',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.ticketId).toMatch(/^FB-[A-Z0-9]{5}$/);
      expect(res.body.data.userName).toBe('Ramesh Customer');
      expect(res.body.data.userMobile).toBe('+919876500001');
      expect(res.body.data.accountType).toBe('CUSTOMER');
      expect(res.body.data.status).toBe('NEW');
      expect(res.body.data.priority).toBe('MEDIUM');
    });

    it('automatically assigns HIGH priority to transaction issues', async () => {
      const res = await request(app)
        .post('/api/v1/feedback')
        .set('Authorization', `Bearer ${shopOwnerToken}`)
        .send({
          category: 'TRANSACTION_ISSUE',
          subject: 'UPI Payment Not Reflected in Ledger',
          description: 'Recorded payment of Rs 500 did not reduce the outstanding balance.',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.priority).toBe('HIGH');
      expect(res.body.data.accountType).toBe('SHOP_OWNER');
    });
  });

  // ==========================================
  // 2. ATTACHMENT VALIDATION & STORAGE
  // ==========================================
  describe('Attachment Processing & Security', () => {
    it('rejects attachments with unsupported MIME types', async () => {
      const res = await request(app)
        .post('/api/v1/feedback')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          category: 'BUG_REPORT',
          subject: 'Executable Upload Test',
          description: 'Testing dangerous file extension rejection',
          attachments: [
            {
              name: 'malware.exe',
              size: 1024,
              mimeType: 'application/x-msdownload',
            },
          ],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/Unsupported attachment type/i);
    });

    it('rejects attachments larger than 5 MB', async () => {
      const res = await request(app)
        .post('/api/v1/feedback')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          category: 'BUG_REPORT',
          subject: 'Oversized File Test',
          description: 'Testing 6 MB file rejection',
          attachments: [
            {
              name: 'large_screenshot.png',
              size: 6 * 1024 * 1024,
              mimeType: 'image/png',
            },
          ],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/exceeds maximum limit of 5 MB/i);
    });

    it('saves valid base64 image to disk and strips base64 from MongoDB document', async () => {
      const sampleBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

      const res = await request(app)
        .post('/api/v1/feedback')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          category: 'BUG_REPORT',
          subject: 'Login Screen Glitch with Screenshot',
          description: 'Attached 1x1 test PNG image',
          attachments: [
            {
              name: 'screenshot.png',
              size: 70,
              mimeType: 'image/png',
              dataUrl: sampleBase64,
            },
          ],
        });

      expect(res.status).toBe(201);
      const createdTicket = res.body.data;
      expect(createdTicket.attachments).toHaveLength(1);
      const attachment = createdTicket.attachments[0];
      expect(attachment.url).toMatch(/^\/api\/v1\/feedback\/attachments\//);

      // Verify MongoDB document does not contain raw base64 dataUrl
      const dbDoc = await Feedback.findById(createdTicket._id).lean();
      expect((dbDoc as any).attachments[0].dataUrl).toBeUndefined();

      // Verify file was written to disk
      const uploadPath = path.join(process.cwd(), 'uploads', 'feedback', (dbDoc as any).attachments[0].storedFilename);
      expect(fs.existsSync(uploadPath)).toBe(true);

      // Test secure download by ticket owner
      const downloadRes = await request(app)
        .get(attachment.url)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(downloadRes.status).toBe(200);
      expect(downloadRes.headers['content-type']).toContain('image/png');

      // Test download by unauthorized user returns 403 Forbidden
      const unauthorizedDownloadRes = await request(app)
        .get(attachment.url)
        .set('Authorization', `Bearer ${otherCustomerToken}`);
      expect(unauthorizedDownloadRes.status).toBe(403);
      expect(unauthorizedDownloadRes.body.error.code).toBe('FORBIDDEN');

      // Test download by Administrator succeeds
      const adminDownloadRes = await request(app)
        .get(attachment.url)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminDownloadRes.status).toBe(200);
    });
  });

  // ==========================================
  // 3. USER OWNERSHIP & PRIVACY ISOLATION
  // ==========================================
  describe('User Ownership & Data Isolation', () => {
    let customerFeedbackId: string;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/v1/feedback')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          category: 'GENERAL',
          subject: 'Private Inquiries by Ramesh',
          description: 'This ticket contains sensitive personal notes.',
        });
      customerFeedbackId = res.body.data._id;
    });

    it('allows a user to retrieve their own feedback history', async () => {
      const res = await request(app)
        .get('/api/v1/feedback/my')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      res.body.data.forEach((item: any) => {
        expect(item.userId.toString()).toBe(customerUser._id.toString());
        expect(item.adminNotes).toBeUndefined(); // Never leak internal notes
      });
    });

    it('prevents user B from seeing user A tickets in history', async () => {
      const res = await request(app)
        .get('/api/v1/feedback/my')
        .set('Authorization', `Bearer ${otherCustomerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(0);
    });

    it('returns 404 when user B attempts to access user A ticket details directly', async () => {
      const res = await request(app)
        .get(`/api/v1/feedback/${customerFeedbackId}`)
        .set('Authorization', `Bearer ${otherCustomerToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('allows user to post a reply to their ticket and updates status', async () => {
      const res = await request(app)
        .post(`/api/v1/feedback/${customerFeedbackId}/reply`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          message: 'Following up with additional details on this ticket.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.adminReplies).toHaveLength(1);
      expect(res.body.data.adminReplies[0].message).toBe(
        'Following up with additional details on this ticket.'
      );
      expect(res.body.data.adminReplies[0].senderRole).toBe('USER');
    });
  });

  // ==========================================
  // 4. ADMIN PANEL MANAGEMENT APIS
  // ==========================================
  describe('Admin Feedback Management APIs', () => {
    let testTicketId: string;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/v1/feedback')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          category: 'UI_UX',
          subject: 'Admin Moderation Target Ticket',
          description: 'Testing status update, priority change, and admin reply',
        });
      testTicketId = res.body.data._id;
    });

    it('forbids standard customers from accessing admin feedback endpoints', async () => {
      const res = await request(app)
        .get('/api/v1/admin/feedback')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(403);
    });

    it('provides accurate dashboard summary metrics', async () => {
      const res = await request(app)
        .get('/api/v1/admin/feedback/overview')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalCount).toBeGreaterThan(0);
      expect(typeof res.body.data.newCount).toBe('number');
      expect(typeof res.body.data.resolvedCount).toBe('number');
    });

    it('allows admin to list and filter tickets with search', async () => {
      const res = await request(app)
        .get('/api/v1/admin/feedback?search=Moderation')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0].subject).toContain('Moderation Target');
    });

    it('allows admin to view full ticket details including internal notes', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/feedback/${testTicketId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.subject).toBe('Admin Moderation Target Ticket');
      expect(res.body.data.userMobile).toBe('+919876500001');
    });

    it('allows admin to update status, priority and set internal notes', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/feedback/${testTicketId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'IN_PROGRESS',
          priority: 'URGENT',
          adminNotes: 'Assigned to senior UI developer for sprint 12 fix.',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('IN_PROGRESS');
      expect(res.body.data.priority).toBe('URGENT');
      expect(res.body.data.adminNotes).toBe('Assigned to senior UI developer for sprint 12 fix.');

      // Check user in-app notification was triggered for status change
      const notifs = await Notification.find({ targetUserIds: customerUser._id });
      expect(notifs.length).toBeGreaterThan(0);
      expect(notifs[0].title).toMatch(/Status Update/i);
    });

    it('allows admin to post response and notifies the customer in-app', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/feedback/${testTicketId}/reply`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          message: 'Thank you for your suggestion! We have deployed a fix in version 1.0.1.',
          status: 'RESOLVED',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('RESOLVED');
      expect(res.body.data.adminResponse).toContain('deployed a fix');
      expect(res.body.data.resolvedAt).toBeDefined();

      // Verify user notification exists
      const userNotifsRes = await request(app)
        .get('/api/v1/feedback/notifications')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(userNotifsRes.status).toBe(200);
      expect(userNotifsRes.body.data.length).toBeGreaterThan(0);
      expect(userNotifsRes.body.data[0].body).toContain('deployed a fix');
    });
  });
});
