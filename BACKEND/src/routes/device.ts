import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { DeviceService } from '../services/device.service';
import { DevicePushToken } from '../models/DevicePushToken';
import { MobileDevice } from '../models/MobileDevice';
import { getClientIp, securityMonitor } from '../services/securityMonitor.service';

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

      if (
        typeof installationId !== 'string' ||
        installationId.trim().length < 4 ||
        installationId.trim().length > 128 ||
        typeof appVersion !== 'string' ||
        appVersion.trim().length === 0 ||
        appVersion.trim().length > 32
      ) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'Valid installationId, platform, and appVersion are required.' },
        });
      }

      if (!['ANDROID', 'IOS', 'WEB'].includes(platform)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_PLATFORM', message: 'Platform must be ANDROID, IOS, or WEB.' },
        });
      }

      const activeDeviceCount = await MobileDevice.countDocuments({ userId, status: 'ACTIVE' });
      if (activeDeviceCount >= 10) {
        void securityMonitor.recordEvent({
          type: 'DEVICE_ANOMALY',
          severity: 'MEDIUM',
          ip: getClientIp(req),
          userId,
          path: req.originalUrl,
          method: req.method,
          blocked: false,
          details: { activeDeviceCount },
        });
      }

      const device = await deviceService.registerDevice({
        userId,
        installationId: installationId.trim(),
        platform,
        appVersion: appVersion.trim(),
        buildNumber: typeof buildNumber === 'string' ? buildNumber.trim().slice(0, 32) : undefined,
      });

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

  /**
   * POST /api/v1/devices/heartbeat
   * Client device sends heartbeat ping to confirm active online state.
   */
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
