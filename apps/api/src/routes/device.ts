import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { DeviceService } from '../services/device.service';
import { User } from '../models/User';
import { DevicePushToken } from '../models/DevicePushToken';
import { deliverBusinessNotifications, planNewDeviceNotification } from '../services/businessNotifications';

export function createDeviceRouter(): Router {
  const router = Router();
  const deviceService = new DeviceService();

  router.use(authenticate);

  /**
   * POST /api/v1/devices/register
   * Registers a client mobile device installation bound to the authenticated user.
   */
  router.post('/register', async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const { installationId, platform, appVersion, buildNumber } = req.body;

      if (!installationId || !platform || !appVersion) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'installationId, platform, and appVersion are required.' },
        });
      }

      if (!['ANDROID', 'IOS', 'WEB'].includes(platform)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_PLATFORM', message: 'Platform must be ANDROID, IOS, or WEB.' },
        });
      }

      const existing = await (await import('../models/MobileDevice')).MobileDevice.findOne({ installationId });
      const device = await deviceService.registerDevice({
        userId,
        installationId,
        platform,
        appVersion,
        buildNumber,
      });

      if (!existing) {
        const account = await User.findById(userId);
        try {
          await deliverBusinessNotifications(planNewDeviceNotification({
            created: true,
            userId,
            userStatus: account?.status,
            installationId,
            platform,
          }));
        } catch {
          // Device registration still succeeds.
        }
      }

      return res.status(200).json({
        success: true,
        data: device,
        message: 'Device registered successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'DEVICE_REGISTRATION_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/devices/heartbeat
   * Client device sends heartbeat ping to confirm active online state.
   */
  router.post('/push-token', async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const { installationId, token, platform } = req.body || {};
    if (!installationId || !token || !['ANDROID', 'IOS', 'WEB'].includes(platform)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'installationId, token, and platform are required.' },
      });
    }
    await DevicePushToken.findOneAndUpdate(
      { userId, installationId },
      { token: String(token).slice(0, 4096), platform, enabled: true, loggedOut: false, lastError: null },
      { upsert: true, new: true },
    );
    return res.status(200).json({ success: true, data: { registered: true } });
  });

  router.delete('/push-token', async (req: Request, res: Response) => {
    const installationId = req.body?.installationId || req.query.installationId;
    if (!installationId) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'installationId is required.' },
      });
    }
    await DevicePushToken.updateOne(
      { userId: req.user!.userId, installationId },
      { loggedOut: true, enabled: false },
    );
    return res.status(200).json({ success: true, data: { removed: true } });
  });

  router.post('/heartbeat', async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const { installationId } = req.body;

      if (!installationId) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'installationId is required.' },
        });
      }

      const device = await deviceService.recordHeartbeat(installationId, userId);

      return res.status(200).json({
        success: true,
        data: {
          installationId: device.installationId,
          status: device.status,
          lastHeartbeatAt: device.lastHeartbeatAt,
        },
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'HEARTBEAT_FAILED', message: err.message },
      });
    }
  });

  return router;
}
