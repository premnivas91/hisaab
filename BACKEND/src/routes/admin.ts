import { Router, Request, Response } from 'express';
import {
  authenticate,
  requireRoles,
  requirePermission,
  requireSuperAdmin,
} from '../middleware/auth';
import { adminRateLimiter } from '../middleware/rateLimit';
import { AdminService } from '../services/admin.service';
import { GoogleAnalyticsService } from '../services/googleAnalytics.service';
import { securityMonitor } from '../services/securityMonitor.service';
import { SecurityEvent } from '../models/SecurityEvent';
import { AuditLog } from '../models/AuditLog';
import { User } from '../models/User';
import mongoose from 'mongoose';

export function createAdminRouter(): Router {
  const router = Router();
  const adminService = new AdminService();
  const googleAnalyticsService = new GoogleAnalyticsService();

  // All administrative routes require valid authentication, the ADMIN role, and admin rate limiting
  router.use(adminRateLimiter);
  router.use(authenticate);
  router.use(requireRoles('ADMIN'));

  /**
   * GET /api/v1/admin/dashboard
   */
  router.get('/dashboard', async (_req: Request, res: Response) => {
    try {
      const data = await adminService.getDashboardMetrics();
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'DASHBOARD_METRICS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/users
   */
  router.get('/users', async (req: Request, res: Response) => {
    try {
      const page = parseInt(req.query.page as string, 10);
      const limit = parseInt(req.query.limit as string, 10);
      const search = req.query.search as string;
      const role = req.query.role as string;

      const data = await adminService.listUsers({ page, limit, search, role });
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_USERS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/users/:userId
   * Full profile, store associations, customer links, devices, and history
   */
  router.get('/users/:userId', async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const data = await adminService.getUserDetails(userId);
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: err.message },
      });
    }
  });

  /**
   * PUT /api/v1/admin/users/:userId
   * Update editable profile fields (name, email, preferredLanguage, avatarUrl)
   */
  router.put('/users/:userId', requirePermission('users:write'), async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const actorId = req.user!.userId;
      const updated = await adminService.updateUserProfile(userId, req.body, actorId);
      return res.status(200).json({
        success: true,
        data: updated,
        message: 'User profile updated successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_PROFILE_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/users/:userId/change-mobile/request-otp
   * Dispatches OTP challenge to new mobile number
   */
  router.post('/users/:userId/change-mobile/request-otp', requirePermission('users:write'), async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const { newMobile } = req.body;
      const actorId = req.user!.userId;

      if (!newMobile) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'New mobile number is required.' },
        });
      }

      const result = await adminService.requestUserMobileChange(userId, newMobile, actorId);
      return res.status(200).json({
        success: true,
        data: result,
        message: `Verification OTP dispatched to ${result.mobile}.`,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'REQUEST_MOBILE_CHANGE_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/users/:userId/change-mobile/verify-otp
   * Verifies OTP, updates phone, invalidates previous sessions, logs audit
   */
  router.post('/users/:userId/change-mobile/verify-otp', requirePermission('users:write'), async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const { newMobile, otp, reason } = req.body;
      const actorId = req.user!.userId;

      if (!newMobile || !otp || !reason) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'New mobile number, OTP code, and a documented reason are required.' },
        });
      }

      const result = await adminService.verifyUserMobileChange(userId, newMobile, otp, reason, actorId);
      return res.status(200).json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'VERIFY_MOBILE_CHANGE_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/users/:userId/audit-history
   */
  router.get('/users/:userId/audit-history', async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const data = await adminService.getUserAuditHistory(userId);
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_AUDIT_HISTORY_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/users/:userId/status
   */
  router.post('/users/:userId/status', requirePermission('users:suspend'), async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const { status, reason } = req.body;
      const actorId = req.user!.userId;

      const allowedStatuses = ['ACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION', 'DEACTIVATED'];
      if (!status || !allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_INPUT',
            message: `Valid status (${allowedStatuses.join(' | ')}) is required.`,
          },
        });
      }

      if (userId === actorId && (status === 'SUSPENDED' || status === 'DEACTIVATED')) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'SELF_LOCKOUT_FORBIDDEN',
            message: 'Self-lockout protection: You cannot suspend or deactivate your own administrative account.',
          },
        });
      }

      if (!reason || !reason.trim()) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'REASON_REQUIRED',
            message: 'A documented reason is mandatory when updating user account status.',
          },
        });
      }

      const updated = await adminService.updateUserStatus(userId, status, actorId, reason);
      return res.status(200).json({
        success: true,
        data: updated,
        message: `User account status updated to ${status}.`,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_USER_STATUS_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/users/:userId/revoke-sessions
   */
  router.post('/users/:userId/revoke-sessions', requirePermission('users:revoke_sessions'), async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const actorId = req.user!.userId;

      await adminService.revokeUserSessions(userId, actorId);
      return res.status(200).json({
        success: true,
        message: 'All active sessions for this user have been revoked.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'REVOKE_SESSIONS_FAILED', message: err.message },
      });
    }
  });

  /**
   * DELETE /api/v1/admin/users/:userId
   * Removes the account and its login credentials. Store owners are rejected.
   */
  router.delete('/users/:userId', requireSuperAdmin(), async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const { reason } = req.body || {};
      const actorId = req.user!.userId;
      await adminService.deleteUser(userId, actorId, reason);
      return res.status(200).json({
        success: true,
        message: 'User account and login credentials deleted.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'DELETE_USER_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/shops
   */
  router.get('/shops', async (req: Request, res: Response) => {
    try {
      const page = parseInt(req.query.page as string, 10);
      const limit = parseInt(req.query.limit as string, 10);
      const search = req.query.search as string;
      const status = req.query.status as string;
      const category = req.query.category as string;
      const filter = req.query.filter as any;

      const data = await adminService.listShops({ page, limit, search, status, category, filter });
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_SHOPS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/shops/:shopId
   * Full store details with owner, financial ledger summary, customers, transactions, audit history
   */
  router.get('/shops/:shopId', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const data = await adminService.getShopDetails(shopId);
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(404).json({
        success: false,
        error: { code: 'STORE_NOT_FOUND', message: err.message },
      });
    }
  });

  /**
   * PUT /api/v1/admin/shops/:shopId
   * Updates editable store information (name, category, phone, address)
   */
  router.put('/shops/:shopId', requirePermission('stores:write'), async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const actorId = req.user!.userId;
      const data = await adminService.updateShopDetails(shopId, req.body, actorId);
      return res.status(200).json({
        success: true,
        data,
        message: 'Store information updated successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_STORE_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/shops/:shopId/customers
   * Associated customer ledgers for a specific store
   */
  router.get('/shops/:shopId/customers', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const page = parseInt(req.query.page as string, 10);
      const limit = parseInt(req.query.limit as string, 10);
      const search = req.query.search as string;

      const data = await adminService.getShopCustomers(shopId, { page, limit, search });
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_STORE_CUSTOMERS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/shops/:shopId/transactions
   * Store-centric transactions listing
   */
  router.get('/shops/:shopId/transactions', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const page = parseInt(req.query.page as string, 10);
      const limit = parseInt(req.query.limit as string, 10);
      const search = req.query.search as string;
      const type = req.query.type as 'CREDIT' | 'DEBIT' | undefined;
      const status = req.query.status as string;

      const data = await adminService.listTransactions({ page, limit, search, type, status, shopId });
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_STORE_TRANSACTIONS_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/shops/:shopId/transactions/:transactionId/correct
   * Store-scoped transaction correction
   */
  router.post('/shops/:shopId/transactions/:transactionId/correct', requirePermission('transactions:correct'), async (req: Request, res: Response) => {
    try {
      const { transactionId } = req.params;
      const { type, newAmountMinor, reason, description } = req.body;
      const actorId = req.user!.userId;

      if (!type || !['CREDIT', 'DEBIT'].includes(type)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_TYPE', message: 'Transaction type (CREDIT | DEBIT) is required.' },
        });
      }

      if (!newAmountMinor || typeof newAmountMinor !== 'number' || newAmountMinor <= 0) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_AMOUNT', message: 'A valid positive amount in minor units (paise) is required.' },
        });
      }

      if (!reason || reason.trim().length < 5) {
        return res.status(400).json({
          success: false,
          error: { code: 'REASON_REQUIRED', message: 'A detailed correction reason (min 5 characters) is mandatory.' },
        });
      }

      const result = await adminService.correctTransaction({
        transactionId,
        type,
        newAmountMinor,
        reason,
        description,
        actorId,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Transaction successfully corrected and balances recalculated.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'TRANSACTION_CORRECTION_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/shops/:shopId/status
   */
  router.post('/shops/:shopId/status', requirePermission('stores:suspend'), async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const { status, reason } = req.body;
      const actorId = req.user!.userId;

      if (!status || !['ACTIVE', 'SUSPENDED', 'ARCHIVED'].includes(status)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'Valid status is required.' },
        });
      }

      const updated = await adminService.updateShopStatus(shopId, status, actorId, reason);
      return res.status(200).json({
        success: true,
        data: updated,
        message: `Shop status updated to ${status}.`,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_SHOP_STATUS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/devices
   */
  router.get('/devices', async (req: Request, res: Response) => {
    try {
      const page = parseInt(req.query.page as string, 10);
      const limit = parseInt(req.query.limit as string, 10);
      const platform = req.query.platform as string;
      const status = req.query.status as string;
      const search = req.query.search as string;

      const data = await adminService.listDevices({ page, limit, platform, status, search });
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_DEVICES_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/devices/:deviceId/revoke
   */
  router.post('/devices/:deviceId/revoke', requirePermission('devices:revoke'), async (req: Request, res: Response) => {
    try {
      const { deviceId } = req.params;
      const { reason } = req.body;
      const actorId = req.user!.userId;

      const updated = await adminService.revokeDevice(deviceId, actorId, reason);
      return res.status(200).json({
        success: true,
        data: updated,
        message: 'Device installation revoked successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'REVOKE_DEVICE_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/ad-config
   */
  router.get('/ad-config', async (_req: Request, res: Response) => {
    try {
      const config = await adminService.getAdConfig();
      return res.status(200).json({ success: true, data: config });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_AD_CONFIG_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/ad-config
   */
  router.post('/ad-config', requirePermission('settings:write'), async (req: Request, res: Response) => {
    try {
      const actorId = req.user!.userId;
      const config = await adminService.updateAdConfig(req.body, actorId);
      return res.status(200).json({
        success: true,
        data: config,
        message: 'Google AdMob configuration updated successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_AD_CONFIG_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/audit-logs
   */
  router.get('/audit-logs', requirePermission('audit:read'), async (req: Request, res: Response) => {
    try {
      const page = parseInt(req.query.page as string, 10);
      const limit = parseInt(req.query.limit as string, 10);
      const action = req.query.action as string;

      const data = await adminService.listAuditLogs({ page, limit, action });
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_AUDIT_LOGS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/transactions
   * Search and filter all ecosystem transactions (Credits + Payments)
   */
  router.get('/transactions', async (req: Request, res: Response) => {
    try {
      const page = parseInt(req.query.page as string, 10);
      const limit = parseInt(req.query.limit as string, 10);
      const search = req.query.search as string;
      const type = req.query.type as 'CREDIT' | 'DEBIT' | undefined;
      const status = req.query.status as string;
      const shopId = req.query.shopId as string;

      const data = await adminService.listTransactions({ page, limit, search, type, status, shopId });
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_TRANSACTIONS_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/transactions/:transactionId/correct
   * Immutable financial correction workflow (reversal + adjustment + balance recalculation)
   */
  router.post('/transactions/:transactionId/correct', requirePermission('transactions:correct'), async (req: Request, res: Response) => {
    try {
      const { transactionId } = req.params;
      const { type, newAmountMinor, reason, description } = req.body;
      const actorId = req.user!.userId;

      if (!type || !['CREDIT', 'DEBIT'].includes(type)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_TYPE', message: 'Transaction type (CREDIT | DEBIT) is required.' },
        });
      }

      if (!newAmountMinor || typeof newAmountMinor !== 'number' || newAmountMinor <= 0) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_AMOUNT', message: 'Positive amount in minor units (paise) is required.' },
        });
      }

      if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
        return res.status(400).json({
          success: false,
          error: { code: 'REASON_REQUIRED', message: 'Mandatory correction reason (min 5 characters) is required.' },
        });
      }

      const result = await adminService.correctTransaction({
        transactionId,
        type,
        newAmountMinor,
        reason: reason.trim(),
        description,
        actorId,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Transaction successfully corrected with immutable audit trail and balance recalculation.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'TRANSACTION_CORRECTION_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/disputes
   */
  router.get('/disputes', async (req: Request, res: Response) => {
    try {
      const page = parseInt(req.query.page as string, 10);
      const limit = parseInt(req.query.limit as string, 10);
      const search = req.query.search as string;
      const status = req.query.status as string;
      const category = req.query.category as string;

      const data = await adminService.listDisputes({ page, limit, search, status, category });
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_DISPUTES_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/disputes/:disputeId/status
   */
  router.post('/disputes/:disputeId/status', requirePermission('disputes:write'), async (req: Request, res: Response) => {
    try {
      const { disputeId } = req.params;
      const { status, adminNotes, resolutionSummary } = req.body;
      const actorId = req.user!.userId;

      if (!status) {
        return res.status(400).json({
          success: false,
          error: { code: 'STATUS_REQUIRED', message: 'Dispute status is required.' },
        });
      }

      const result = await adminService.updateDisputeStatus({
        disputeId,
        status,
        adminNotes,
        resolutionSummary,
        actorId,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: `Dispute status updated to ${status}.`,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_DISPUTE_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/notifications
   */
  router.get('/notifications', async (req: Request, res: Response) => {
    try {
      const page = parseInt(req.query.page as string, 10);
      const limit = parseInt(req.query.limit as string, 10);

      const data = await adminService.listNotifications({ page, limit });
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_NOTIFICATIONS_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/notifications/broadcast
   */
  router.post('/notifications/broadcast', requirePermission('notifications:send'), async (req: Request, res: Response) => {
    try {
      const { title, body, targetAudience, channel } = req.body;
      const actorId = req.user!.userId;

      if (!title || !body) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'Title and message body are required.' },
        });
      }

      const result = await adminService.broadcastNotification({
        title,
        body,
        targetAudience: targetAudience || 'ALL_USERS',
        channel,
        actorId,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Notification successfully broadcast to target audience.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'BROADCAST_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/analytics/google/config
   */
  router.get('/analytics/google/config', async (_req: Request, res: Response) => {
    try {
      const data = await googleAnalyticsService.getConfig();
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'GA4_CONFIG_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/analytics/google/connect
   */
  router.post('/analytics/google/connect', requirePermission('settings:write'), async (req: Request, res: Response) => {
    try {
      const actorId = req.user!.userId;
      const data = await googleAnalyticsService.connectConfig(req.body, actorId);
      return res.status(200).json({
        success: true,
        data,
        message: 'Google Analytics 4 connected successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'GA4_CONNECT_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/analytics/google/disconnect
   */
  router.post('/analytics/google/disconnect', requirePermission('settings:write'), async (req: Request, res: Response) => {
    try {
      const actorId = req.user!.userId;
      const data = await googleAnalyticsService.disconnect(actorId);
      return res.status(200).json({
        success: true,
        data,
        message: 'Google Analytics 4 disconnected successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'GA4_DISCONNECT_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/analytics/google/overview
   */
  router.get('/analytics/google/overview', async (req: Request, res: Response) => {
    try {
      const range = (req.query.range as string) || '30D';
      const data = await googleAnalyticsService.getOverview(range);
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'GA4_OVERVIEW_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/analytics/users
   */
  router.get('/analytics/users', async (req: Request, res: Response) => {
    try {
      const period = (req.query.period as string) || '30D';
      const data = await adminService.getUserAnalytics(period);
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'USER_ANALYTICS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/analytics/stores
   */
  router.get('/analytics/stores', async (req: Request, res: Response) => {
    try {
      const period = (req.query.period as string) || '30D';
      const data = await adminService.getStoreAnalytics(period);
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'STORE_ANALYTICS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/analytics/transactions
   */
  router.get('/analytics/transactions', async (req: Request, res: Response) => {
    try {
      const period = (req.query.period as string) || '30D';
      const data = await adminService.getTransactionAnalytics(period);
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'TRANSACTION_ANALYTICS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/system-health
   */
  router.get('/system-health', async (_req: Request, res: Response) => {
    try {
      const data = await adminService.getSystemHealth();
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'SYSTEM_HEALTH_FAILED', message: err.message },
      });
    }
  });

  // ==========================================
  // Super Admin Roles & RBAC Endpoints
  // ==========================================

  /**
   * GET /api/v1/admin/rbac/overview
   * RBAC dashboard overview metrics, role distributions, and permissions taxonomy
   */
  router.get('/rbac/overview', requirePermission('admins:read', 'roles:assign'), async (_req: Request, res: Response) => {
    try {
      const data = await adminService.getRbacOverview();
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'RBAC_OVERVIEW_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/admins
   * Lists administrative personnel with search & role filters
   */
  router.get('/admins', requirePermission('admins:read', 'roles:assign'), async (req: Request, res: Response) => {
    try {
      const search = req.query.search as string;
      const role = req.query.role as string;
      const status = req.query.status as string;

      const data = await adminService.listAdminUsers({ search, role, status });
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_ADMINS_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/admins
   * Provisions a new administrator (Strictly Super Admin)
   */
  router.post('/admins', requireSuperAdmin(), async (req: Request, res: Response) => {
    try {
      const actorId = req.user!.userId;
      const data = await adminService.createAdminUser(req.body, actorId);
      return res.status(201).json({
        success: true,
        data,
        message: 'Administrator account provisioned successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'CREATE_ADMIN_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/admins/:userId
   */
  router.get('/admins/:userId', requirePermission('admins:read', 'roles:assign'), async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const data = await adminService.getAdminUser(userId);
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(404).json({
        success: false,
        error: { code: 'ADMIN_NOT_FOUND', message: err.message },
      });
    }
  });

  /**
   * PUT /api/v1/admin/admins/:userId
   * Updates admin privileges, role assignment, custom permissions, or status (Strictly Super Admin)
   */
  router.post('/admins/:userId/issue-pin', requireSuperAdmin(), async (req: Request, res: Response) => {
    try {
      const actorId = req.user!.userId;
      const data = await adminService.issueAdminTemporaryPin(req.params.userId, actorId, req.body?.reason);
      return res.status(200).json({
        success: true,
        data,
        message: data.pinSmsDelivered
          ? 'A new PIN was sent by SMS.'
          : 'SMS is not configured, so the PIN was not texted. Copy it from this response.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'ISSUE_ADMIN_PIN_FAILED', message: err.message },
      });
    }
  });

  router.put('/admins/:userId', requireSuperAdmin(), async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const actorId = req.user!.userId;
      const data = await adminService.updateAdminUser(userId, req.body, actorId);
      return res.status(200).json({
        success: true,
        data,
        message: 'Administrator privileges updated successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_ADMIN_FAILED', message: err.message },
      });
    }
  });

  /**
   * DELETE /api/v1/admin/admins/:userId
   * Revokes all administrative access (Strictly Super Admin)
   */
  router.delete('/admins/:userId', requireSuperAdmin(), async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const actorId = req.user!.userId;
      const reason = req.body?.reason || (req.query.reason as string) || 'Admin privileges revoked';
      await adminService.revokeAdminAccess(userId, reason, actorId);
      return res.status(200).json({
        success: true,
        message: 'Administrator privileges revoked successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'REVOKE_ADMIN_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/admins/:userId/mfa
   * Super Admin toggles mandatory MFA enforcement for an administrator account.
   */
  router.post('/admins/:userId/mfa', requireSuperAdmin(), async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const enabled = Boolean(req.body?.enabled);
      if (!mongoose.Types.ObjectId.isValid(userId)) {
        return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid admin user ID.' } });
      }
      const updated = await User.findByIdAndUpdate(userId, { $set: { mfaEnforced: enabled } }, { new: true });
      if (!updated) {
        return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Administrator not found.' } });
      }
      await AuditLog.create({
        actorId: new mongoose.Types.ObjectId(req.user!.userId),
        action: 'ADMIN_SETTINGS_UPDATED',
        entityType: 'User',
        entityId: updated._id,
        metadata: { mfaEnforced: enabled },
      });
      return res.status(200).json({
        success: true,
        data: { userId: updated._id.toString(), mfaEnforced: updated.mfaEnforced },
        message: `Admin MFA ${enabled ? 'enabled' : 'disabled'}.`,
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: { code: 'MFA_UPDATE_FAILED', message: err.message } });
    }
  });

  /**
   * GET /api/v1/admin/security/dashboard
   * Security Monitoring Dashboard: blocked requests, suspicious IPs, failed logins, OTP abuse, rate limits, incidents.
   */
  router.get('/security/dashboard', requirePermission('audit:read'), async (req: Request, res: Response) => {
    try {
      const hours = Math.min(168, Math.max(1, parseInt(req.query.hours as string, 10) || 24));
      const data = await securityMonitor.getDashboardMetrics(hours);
      return res.status(200).json({ success: true, data });
    } catch {
      return res.status(500).json({
        success: false,
        error: { code: 'SECURITY_DASHBOARD_FAILED', message: 'Failed to load security metrics.' },
      });
    }
  });

  /**
   * GET /api/v1/admin/security/events
   * Paginated security event log.
   */
  router.get('/security/events', requirePermission('audit:read'), async (req: Request, res: Response) => {
    try {
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 25));
      const query: Record<string, unknown> = {};
      if (typeof req.query.type === 'string' && req.query.type) query.type = req.query.type;
      if (typeof req.query.severity === 'string' && req.query.severity) query.severity = req.query.severity;

      const [total, items] = await Promise.all([
        SecurityEvent.countDocuments(query),
        SecurityEvent.find(query)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit),
      ]);

      return res.status(200).json({
        success: true,
        data: {
          items,
          pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            hasMore: page * limit < total,
          },
        },
      });
    } catch {
      return res.status(500).json({
        success: false,
        error: { code: 'SECURITY_EVENTS_FAILED', message: 'Failed to fetch security events.' },
      });
    }
  });

  /**
   * POST /api/v1/admin/security/unblock-ip
   * Clears a temporary soft-block for a legitimate user IP.
   */
  router.post('/security/unblock-ip', requireSuperAdmin(), async (req: Request, res: Response) => {
    const ip = typeof req.body?.ip === 'string' ? req.body.ip.trim() : '';
    if (!ip) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_INPUT', message: 'IP address is required.' } });
    }
    const removed = securityMonitor.unblockIp(ip);
    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(req.user!.userId),
      action: 'ADMIN_SETTINGS_UPDATED',
      entityType: 'User',
      entityId: new mongoose.Types.ObjectId(req.user!.userId),
      metadata: { action: 'UNBLOCK_IP', ip, removed },
    });
    return res.status(200).json({
      success: true,
      data: { ip, unblocked: removed },
      message: removed ? `Temporary block cleared for ${ip}.` : `No active block found for ${ip}.`,
    });
  });

  return router;
}
