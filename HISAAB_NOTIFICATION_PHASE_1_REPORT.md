# Hisaab notification Phase 1 — user notification engine

Push notifications and FCM were not added. Delivery to a device is not claimed.

## Files

Created:

- `apps/api/src/models/UserNotification.ts`
- `apps/api/src/services/userNotification.service.ts`
- `apps/api/src/routes/notifications.ts`
- `apps/api/__tests__/userNotification.test.ts`

Modified:

- `apps/api/src/routes/v1.ts` — mounts `/api/v1/notifications`

The admin `Notification` model, admin broadcast routes, and support-ticket writes were not changed.

## Schema

Collection: `UserNotification`

| Field | Rule |
| --- | --- |
| userId | Required ObjectId, indexed |
| title | Required, max 150 |
| message | Required, max 1000 |
| category | payment, purchase, reminder, invitation, security, system |
| referenceType | Optional |
| referenceId | Optional |
| isRead | Default false |
| readAt | Set when marked read |
| isDeleted | Default false. Lists and counts ignore deleted rows |
| dedupeKey | Required. Unique together with userId |
| createdAt / updatedAt | Mongoose timestamps |

Indexes: unique `{ userId, dedupeKey }`, and `{ userId, isDeleted, createdAt }`.

## API

All routes require a bearer access token. Queries always include the caller’s `userId`.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/api/v1/notifications?page=&limit=` | Newest first. Page default 1, limit default 20, max 50. Soft-deleted rows omitted. |
| GET | `/api/v1/notifications/unread-count` | `{ count }` for this user |
| PATCH | `/api/v1/notifications/:id/read` | Sets `isRead` and `readAt`. 404 if missing, deleted, or owned by someone else. 400 if the id is not an ObjectId. |
| PATCH | `/api/v1/notifications/read-all` | Marks this user’s unread rows read. Returns `{ updated }` |
| DELETE | `/api/v1/notifications/:id` | Soft delete. Same 404/400 rules as read |

`UserNotificationService.notifyUser` creates one row. The same `userId` + `dedupeKey` returns the existing row and does not insert another. `notifyUsers` does that once per distinct user. A duplicate-key race is treated the same way.

## Tests and build

`NODE_ENV=test npx jest __tests__/userNotification.test.ts` — **PASS**, 6 tests.

Covered: invalid category, create, duplicate key, user isolation, newest-first pagination, mark read, mark all, soft delete, other user’s id, invalid id, unauthenticated list and unread-count (HTTP 401).

`npx tsc --noEmit` in `apps/api` — **PASS**.

Lint: `apps/api` has no lint script, so none was run.

## Remaining for Phase 2

- Notification screen, unread badge, and client calls to these APIs.
- Writing notifications from payment, purchase, reminder, invitation, and security events.
- User preference checks.
- FCM is still out of scope and is not working.
