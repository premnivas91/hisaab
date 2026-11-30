# Hisaab Phase 4.4 — Production notification validation

Production was not deployed and the PM2 process was not restarted. The Android API URL remains `https://hisaab.hitasoft.com`.

## Contract check

The app expects `success` plus `data` from `apiRequest`. The new `BACKEND` routes match that shape:

| App call | Response `data` |
| --- | --- |
| `GET /api/v1/notifications?page&limit` | `{ items, page, limit, total }` with `id`, `userId`, `title`, `message`, `category`, `referenceType`, `referenceId`, `isRead`, `readAt`, `createdAt` |
| `GET /api/v1/notifications/unread-count` | `{ count }` |
| `PATCH /api/v1/notifications/:id/read` | the same item |
| `PATCH /api/v1/notifications/read-all` | `{ updated }` |
| `DELETE /api/v1/notifications/:id` | `{ deleted: true }` |
| `POST /api/v1/devices/push-token` body `{ installationId, token, platform: 'ANDROID' }` | `{ registered: true }` |
| `DELETE /api/v1/devices/push-token?installationId=` | `{ removed: true }` |

List, read, and delete queries include `userId`, so another account's id does not match. Missing auth is rejected by the existing `authenticate` middleware. Register and heartbeat routes were not changed. Complete tokens are not returned.

## Results

| Check | Status |
| --- | --- |
| Payload field names match the app types | PASS |
| `BACKEND` `npx tsc --noEmit` | PASS |
| `FRONTEND` `npx tsc --noEmit` | PASS |
| `BACKEND` Jest, 25 suites, 358 tests | PASS |
| Notification planning, preference skip, invalid token, duplicate payment plan | PASS (unit) |
| Authenticated HTTP CRUD with two test users | NOT TESTED |
| Token refresh, logout disable, heartbeat regression over HTTP | NOT TESTED |
| Production PM2 can read Firebase credentials | NOT TESTED |
| Missing credentials return `not-configured` without crashing | PASS by code review of `pushDispatch.ts` |
| Local Admin init for `hisaab-54f63` | PASS in Phase 4.2 only. This does not prove the production process has those credentials. |
| FCM send, preference off, no device, invalid token, multiple installations | NOT TESTED against Firebase or a device |
| Notification displayed in the Android tray | NOT TESTED |
| Payment, credit, invitation, and idempotent duplicate on a database | NOT TESTED |
| Android debug rebuild | NOT TESTED. No frontend or mobile change in this phase. |

## PM2

Earlier production audits identify the API as PM2 app `hisaab-api`, user `admin_hts`, script `/var/www/hisaab/Backend/dist/server.js`. This phase did not run `pm2` on the server, so the current pid was not rechecked.

## Deployment runbook (do not run until approved)

1. Build on the server from `/var/www/hisaab/Backend`: `npx tsc`.
2. Confirm `dist/routes/notifications.js` and `dist/routes/device.js` contain `push-token`.
3. Set one credential source on `hisaab-api` only, for project `hisaab-54f63`: `FIREBASE_SERVICE_ACCOUNT_JSON`, or `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` with `FIREBASE_PROJECT_ID`, or `GOOGLE_APPLICATION_CREDENTIALS`. Do not print the key.
4. Restart only `hisaab-api`.
5. MongoDB creates `usernotifications` and `devicepushtokens` on first write. Required indexes: unique `{ userId, dedupeKey }` and `{ userId, isDeleted, createdAt }` on notifications; unique `{ userId, installationId }` on device tokens.
6. Health: `GET https://hisaab.hitasoft.com/api/v1/health` returns 200. `GET /api/v1/notifications` without a token returns 401, not 404.
7. Rollback: restore the previous `dist` (or git revision) and restart only `hisaab-api`. Leave the new collections in place. Do not restart Apache or other PM2 apps.

Expected push log line: `{"scope":"hisaab-push","status":"fcm-accepted"|"fcm-rejected"|"not-configured"|"no-active-device"|"preference-disabled",...}` with no token string. `fcm-accepted` is not the same as a notification on the phone.

## Files inspected

Phase 4.3 sources under `BACKEND/src/models`, `services/userNotification.service.ts`, `businessNotifications.ts`, `pushDispatch.ts`, `pushDelivery.ts`, `routes/notifications.ts`, `routes/device.ts`, `routes/v1.ts`, `financialLedger.service.ts`, `invitation.service.ts`, and the app types in `packages/ui/src/api/client.ts` plus `FRONTEND/src/push/registerPush.ts`.

No files were changed in this phase.
