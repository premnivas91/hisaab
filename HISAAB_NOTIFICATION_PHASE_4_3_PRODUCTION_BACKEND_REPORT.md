# Hisaab Phase 4.3 — Production backend notification integration

## Architecture

`https://hisaab.hitasoft.com` is served by `BACKEND`. `createV1Router` mounts `/auth`, `/shops`, `/customer`, `/me`, invitations, `/devices`, and `/admin`. `/devices` already applies `authenticate` to every request. Payments and credits go through `FinancialLedgerService.runAtomic`. Invitations are created by `InvitationService.createInvitation`. There was no inbox model, no push-token route, and no FCM send. Authentication and the existing device register/heartbeat routes were left in place.

## Files

Created in `BACKEND`:

- `src/models/UserNotification.ts`
- `src/models/NotificationPreference.ts`
- `src/models/DevicePushToken.ts`
- `src/services/userNotification.service.ts`
- `src/services/businessNotifications.ts`
- `src/services/pushDispatch.ts`
- `src/services/pushDelivery.ts`
- `src/routes/notifications.ts`
- `__tests__/notificationDispatch.test.ts`

Modified:

- `src/routes/v1.ts` mounts `/notifications` after `/devices`.
- `src/routes/device.ts` adds `POST` and `DELETE /push-token` behind the existing `authenticate` middleware.
- `src/services/financialLedger.service.ts` notifies after a new credit or payment commits. Duplicate idempotent records do not notify. Ledger amounts and the transaction are unchanged.
- `src/services/invitation.service.ts` notifies an existing active user who matches the invited mobile.

`firebase-admin` was already a dependency of `BACKEND` (`^14.5.0`). Dispatch uses the named app `hisaab-admin` and project `hisaab-54f63`. Credentials come from `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_CLIENT_EMAIL` plus `FIREBASE_PRIVATE_KEY`, or application default credentials. The local file `BACKEND/secrets/firebase-admin.json` was not copied into the tree and was not printed.

## Routes and data

Authenticated routes:

- `GET /api/v1/notifications`
- `GET /api/v1/notifications/unread-count`
- `PATCH /api/v1/notifications/:id/read`
- `PATCH /api/v1/notifications/read-all`
- `DELETE /api/v1/notifications/:id`
- `POST /api/v1/devices/push-token` returns `{ registered: true }` and stores the token for the authenticated user and installation id.
- `DELETE /api/v1/devices/push-token` sets `loggedOut` and `enabled: false`.

Indexes:

- `UserNotification`: unique `{ userId, dedupeKey }`, plus `{ userId, isDeleted, createdAt }`.
- `DevicePushToken`: unique `{ userId, installationId }`, plus `{ token }`.

A push failure does not delete the inbox row. Logs use `not-configured`, `no-active-device`, `preference-disabled`, `fcm-accepted`, and `fcm-rejected`. Invalid FCM tokens disable that device row. Complete tokens are not logged or returned.

## Tests

`npx tsc --noEmit` in `BACKEND`: pass.

`npx jest __tests__/notificationDispatch.test.ts`: 5 passed (duplicate payment, owner-to-customer payment, credit, preference skip, invalid token plus successful send).

HTTP CRUD against a running database and Firebase Admin send against a real token: NOT TESTED.

## Deployment

NOT DEPLOYED. Production still returns 404 for `GET /api/v1/notifications` until this `BACKEND` build is released and the process is restarted with Firebase Admin credentials for `hisaab-54f63`.

Rollback: restore the previous `BACKEND` build and restart only that PM2 app. The new collections can remain; the old process ignores them.

The Android API URL was not changed.

## Device

NOT TESTED. No production notification has been shown on the Android device. Do not treat this phase as delivered until a tray notification arrives after deployment.
