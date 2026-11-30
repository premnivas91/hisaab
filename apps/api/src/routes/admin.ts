import { Router, Request, Response } from 'express';
import {
  authenticate,
  requireRoles,
  requirePermission,
  requireSuperAdmin,
} from '../middleware/auth';
import { AdminService } from '../services/admin.service';
import { GoogleAnalyticsService } from '../services/googleAnalytics.service';
import { FeedbackService } from '../services/feedback.service';

export function createAdminRouter(): Router {
  const router = Router();
  const adminService = new AdminService();
  const googleAnalyticsService = new GoogleAnalyticsService();

  // All administrative routes require valid authentication and the ADMIN role on the backend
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
  router.post('/ad-config', async (req: Request, res: Response) => {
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
  router.get('/audit-logs', async (req: Request, res: Response) => {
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
  router.post('/transactions/:transactionId/correct', async (req: Request, res: Response) => {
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

  // ==========================================
  // Feedback & Support Management Routes
  // ==========================================

  /**
   * GET /api/v1/admin/feedback/overview
   * Dashboard summary counts for feedback tickets
   */
  router.get('/feedback/overview', async (_req: Request, res: Response) => {
    try {
      const data = await FeedbackService.getAdminFeedbackOverview();
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_OVERVIEW_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/feedback
   * List feedback tickets with search, category, status, priority, and date range filters
   */
  router.get('/feedback', async (req: Request, res: Response) => {
    try {
      const result = await FeedbackService.getAdminFeedbackList({
        search: req.query.search as string,
        category: req.query.category as string,
        status: req.query.status as string,
        priority: req.query.priority as string,
        accountType: req.query.accountType as string,
        startDate: req.query.startDate as string,
        endDate: req.query.endDate as string,
        sort: req.query.sort as string,
        page: parseInt(req.query.page as string, 10),
        limit: parseInt(req.query.limit as string, 10),
      });

      return res.status(200).json({
        success: true,
        data: result.items,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_FEEDBACK_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/admin/feedback/:feedbackId
   * Retrieve full details of a specific feedback ticket including internal notes
   */
  router.get('/feedback/:feedbackId', async (req: Request, res: Response) => {
    try {
      const { feedbackId } = req.params;
      const data = await FeedbackService.getAdminFeedbackDetails(feedbackId);
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(404).json({
        success: false,
        error: { code: 'FEEDBACK_NOT_FOUND', message: err.message },
      });
    }
  });

  /**
   * PATCH /api/v1/admin/feedback/:feedbackId
   * Update feedback status, priority, or internal notes
   */
  router.patch('/feedback/:feedbackId', async (req: Request, res: Response) => {
    try {
      const { feedbackId } = req.params;
      const actorId = req.user!.userId;
      const actorName = req.adminContext?.title || 'Administrator';
      const actorRole = req.adminContext?.adminRole || 'ADMIN';

      const data = await FeedbackService.updateAdminFeedback(
        feedbackId,
        actorId,
        actorName,
        actorRole,
        req.body
      );

      return res.status(200).json({
        success: true,
        data,
        message: 'Feedback ticket updated successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_FEEDBACK_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/admin/feedback/:feedbackId/reply
   * Post administrator reply to feedback ticket and notify user
   */
  router.post('/feedback/:feedbackId/reply', async (req: Request, res: Response) => {
    try {
      const { feedbackId } = req.params;
      const actorId = req.user!.userId;
      const actorName = req.adminContext?.title || 'Hisaab Support';
      const actorRole = req.adminContext?.adminRole || 'ADMIN';

      const data = await FeedbackService.replyAdminFeedback(
        feedbackId,
        actorId,
        actorName,
        actorRole,
        req.body
      );

      return res.status(200).json({
        success: true,
        data,
        message: 'Reply sent to user successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'REPLY_FEEDBACK_FAILED', message: err.message },
      });
    }
  });

  return router;
}
