# Hisaab notification phase 4

Date: 2026-11-27

Push delivery on a physical Android device was not verified. Do not treat this phase as complete.

## Firebase audit

- Project id in `FRONTEND/google-services.json` and `FRONTEND/android/app/google-services.json`: `hisaab-54f63`.
- Registered Android package names in that file: `com.hisaab.client`, `com.hisaab`, `com.hitasoft.hisaab`.
- Production app id remains `com.hisaab`. Phone Authentication files were not changed.
- `@react-native-firebase/messaging` is not installed. `@react-native-firebase/app` and `auth` are already present.
- `apps/api` does not depend on `firebase-admin`. No service-account file was added.

## What was added

- `DevicePushToken` stores one token per user and installation. Logged-out and disabled devices are excluded.
- `NotificationPreference` can turn off all push or one category. Missing preferences allow push.
- `POST /api/v1/devices/push-token` and `DELETE /api/v1/devices/push-token` require the existing bearer session. The response does not echo the token.
- Logout-all marks that user's tokens logged out and disabled.
- After a new inbox row is saved, delivery is planned. A failed send does not delete the inbox row.
- Invalid FCM codes `messaging/registration-token-not-registered` and `messaging/invalid-registration-token` disable that device.
- Android 13 permission `POST_NOTIFICATIONS` was added to the production manifest. The messaging native module is still absent, so this permission alone does not deliver pushes.
- Payloads are title, body, notification id, and category. PIN, OTP, and access tokens are not included.

`pushDispatch.ts` sends with `firebase-admin` when that package is installed. Credentials come from `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_CLIENT_EMAIL` plus `FIREBASE_PRIVATE_KEY`, or application default credentials. Nothing in the repository contains a private key. If the package or credentials are missing, the attempt is stored as `push/not-configured` and the inbox row stays.

The Android client still needs `@react-native-firebase/messaging`, a notification channel named `hisaab_default`, token registration against `POST /api/v1/devices/push-token`, and `DELETE /api/v1/devices/push-token` on logout. Those client calls are not in the app yet, so a debug APK built from the current tree would not register a token.

## Tests

- API TypeScript check passed.
- `pushDelivery.test.ts`: 3 passed (enabled device only, preference skip, invalid token).
- `userNotification.test.ts`: 6 passed.
- Frontend TypeScript, Android debug build, install, and on-device delivery were not run.

## Production deployment (not performed)

1. Install `firebase-admin` on the API that serves `/api/v1`.
2. Place the service account on the server, mode 600, and point `GOOGLE_APPLICATION_CREDENTIALS` at it. Do not commit it.
3. Confirm Cloud Messaging is enabled for `hisaab-54f63`.
4. Add `@react-native-firebase/messaging` to `FRONTEND`, rebuild a debug APK, and install it on a device.
5. Register a token while logged in, create a real payment, and confirm the tray notification. Then repeat logged out, permission denied, and after token refresh.
6. Deploy API and Android together. Restart PM2 only in a planned window.
