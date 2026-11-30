import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { UserNotificationError, UserNotificationService } from '../services/userNotification.service';

export function createNotificationRouter(): Router {
  const router = Router();
  const notifications = new UserNotificationService();
  router.use(authenticate);

  router.get('/', async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const data = await notifications.list(req.user!.userId, page, limit);
    return res.status(200).json({ success: true, data });
  });

  router.get('/unread-count', async (req: Request, res: Response) => {
    const count = await notifications.unreadCount(req.user!.userId);
    return res.status(200).json({ success: true, data: { count } });
  });

  router.patch('/read-all', async (req: Request, res: Response) => {
    const updated = await notifications.markAllRead(req.user!.userId);
    return res.status(200).json({ success: true, data: { updated } });
  });

  router.patch('/:id/read', async (req: Request, res: Response) => {
    try {
      const item = await notifications.markRead(req.user!.userId, req.params.id);
      if (!item) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Notification not found.' },
        });
      }
      return res.status(200).json({ success: true, data: item });
    } catch (error) {
      return sendNotificationError(res, error);
    }
  });

  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      const removed = await notifications.softDelete(req.user!.userId, req.params.id);
      if (!removed) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Notification not found.' },
        });
      }
      return res.status(200).json({ success: true, data: { deleted: true } });
    } catch (error) {
      return sendNotificationError(res, error);
    }
  });

  return router;
}

function sendNotificationError(res: Response, error: unknown) {
  if (error instanceof UserNotificationError) {
    const status = error.code === 'INVALID_ID' ? 400 : 400;
    return res.status(status).json({
      success: false,
      error: { code: error.code, message: error.message },
    });
  }
  return res.status(500).json({
    success: false,
    error: { code: 'NOTIFICATION_ERROR', message: 'Notification request failed.' },
  });
}
