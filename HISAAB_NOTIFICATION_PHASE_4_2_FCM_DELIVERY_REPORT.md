# Hisaab Phase 4.2 — FCM delivery

## Root cause

Push delivery stops on the production API, before Firebase is contacted.

The installed Android app calls `https://hisaab.hitasoft.com` (`FRONTEND/.env` `EXPO_PUBLIC_API_URL`). That process is the `BACKEND` service:

- `GET /api/v1/notifications` returns **404** `Endpoint GET /api/v1/notifications not found`.
- `BACKEND/src` has no `UserNotification` model, no `push-token` route, and no FCM send.
- `POST /api/v1/devices/push-token` returns **401** only because `BACKEND/src/routes/device.ts` runs `authenticate` for every `/devices` path. The route itself is not implemented, so a signed-in client cannot store a token.

`apps/api` contains the inbox and `dispatchInboxPush` path, but it is not the API the phone uses. That package also did not depend on `firebase-admin`, and `apps/api/.env` has no Firebase Admin credentials. A send from that process would have been `not-configured`.

This is an API configuration and dispatch gap, not an Android permission or Metro crash. Notification permission on `RZ8R31P5SGD` is currently `POST_NOTIFICATIONS granted=true`. The client Metro resolver now loads real `@react-native-firebase/messaging` on Android. `google-services.json` project id is `hisaab-54f63`. The app id is `com.hisaab`.

## Token registration

NOT TESTED against a stored row. The production API cannot persist a device token. The client previously ignored a failed `apiRequest`. `registerPush.ts` now logs only the installation id, token length, and error code.

## Firebase Admin

Local check using the existing service account file `BACKEND/secrets/firebase-admin.json` (not printed, not committed):

- initialized: true
- project id: `hisaab-54f63`
- client email: `firebase-adminsdk-fbsvc@hisaab-54f63.iam.gserviceaccount.com`
- `getMessaging().send` is a function

The running production process was not inspected. PM2 environment variables were not read. Do not treat this local init as proof that production can send.

`firebase-admin@14.5.0` is now a dependency of `apps/api`. Production still needs `FIREBASE_SERVICE_ACCOUNT_JSON` (or client email plus private key, or `GOOGLE_APPLICATION_CREDENTIALS`) on the process that actually serves `/api/v1`, and that process must be the build that contains `pushDispatch.ts`.

## Dispatch statuses

`apps/api/src/services/pushDispatch.ts` logs `hisaab-push` JSON with `not-configured`, `no-active-device`, `preference-disabled`, `fcm-accepted`, or `fcm-rejected`. `fcm-accepted` means Firebase took the message, not that Android displayed it. A push error still does not delete the inbox row (`userNotification.service.ts`).

## Controlled push and device states

NOT TESTED. No authenticated device token exists on the API the phone uses, so a message was not submitted to FCM and no tray notification was observed.

- Foreground display: NOT TESTED
- Background tray: NOT TESTED
- Terminated tray and tap: NOT TESTED
- Notification Centre tap routing and mark-read: NOT TESTED
- Permission denied inbox-only path: NOT TESTED in this phase (permission is currently granted)
- Real payment in both directions and duplicate suppression: NOT TESTED

## Builds

- `apps/api` `npx tsc --noEmit`: pass
- `FRONTEND` `npx tsc --noEmit`: pass
- Android `assembleDebug` for this phase: NOT RUN. The APK on the device is the previous login-crash fix. It does not include the new registration log line.

## Production deployment required

1. Deploy the API that contains device token storage, inbox notifications, and `pushDispatch.ts`.
2. Set Firebase Admin credentials for project `hisaab-54f63` on that process. Do not commit the private key.
3. Restart the process and confirm a signed-in `POST /api/v1/devices/push-token` returns `{ registered: true }`.
4. Send one payment and confirm a `hisaab-push` log of `fcm-accepted`, then confirm the tray on the device.

Phase 4.2 is not complete. Physical delivery was not verified.
