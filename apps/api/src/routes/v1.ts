import { Router, Request, Response } from 'express';
import { ApiSuccessResponse, ApiErrorResponse, HealthResponse, ReadinessResponse } from '@hisaab/contracts';
import { APP_CONFIG } from '@hisaab/config';
import { getDatabaseStatus } from '../config/database';
import { ApiConfig } from '../config/env';
import { createAuthRouter } from './auth';
import { createShopRouter } from './shops';
import { createCustomerRouter } from './customers';
import { createCreditRouter } from './credits';
import { createPaymentRouter } from './payments';
import { createDashboardRouter } from './dashboard';
import { createCustomerPortalRouter } from './customerPortal';
import { createInvitationRouter } from './invitations';
import { createAdminRouter } from './admin';
import { createDeviceRouter } from './device';
import { createFeedbackRouter } from './feedback';
import { createNotificationRouter } from './notifications';

export function createV1Router(config: ApiConfig): Router {
  const router = Router();

  /**
   * GET /api/v1/health
   */
  router.get('/health', (_req: Request, res: Response<ApiSuccessResponse<HealthResponse>>) => {
    res.status(200).json({
      success: true,
      data: {
        service: APP_CONFIG.name,
        status: 'healthy',
        environment: config.nodeEnv,
        timestamp: new Date().toISOString(),
        version: '1.0.0',
      },
    });
  });

  /**
   * GET /api/v1/ready
   */
  router.get(
    '/ready',
    (_req: Request, res: Response<ApiSuccessResponse<ReadinessResponse> | ApiErrorResponse>) => {
      const dbStatus = getDatabaseStatus();
      const isReady = dbStatus === 'connected';

      if (!isReady) {
        return res.status(503).json({
          success: false,
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Database connection is not ready to serve requests',
          },
        });
      }

      return res.status(200).json({
        success: true,
        data: {
          service: APP_CONFIG.name,
          ready: true,
          database: dbStatus,
          environment: config.nodeEnv,
          timestamp: new Date().toISOString(),
        },
      });
    }
  );

  // Authentication routes
  router.use('/auth', createAuthRouter());

  // Shop Owner Business routes
  router.use('/shops', createShopRouter());
  router.use('/shops', createCustomerRouter());
  router.use('/shops', createCreditRouter());
  router.use('/shops', createPaymentRouter());
  router.use('/shops', createDashboardRouter());

  // Customer Portal routes (supports both /customer and /me conventions)
  router.use('/customer', createCustomerPortalRouter());
  router.use('/me', createCustomerPortalRouter());

  // Invitation routes
  router.use(createInvitationRouter());

  // Device management routes
  router.use('/devices', createDeviceRouter());

  // User Feedback & Support routes
  router.use('/feedback', createFeedbackRouter());

  router.use('/notifications', createNotificationRouter());

  // Protected Admin namespace
  router.use('/admin', createAdminRouter());

  return router;
}
