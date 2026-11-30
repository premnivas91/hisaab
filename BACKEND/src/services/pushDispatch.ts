import mongoose from 'mongoose';
import { DevicePushToken } from '../models/DevicePushToken';
import { NotificationPreference } from '../models/NotificationPreference';
import { UserNotificationCategory } from '../models/UserNotification';
import { planPushDelivery, PushSender } from './pushDelivery';

let senderOverride: PushSender | null = null;

export function setPushSenderForTests(sender: PushSender | null) {
  senderOverride = sender;
}

function configuredSender(): PushSender {
  if (senderOverride) return senderOverride;
  return {
    async send(input) {
      let messaging: { send: (message: object) => Promise<unknown> };
      try {
        const { getApps, initializeApp, cert, applicationDefault } = require('firebase-admin/app');
        const { getMessaging } = require('firebase-admin/messaging');
        let app = getApps().find((item: { name: string }) => item.name === 'hisaab-admin');
        if (!app) {
          const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
          if (raw) {
            const account = JSON.parse(raw);
            app = initializeApp(
              {
                credential: cert({
                  projectId: account.project_id,
                  clientEmail: account.client_email,
                  privateKey: String(account.private_key || '').replace(/\\n/g, '\n'),
                }),
                projectId: account.project_id || 'hisaab-54f63',
              },
              'hisaab-admin',
            );
          } else if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
            app = initializeApp(
              {
                credential: cert({
                  projectId: process.env.FIREBASE_PROJECT_ID || 'hisaab-54f63',
                  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
                  privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
                }),
                projectId: process.env.FIREBASE_PROJECT_ID || 'hisaab-54f63',
              },
              'hisaab-admin',
            );
          } else {
            app = initializeApp(
              { credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID || 'hisaab-54f63' },
              'hisaab-admin',
            );
          }
        }
        messaging = getMessaging(app);
      } catch {
        const error = new Error('FCM sender is not configured') as Error & { code: string };
        error.code = 'push/not-configured';
        throw error;
      }
      await messaging.send({
        token: input.token,
        notification: { title: input.title, body: input.body },
        data: input.data,
        android: { priority: 'high', notification: { channelId: 'hisaab_default' } },
      });
    },
  };
}

function logPush(entry: Record<string, unknown>) {
  console.info(JSON.stringify({ scope: 'hisaab-push', ...entry }));
}

export async function dispatchInboxPush(input: {
  userId: string;
  notificationId: string;
  title: string;
  body: string;
  category: UserNotificationCategory;
}) {
  if (mongoose.connection.readyState !== 1) {
    logPush({ status: 'not-configured', reason: 'database-disconnected', notificationId: input.notificationId, userId: input.userId });
    return [];
  }
  const [preference, devices] = await Promise.all([
    NotificationPreference.findOne({ userId: input.userId }),
    DevicePushToken.find({ userId: input.userId }),
  ]);
  const activeDevices = devices.filter((device) => device.enabled && !device.loggedOut && device.token.trim()).length;
  const preferenceDecision = !preference || (preference.pushEnabled && preference.categories?.[input.category] !== false)
    ? 'allowed'
    : 'preference-disabled';
  if (preferenceDecision === 'preference-disabled') {
    logPush({
      status: 'preference-disabled',
      notificationId: input.notificationId,
      userId: input.userId,
      activeDevices,
    });
  } else if (activeDevices === 0) {
    logPush({
      status: 'no-active-device',
      notificationId: input.notificationId,
      userId: input.userId,
      activeDevices: 0,
    });
  }
  const attempts = await planPushDelivery({
    category: input.category,
    title: input.title,
    body: input.body,
    notificationId: input.notificationId,
    preference: preference
      ? { pushEnabled: preference.pushEnabled, categories: preference.categories }
      : null,
    devices: devices.map((device) => ({
      installationId: device.installationId,
      token: device.token,
      enabled: device.enabled,
      loggedOut: device.loggedOut,
    })),
    sender: configuredSender(),
  });
  for (const attempt of attempts) {
    const status = attempt.status === 'sent'
      ? 'fcm-accepted'
      : attempt.error === 'push/not-configured'
        ? 'not-configured'
        : attempt.status === 'skipped'
          ? 'preference-disabled'
          : 'fcm-rejected';
    logPush({
      status,
      notificationId: input.notificationId,
      userId: input.userId,
      installationId: attempt.installationId,
      activeDevices,
      firebaseCode: attempt.error || null,
    });
    await DevicePushToken.updateOne(
      { userId: input.userId, installationId: attempt.installationId },
      {
        lastAttemptAt: new Date(),
        lastError: attempt.error || null,
        ...(attempt.status === 'invalid' ? { enabled: false } : {}),
      },
    );
  }
  return attempts;
}
