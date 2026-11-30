import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { feedbackRateLimiter } from '../middleware/rateLimit';
import { FeedbackService } from '../services/feedback.service';
import { Notification } from '../models/Notification';
import {
  ApiSuccessResponse,
  ApiErrorResponse,
  CreateFeedbackInput,
  FeedbackItem,
} from '@hisaab/contracts';

export function createFeedbackRouter(): Router {
  const router = Router();

  /**
   * POST /api/v1/feedback
   * Submit new feedback or issue report (Rate-limited, authenticated)
   */
  router.post(
    '/',
    authenticate,
    feedbackRateLimiter,
    async (
      req: Request<{}, {}, CreateFeedbackInput>,
      res: Response<ApiSuccessResponse<FeedbackItem> | ApiErrorResponse>
    ) => {
      try {
        const userId = req.user!.userId;
        const feedback = await FeedbackService.submitFeedback(userId, req.body);

        return res.status(201).json({
          success: true,
          data: feedback as any,
          message: `Feedback ticket #${feedback.ticketId} submitted successfully.`,
        });
      } catch (err: any) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: err.message || 'Failed to submit feedback.',
          },
        });
      }
    }
  );

  /**
   * GET /api/v1/feedback/my
   * Retrieve list of feedback tickets owned by the current authenticated user
   */
  router.get(
    '/my',
    authenticate,
    async (
      req: Request,
      res: Response<ApiSuccessResponse<FeedbackItem[]> | ApiErrorResponse>
    ) => {
      try {
        const userId = req.user!.userId;
        const page = parseInt(req.query.page as string, 10) || 1;
        const limit = parseInt(req.query.limit as string, 10) || 50;

        const result = await FeedbackService.getUserFeedbackList(userId, page, limit);

        return res.status(200).json({
          success: true,
          data: result.items as any,
        });
      } catch (err: any) {
        return res.status(500).json({
          success: false,
          error: {
            code: 'FETCH_ERROR',
            message: err.message || 'Failed to retrieve feedback history.',
          },
        });
      }
    }
  );

  /**
   * GET /api/v1/feedback/notifications
   * Retrieve user notifications regarding ticket status updates and admin replies
   */
  router.get(
    '/notifications',
    authenticate,
    async (req: Request, res: Response) => {
      try {
        const userId = req.user!.userId;
        const notifications = await Notification.find({
          targetUserIds: userId,
        })
          .sort({ createdAt: -1 })
          .limit(30)
          .lean();

        return res.status(200).json({
          success: true,
          data: notifications,
        });
      } catch (err: any) {
        return res.status(500).json({
          success: false,
          error: {
            code: 'FETCH_ERROR',
            message: err.message || 'Failed to retrieve notifications.',
          },
        });
      }
    }
  );

  /**
   * GET /api/v1/feedback/attachments/:attachmentId
   * Secure attachment file download (verifies user ownership or admin)
   */
  router.get(
    '/attachments/:attachmentId',
    authenticate,
    async (req: Request<{ attachmentId: string }>, res: Response) => {
      try {
        const userId = req.user!.userId;
        const isAdmin = req.user!.roles?.includes('ADMIN') || false;
        const { attachmentId } = req.params;

        const { filePath, name, mimeType } = await FeedbackService.getAttachmentFile(
          userId,
          attachmentId,
          isAdmin
        );

        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Disposition', `inline; filename="${name}"`);
        return res.sendFile(filePath);
      } catch (err: any) {
        const isForbidden = err.message.includes('Access denied');
        return res.status(isForbidden ? 403 : 404).json({
          success: false,
          error: {
            code: isForbidden ? 'FORBIDDEN' : 'NOT_FOUND',
            message: err.message || 'Attachment not found or access denied.',
          },
        });
      }
    }
  );

  /**
   * GET /api/v1/feedback/:feedbackId
   * Retrieve details of a specific feedback ticket
   */
  router.get(
    '/:feedbackId',
    authenticate,
    async (
      req: Request<{ feedbackId: string }>,
      res: Response<ApiSuccessResponse<FeedbackItem> | ApiErrorResponse>
    ) => {
      try {
        const userId = req.user!.userId;
        const { feedbackId } = req.params;

        const doc = await FeedbackService.getUserFeedbackDetails(userId, feedbackId);

        return res.status(200).json({
          success: true,
          data: doc as any,
        });
      } catch (err: any) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'NOT_FOUND',
            message: err.message || 'Feedback ticket not found.',
          },
        });
      }
    }
  );

  /**
   * POST /api/v1/feedback/:feedbackId/reply
   * User adds a reply to their existing ticket
   */
  router.post(
    '/:feedbackId/reply',
    authenticate,
    async (
      req: Request<{ feedbackId: string }, {}, { message: string; attachments?: any[] }>,
      res: Response<ApiSuccessResponse<FeedbackItem> | ApiErrorResponse>
    ) => {
      try {
        const userId = req.user!.userId;
        const { feedbackId } = req.params;
        const { message, attachments } = req.body;

        const updated = await FeedbackService.addUserReply(
          userId,
          feedbackId,
          message,
          attachments
        );

        return res.status(200).json({
          success: true,
          data: updated as any,
          message: 'Reply submitted successfully.',
        });
      } catch (err: any) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'REPLY_ERROR',
            message: err.message || 'Failed to submit reply.',
          },
        });
      }
    }
  );

  return router;
}
