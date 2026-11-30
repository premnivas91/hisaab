# Hisaab notification section audit

Status: **not activated**. Push delivery on a physical Android device was **NOT TESTED**. This report does not treat the feature as complete.

## Root cause

There is no user notification screen. The word “Notifications” exists only as a translation string and in admin/legal copy. The More menu never opens a notification list.

What exists today is an admin broadcast record, not a personal inbox:

- `apps/api/src/models/Notification.ts` stores `title`, `body`, audience, channel, and send status.
- It has no per-user read flag, category, or delete state.
- `GET /api/v1/feedback/notifications` returns broadcasts whose `targetUserIds` contain the logged-in user. That list is used for support-ticket status updates only.
- No client calls that endpoint. No mark-read, mark-all-read, or delete API exists.
- Payment, purchase, reminder, invitation, and security events do not create these records.
- `@react-native-firebase/messaging` and `expo-notifications` are not dependencies of `FRONTEND`.
- The API does not call Firebase Cloud Messaging. No device-token collection exists.

So the section is absent, not merely hidden. Turning on a menu without a user-owned inbox and a real FCM sender would show an empty screen and still would not deliver pushes.

## What was inspected

| Area | Result |
| --- | --- |
| More / navigation | **FAIL** — no notification destination |
| User notification UI | **FAIL** — no screen |
| `GET /api/v1/feedback/notifications` | Exists, ticket updates only, no client |
| Admin `GET/POST /api/v1/admin/notifications` | Admin broadcast only |
| Read / unread / delete | **Not implemented** |
| FCM token register, refresh, multi-device | **Not implemented** |
| Push while open, background, or closed | **NOT TESTED** — no sender |
| Notification tap navigation | **Not implemented** |
| Preference toggles | **Not implemented** |
| Ownership check on the feedback list | **PASS** for that one query (`targetUserIds` = caller) |

## Files modified

None. No API, database, or Firebase configuration was changed.

## Firebase

Phone authentication is configured. Cloud Messaging is not. No production FCM key or client token flow was added.

## Tests

| Test | Result |
| --- | --- |
| Open notification section | **FAIL** — no screen |
| New activity notification | **NOT TESTED** — events do not write an inbox |
| Mark as read / mark all | **FAIL** — no API |
| Android push, background, closed, tap | **NOT TESTED** |
| Disabled preference / multiple devices | **NOT TESTED** |

## Remaining work before this can be called working

1. A user-owned inbox (title, message, time, category, read state, delete) separate from the admin broadcast log.
2. Menu entry, unread count, empty and loading states.
3. One write per business event, with a dedupe key.
4. Backend preference checks before send.
5. FCM token storage and send, including removal of invalid tokens.
6. A physical Android install that actually receives a push and opens the right screen.

Until step 6 passes, notification delivery is not done.
