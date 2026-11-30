import mongoose from 'mongoose';
import { MobileDevice } from '../models/MobileDevice';
import { DevicePlatform } from '@hisaab/contracts';

// Inactivity threshold: a device is ONLINE if its heartbeat was within the last 5 minutes (300,000 ms)
export const ONLINE_THRESHOLD_MS = 5 * 60 * 1000;

export class DeviceService {
  /**
   * Registers a mobile device installation bound to the authenticated user.
   * If installation ID already exists, updates the user link, version and heartbeat.
   */
  async registerDevice(params: {
    userId: string;
    installationId: string;
    platform: DevicePlatform;
    appVersion: string;
    buildNumber?: string;
  }) {
    const { userId, installationId, platform, appVersion, buildNumber } = params;

    if (!installationId || typeof installationId !== 'string') {
      throw new Error('Valid installationId is required.');
    }

    const now = new Date();

    const device = await MobileDevice.findOneAndUpdate(
      { installationId },
      {
        $set: {
          userId: new mongoose.Types.ObjectId(userId),
          platform,
          appVersion,
          buildNumber,
          status: 'ONLINE',
          lastHeartbeatAt: now,
          revokedAt: undefined,
          revocationReason: undefined,
        },
        $setOnInsert: {
          registeredAt: now,
        },
      },
      { upsert: true, new: true }
    );

    return device;
  }

  /**
   * Records a heartbeat ping from an authenticated device installation.
   */
  async recordHeartbeat(installationId: string, userId: string) {
    const device = await MobileDevice.findOne({ installationId });
    if (!device) {
      throw new Error('Device installation not registered.');
    }

    if (device.status === 'REVOKED') {
      throw new Error('Device has been revoked by an administrator.');
    }

    device.lastHeartbeatAt = new Date();
    device.status = 'ONLINE';
    device.userId = new mongoose.Types.ObjectId(userId);
    await device.save();

    return device;
  }

  /**
   * Checks whether a device is currently considered online based on threshold.
   */
  isDeviceOnline(device: { status: string; lastHeartbeatAt: Date }): boolean {
    if (device.status === 'REVOKED') return false;
    const diff = Date.now() - new Date(device.lastHeartbeatAt).getTime();
    return diff <= ONLINE_THRESHOLD_MS;
  }

  /**
   * Revokes a device installation.
   */
  async revokeDevice(deviceId: string, reason: string) {
    const device = await MobileDevice.findById(deviceId);
    if (!device) {
      throw new Error('Device not found.');
    }

    device.status = 'REVOKED';
    device.revokedAt = new Date();
    device.revocationReason = reason;
    await device.save();

    return device;
  }
}
