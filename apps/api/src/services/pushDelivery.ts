import { UserNotificationCategory } from '../models/UserNotification';

export interface PushTarget {
  installationId: string;
  token: string;
  enabled: boolean;
  loggedOut: boolean;
}

export interface PushAttempt {
  installationId: string;
  status: 'sent' | 'skipped' | 'invalid' | 'error';
  error?: string;
}

export interface PushSender {
  send(input: { token: string; title: string; body: string; data: Record<string, string> }): Promise<void>;
}

const INVALID = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export function pushAllowed(
  category: UserNotificationCategory,
  preference?: { pushEnabled: boolean; categories?: Partial<Record<UserNotificationCategory, boolean>> } | null,
): boolean {
  if (!preference) return true;
  if (!preference.pushEnabled) return false;
  if (preference.categories && preference.categories[category] === false) return false;
  return true;
}

export function eligibleDevices(devices: PushTarget[]): PushTarget[] {
  return devices.filter((device) => device.enabled && !device.loggedOut && device.token.trim().length > 0);
}

export function isInvalidPushToken(error: unknown): boolean {
  const code = (error as { code?: string })?.code || '';
  return INVALID.has(code);
}

export async function planPushDelivery(input: {
  category: UserNotificationCategory;
  title: string;
  body: string;
  notificationId: string;
  devices: PushTarget[];
  preference?: { pushEnabled: boolean; categories?: Partial<Record<UserNotificationCategory, boolean>> } | null;
  sender: PushSender;
}): Promise<PushAttempt[]> {
  if (!pushAllowed(input.category, input.preference)) {
    return input.devices.map((device) => ({ installationId: device.installationId, status: 'skipped' }));
  }
  const attempts: PushAttempt[] = [];
  for (const device of eligibleDevices(input.devices)) {
    try {
      await input.sender.send({
        token: device.token,
        title: input.title,
        body: input.body,
        data: {
          notificationId: input.notificationId,
          category: input.category,
        },
      });
      attempts.push({ installationId: device.installationId, status: 'sent' });
    } catch (error) {
      attempts.push({
        installationId: device.installationId,
        status: isInvalidPushToken(error) ? 'invalid' : 'error',
        error: (error as { code?: string })?.code || 'send-failed',
      });
    }
  }
  return attempts;
}
