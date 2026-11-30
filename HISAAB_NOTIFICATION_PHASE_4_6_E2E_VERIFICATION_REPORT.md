# Hisaab Phase 4.6 — End-to-end verification

The notification feature is not delivered. No notification was shown on the Android phone.

Checked 2026-11-27 11:37 UTC. The process was not restarted.

## Live process

| Check | Status |
| --- | --- |
| `hisaab-api` online | PASS |
| PID | PASS — 976717, restart count still 2 |
| MongoDB | PASS — `GET /api/v1/ready` returned `database: connected`. The log after SIGINT says `MongoDB connection established successfully` |
| New errors after the Phase 4.5B restart | PASS — stdout after shutdown shows listen, health 200, notifications 401, device register 401, heartbeat 401, ready 200. No new dotenv, Firebase, or notification error |
| Historical `Cannot find module 'dotenv'` and `MongoDB connection lost` | PASS as old — they sit in the error log from before this restart. The error log was not appended after 11:34:43 UTC |
| `hisaab-push` log lines | NOT TESTED — none exist, because no dispatch ran |

## Firebase inside the running process

| Check | Status |
| --- | --- |
| Credential in the PM2 process environment block | FAIL — `/proc/976717/environ` has no `FIREBASE_` or `GOOGLE_APPLICATION_` name |
| App loaded `.env` | PASS — startup connected to the database configured from that file |
| `getMessaging()` inside PID 976717 | NOT TESTED — messaging is created only when a push is dispatched, and no dispatch ran. A separate Node check from Phase 4.5B is not reused as this result |

## Inbox, token, push, business events

| Check | Status |
| --- | --- |
| Authenticated list, unread, mark read, mark all, delete, cross-user denial | NOT TESTED — no dedicated test account was signed in |
| MongoDB inbox rows | NOT TESTED |
| Android login and token registration after this deploy | NOT TESTED |
| `{ registered: true }` | NOT TESTED. The only `POST /api/v1/devices/push-token` in the log is a 401 from before the restart |
| Token refresh and logout disable | NOT TESTED |
| FCM accept or reject | NOT TESTED |
| Notification visible on the phone | NOT TESTED |
| Tap opens Notification Centre | NOT TESTED |
| Foreground, background, terminated | NOT TESTED |
| Payment, credit, invitation, idempotent retry | NOT TESTED |
| Ledger unchanged when push fails | NOT TESTED |

The installed `com.hisaab` 1.0.0 was last updated at 16:26 local time, which is the build that contains the Firebase Messaging client and Android 13 permission handling. It does not include the later client log that prints registration success. Notification permission is granted. A new APK was not built.

## Regression

| Check | Status |
| --- | --- |
| Unauthenticated device register and heartbeat still reject | PASS — HTTP 401 |
| Login, PIN, authenticated heartbeat, payment, credit, permission deny, inbox while FCM is down | NOT TESTED |
| Android API URL | PASS — unchanged, `https://hisaab.hitasoft.com` |
