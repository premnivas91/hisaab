import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {
  deleteToken,
  getInitialNotification,
  getMessaging,
  getToken,
  onMessage,
  onNotificationOpenedApp,
} from '@react-native-firebase/messaging';
import type { RemoteMessage } from '@react-native-firebase/messaging';
import { apiRequest, requestOpenNotificationInbox } from '@hisaab/ui';

const INSTALLATION_KEY = 'hisaab_installation_id';

let notificationPermissionTask: Promise<boolean> | null = null;

function messaging() {
  return getMessaging();
}

function androidApiLevel(): number {
  return typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version) || 0;
}

export async function getInstallationId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(INSTALLATION_KEY);
  if (existing) return existing;
  const created = `and-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  await SecureStore.setItemAsync(INSTALLATION_KEY, created);
  return created;
}

async function readAndroidNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  if (androidApiLevel() < 33) return true;
  const status = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  return status === true;
}

async function askAndroidNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  if (androidApiLevel() < 33) return true;
  if (await readAndroidNotificationPermission()) return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export async function notificationPermissionGranted(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  if (!notificationPermissionTask) {
    notificationPermissionTask = askAndroidNotificationPermission().finally(() => {
      notificationPermissionTask = null;
    });
  }
  return notificationPermissionTask;
}

async function postToken(token: string) {
  const installationId = await getInstallationId();
  const response = await apiRequest<{ registered: boolean }>('/api/v1/devices/push-token', {
    method: 'POST',
    body: JSON.stringify({ installationId, token, platform: 'ANDROID' }),
  });
  if (!response.success) {
    console.warn('Push token registration was rejected', response.error?.code || 'UNKNOWN');
    return;
  }
  console.info('Push token registration accepted', { installationId, tokenLength: token.length });
}

export async function registerDevicePushToken(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const allowed = await notificationPermissionGranted();
  if (!allowed) return;
  try {
    const token = await getToken(messaging());
    if (!token) return;
    await postToken(token);
  } catch (error) {
    console.warn('FCM token registration failed', error);
  }
}

export async function removeDevicePushToken(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const installationId = await getInstallationId();
  await apiRequest(`/api/v1/devices/push-token?installationId=${encodeURIComponent(installationId)}`, {
    method: 'DELETE',
  });
  try {
    await deleteToken(messaging());
  } catch {
    // The server copy is already disabled.
  }
}

export function listenForPushTokenRefresh(onToken: (token: string) => void) {
  const app = messaging();
  if (typeof app.onTokenRefresh !== 'function') {
    throw new Error('Firebase messaging onTokenRefresh is not available');
  }
  return app.onTokenRefresh((token: string) => {
    if (token) onToken(token);
  });
}

function openInbox(message: RemoteMessage | null) {
  if (message) requestOpenNotificationInbox();
}

export function listenForPushMessages() {
  const app = messaging();
  const unsubscribeMessage = onMessage(app, async (message: RemoteMessage) => {
    const title = message.notification?.title || 'Hisaab';
    const body = message.notification?.body || '';
    const notifications = NativeModules.HisaabNotifications as { show?: (title: string, body: string) => void } | undefined;
    notifications?.show?.(title, body);
  });
  const unsubscribeOpen = onNotificationOpenedApp(app, (message: RemoteMessage) => {
    openInbox(message);
  });
  getInitialNotification(app).then(openInbox).catch(() => undefined);
  return () => {
    unsubscribeMessage();
    unsubscribeOpen();
  };
}

export async function publishRefreshedToken(token: string) {
  if (Platform.OS !== 'android') return;
  const version = typeof Platform.Version === 'number' ? Platform.Version : 0;
  const allowed = version >= 33
    ? await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
    : true;
  if (!allowed) return;
  await postToken(token);
}
