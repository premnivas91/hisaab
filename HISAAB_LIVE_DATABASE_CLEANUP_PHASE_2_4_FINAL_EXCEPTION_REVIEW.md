# Hisaab live Atlas cleanup — Phase 2.4 exception review

Status: **READ ONLY.** Production data was not modified. Tokens were not revoked. The Phase 2.3 deletion list was not executed.

Read time: 2026-11-26T10:31:43.182Z. Database: `hisaab`.

All 111 Phase 2.3 deletion ids are still present. None are missing.

## Notifications (11)

There is no separate `type` field on these documents. Audience and channel are the type fields that exist.

### Six test broadcasts created by PREMNIVAS P

`createdBy` is `6af84745cb88c8b2d6d1c893` on each. `targetAudience` is `ALL_USERS`. `targetUserIds` is empty. Channel is `ALL`. Status is `SENT`.

| `_id` | Created | Title | Body |
| --- | --- | --- | --- |
| `6afc044d7540d1dfd9a9cad5` | 2026-11-17T07:37:49.506Z | TEST | TEST |
| `6afc2c7eb549311ed1a2d4bb` | 2026-11-17T10:29:18.547Z | TEST | TEST |
| `6afc2cb4b549311ed1a2d4d7` | 2026-11-17T10:30:12.683Z | HI | HI |
| `6afc37858e0d05ce16be80c5` | 2026-11-17T11:16:21.230Z | HI | HI |
| `6afc53d91efad7a9800a422c` | 2026-11-17T13:17:13.555Z | TEST | TEST |
| `6afc53f61efad7a9800a4258` | 2026-11-17T13:17:42.515Z | test | test |

These are admin send tests, not account records. They do not name him in `targetUserIds`. They remain safe to delete. The audit rows that record the sends stay in the 29 retained logs.

### Five other notifications

All are `SELECTED_USERS`, channel `IN_APP`, status `SENT`. None include PREMNIVAS P in `targetUserIds` or `createdBy`.

| `_id` | Created | Created by | Target | Purpose |
| --- | --- | --- | --- | --- |
| `6afadf27b5b16e33535cfe63` | 2026-11-16T10:47:03.105Z | `6afaddb1176d2601f2a29b77` | same user | Acknowledgement of feedback ticket FB-75998, “Delayed UPI Payment Reflection”. |
| `6afadf27b5b16e33535cfe8d` | 2026-11-16T10:47:03.295Z | `6afadf27b5b16e33535cfe6f` | same user | Acknowledgement of feedback ticket FB-01998, “Bluetooth Thermal Bill Printing Support”. |
| `6afadf27b5b16e33535cfec0` | 2026-11-16T10:47:03.545Z | `6afadf27b5b16e33535cfe99` | `6afaddb1176d2601f2a29b77` | Ticket FB-75998 moved to in progress. |
| `6afadf27b5b16e33535cfec7` | 2026-11-16T10:47:03.572Z | `6afadf27b5b16e33535cfe99` | `6afaddb1176d2601f2a29b77` | Support reply on ticket FB-75998. |
| `6afadf27b5b16e33535cfed4` | 2026-11-16T10:47:03.652Z | `6afadf27b5b16e33535cfe99` | `6afaddb1176d2601f2a29b77` | Ticket FB-75998 marked resolved. |

The creator `6afadf27b5b16e33535cfe99` is not a current user. The two target users are both on the Phase 2.3 user deletion list. These five notices only serve those other accounts and the two feedback documents that are also on the deletion list. They are safe to delete. They do not support PREMNIVAS P’s login or admin role.

## Unrevoked orphan refresh tokens

Neither token was revoked by this review.

| `_id` | userId | User still exists | isRevoked | expiresAt | Created |
| --- | --- | --- | --- | --- | --- |
| `6afc06ced95fbed06790e872` | `6afc06ced95fbed06790e870` | no | false | not set | 2026-11-17T07:48:30.343Z |
| `6afc06ced95fbed06790e877` | `6afc06ced95fbed06790e873` | no | false | not set | 2026-11-17T07:48:30.448Z |

There is no expiry time on either document. They are not expired by a stored `expiresAt`. They also do not belong to PREMNIVAS P. They remain deletion candidates because the users they name are gone. They were not changed.

## Dependency check on the 111 ids

Every proposed id still exists: users 19, shops 27, shop customers 3, credit entries 2, credi entries 6, payments 1, notifications 11, devices 7, refresh tokens 4, feedbacks 2, audit logs 29.

No shop `ownerId`, payment `receivedBy`, device `userId`, refresh-token `userId`, feedback `userId`, credit `createdBy`, or audit `actorId` / `entityId` in that set is PREMNIVAS P.

Two kinds of reference to him do exist, and both were already the reason those rows are deletions rather than a reason to keep them:

- The six test notifications above have `createdBy` equal to `6af84745cb88c8b2d6d1c893`.
- User `6af85cf77f4c6e5d63ddac95` (Thangamanikandan) has `assignedBy` equal to `6af84745cb88c8b2d6d1c893`. That records who assigned the extra Super Admin. Deleting that user document removes the pointer. It does not change PREMNIVAS P’s own document.

No deletion id has gained ownership of a shop, payment, device, or token belonging to him since the Phase 2.3 read.

## Conclusion

The Phase 2.3 list does not need a new exception. The six broadcasts are test messages he sent. The other five are feedback-ticket notices for other users who are also proposed for removal. The two unrevoked tokens have no expiry and name users that are not in `users`.

Production data was not modified. Deletion is still not approved.
