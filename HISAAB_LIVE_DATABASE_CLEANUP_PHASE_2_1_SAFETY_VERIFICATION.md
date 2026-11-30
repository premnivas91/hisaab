# Hisaab live Atlas cleanup — Phase 2.1 safety verification

Status: **READ ONLY. No production data was modified. Deletion is not approved.**

Audit time: 2026-11-26T10:20:18.973Z. Database: `hisaab` (Atlas).

Retained account reconfirmed: **PREMNIVAS P**, `6af84745cb88c8b2d6d1c893`, status `ACTIVE`, `adminRole` `SUPER_ADMIN`, roles `CUSTOMER`, `ADMIN`, `SHOP_OWNER`.

## Updated live counts

Unchanged from the Phase 2 audit except that `refreshtokens` remains 18 (the older archive still has 17).

| Collection | Live count |
| --- | --- |
| users | 20 |
| shops | 27 |
| shopcustomers | 3 |
| creditentries | 2 |
| credidentries | 6 |
| payments | 1 |
| notifications | 11 |
| mobiledevices | 11 |
| refreshtokens | 18 |
| feedbacks | 2 |
| auditlogs | 58 |
| googleadconfigs | 1 |
| googleanalyticsconfigs | 0 |
| disputes, shopinvitations, otpchallenges, pinrecoverychallenges, registrationchallenges | 0 |

## Payments

One live payment. `receivedBy` is **not** the retained user.

| Document | receivedBy | shopId | shopCustomerId | Relationship |
| --- | --- | --- | --- | --- |
| `6ae84540ce82f910d91d73a1` | `6ae4964e8bfddfbd5a0b4cf3` | `6ae4964e8bfddfbd5a0b4d00` | `6ae83c27daf430cc09241f79` | `FINALIZED`, method `CASH`. `createdBy` is empty. The shop id is not in `shops`. The `receivedBy` user is not in `users`. The shop-customer id is not in `shopcustomers`. |

Preserve count: **0**. Proposed deletion: this one id. It does not belong to PREMNIVAS P.

## Notifications

Live count: **11**. Documents whose `targetUserIds` contains `6af84745cb88c8b2d6d1c893`: **none**.

| Id | Audience | targetUserIds size | Contains retained id | createdBy is retained user | Title |
| --- | --- | --- | --- | --- | --- |
| `6afadf27b5b16e33535cfe63` | SELECTED_USERS | 1 | no | no | Feedback received |
| `6afadf27b5b16e33535cfe8d` | SELECTED_USERS | 1 | no | no | Feedback received |
| `6afadf27b5b16e33535cfec0` | SELECTED_USERS | 1 | no | no | Ticket status |
| `6afadf27b5b16e33535cfec7` | SELECTED_USERS | 1 | no | no | Ticket response |
| `6afadf27b5b16e33535cfed4` | SELECTED_USERS | 1 | no | no | Ticket status |
| `6afc044d7540d1dfd9a9cad5` | ALL_USERS | 0 | no | yes | TEST |
| `6afc2c7eb549311ed1a2d4bb` | ALL_USERS | 0 | no | yes | TEST |
| `6afc2cb4b549311ed1a2d4d7` | ALL_USERS | 0 | no | yes | HI |
| `6afc37858e0d05ce16be80c5` | ALL_USERS | 0 | no | yes | HI |
| `6afc53d91efad7a9800a422c` | ALL_USERS | 0 | no | yes | TEST |
| `6afc53f61efad7a9800a4258` | ALL_USERS | 0 | no | yes | test |

Preserve count under the `targetUserIds` rule: **0**. Proposed deletion: all 11 ids above.

The six `ALL_USERS` rows were created by PREMNIVAS P, but the id list is empty, so they are not targeted at that account by id. The audit rows that record sending them stay (see audit section). Deleting the notification documents removes those test broadcasts, not the admin user.

## Refresh tokens

Live count: **18**. None were revoked or deleted by this audit.

### Belonging to PREMNIVAS P (14) — preserve

None are past `expiresAt`. Three are still valid sessions (`isRevoked: false`):

| Id | isRevoked | expiresAt |
| --- | --- | --- |
| `6b052289c3be994ed3397f5b` | false | 2026-12-01T05:37:13.295Z |
| `6b05250dc3be994ed3397f6f` | false | 2026-12-01T05:47:57.033Z |
| `6b0806250b6595eca151915b` | false | 2026-12-03T10:12:53.893Z |

Eleven more belong to the same user, are not expired, and are already `isRevoked: true`. They are not live sessions. They stay because they are that account’s token records, not another user’s:

`6b05250fc3be994ed3397f7d`, `6b052522c3be994ed3397f84`, `6b052b1ec3be994ed33980d5`, `6b053349c3be994ed3398165`, `6b053aa1c3be994ed339818c`, `6b053f5bc3be994ed33981d6`, `6b0543e4c3be994ed3398266`, `6b0568115d05c1da6ad8b93c`, `6b0801580b6595eca1518cd4`, `6b0801bf0b6595eca1518ce0`, `6b0801fd0b6595eca1518ced`.

### Unrelated (4) — proposed deletion

All four `userId` values are absent from `users`. None are the retained account. `expiresAt` is missing, so they are not classified as expired.

| Id | userId | isRevoked | Class |
| --- | --- | --- | --- |
| `6afc06ced95fbed06790e872` | `6afc06ced95fbed06790e870` | false | orphaned, not expired |
| `6afc06ced95fbed06790e877` | `6afc06ced95fbed06790e873` | false | orphaned, not expired |
| `6afc0771d68bae1cefc12feb` | `6afc0771d68bae1cefc12fe7` | true | orphaned, revoked, not expired |
| `6afc121d8039b430727c0d91` | `6afc121d8039b430727c0d8d` | true | orphaned, revoked, not expired |

The two unrevoked orphan tokens could still authenticate a user document that no longer exists. They are proposed for deletion only after approval. They were not changed in this audit.

Query to preserve: `userId` equals `6af84745cb88c8b2d6d1c893`. Query to delete: `userId` not equal to that id. Re-read immediately before any future delete, because this collection already changed after the old archive.

## Mobile devices

Four of 11 are retained because `userId` is PREMNIVAS P. No other device is retained.

| Id | userId | status | platform | Why retained |
| --- | --- | --- | --- | --- |
| `6afbeb38de756e06214ff201` | `6af84745cb88c8b2d6d1c893` | ONLINE | ANDROID | This user’s device. Last heartbeat 2026-11-17. |
| `6afc2c66de756e06214ff202` | `6af84745cb88c8b2d6d1c893` | ONLINE | ANDROID | This user’s device. Last heartbeat 2026-11-17. |
| `6afc5371607ac4fb4de8eb5f` | `6af84745cb88c8b2d6d1c893` | ONLINE | ANDROID | This user’s device. Registered 2026-11-17. |
| `6afc5373607ac4fb4de8eb60` | `6af84745cb88c8b2d6d1c893` | ONLINE | ANDROID | This user’s device. Registered 2026-11-17. |

Proposed deletion (other users, and those users are not in `users`): `6ae4964e1a26f86df2e9c621`, `6ae4964e8bfddfbd5a0b4d1f`, `6afc06ced95fbed06790e871`, `6afc06ced95fbed06790e876`, `6afc07520dc411c31bd9e911`, `6afc0771d68bae1cefc12fea`, `6afc121d8039b430727c0d90`.

## Audit logs

58 logs. There is no `userId` field. References are `actorId`, `entityId`, `shopId`, and `metadata`.

A log is retained when `actorId` is `6af84745cb88c8b2d6d1c893`, or `entityId` is that id, or `metadata` contains that id.

That set is **29** documents. Every one of them has `actorId` equal to PREMNIVAS P. One of them also has `entityId` equal to that same user (`6af861213d7d0500d2492c54`, `ADMIN_PIN_ISSUED` on the retained account). No log written by another actor mentions this user in `actorId`, `entityId`, `shopId`, or `metadata`.

The other **29** logs are other actors acting on other users, shops, credit rows, or feedback. They do not document activity on the retained account, so they are proposed for deletion. They are not removed only because the actor is someone else; they were checked for any reference to the retained id and have none.

Preserve query: `actorId` or `entityId` equals `6af84745cb88c8b2d6d1c893`, or metadata contains that id. Delete query: documents that match none of those.

## Cross-collection dependencies

Checked against the retained id and against existing `users` and `shops`.

| Link | Finding |
| --- | --- |
| users | Retained user owns no shop (`primaryShopId` empty). The other 19 users, including `6af85cf77f4c6e5d63ddac95`, are still proposed for deletion. |
| shops | 27 shops. None have `ownerId` `6af84745cb88c8b2d6d1c893`. Several `ownerId` values are not in `users`. |
| shopcustomers | 3 rows. None use the retained user as `customerId`. One `customerId` (`6afc121d8039b430727c0d8d`) is not in `users`. |
| creditentries | 2 rows. Both use shop `6af83bd899258fd50665a7b9` and shop customer `6af83bd899258fd50665a7bb`. No reference to the retained user. |
| credidentries | Separate collection, 6 rows, mixed shape (`amountMinor` or `amount`/`type`). No reference to the retained user. Not the same as `creditentries`. |
| payments | The only row is orphaned, as listed above. `receivedBy` is not the retained user. |
| notifications | No `targetUserIds` entry is the retained user. Six rows were created by that user as empty-target broadcasts. |
| mobiledevices | 4 rows point at the retained user. 7 point at users that are not in `users`. |
| refreshtokens | 14 point at the retained user. 4 point at users that are not in `users`. |
| feedbacks | 2 rows. `userId` values `6afaddb1176d2601f2a29b77` and `6afadf27b5b16e33535cfe6f`. Neither is the retained user. |
| auditlogs | 29 rows are the retained user’s own actions. 29 others do not mention that user. |

Nothing in shops, ledger rows, payments, feedback, or other users’ audit logs depends on keeping PREMNIVAS P’s business data, because that account has no shop and no ledger rows.

## Updated manifest counts

| Collection | Now | Retain | Proposed deletion | Criteria |
| --- | --- | --- | --- | --- |
| users | 20 | 1 | 19 | `_id` is not `6af84745cb88c8b2d6d1c893` |
| shops | 27 | 0 | 27 | all documents |
| shopcustomers | 3 | 0 | 3 | all documents |
| creditentries | 2 | 0 | 2 | both ids from Phase 2 |
| credidentries | 6 | 0 | 6 | all documents in this collection only |
| payments | 1 | 0 | 1 | `6ae84540ce82f910d91d73a1` only |
| notifications | 11 | 0 | 11 | the 11 ids in this report |
| mobiledevices | 11 | 4 | 7 | keep the four ids whose `userId` is the retained user |
| refreshtokens | 18 | 14 | 4 | keep every token whose `userId` is the retained user |
| feedbacks | 2 | 0 | 2 | both feedback ids from Phase 2 |
| auditlogs | 58 | 29 | 29 | keep logs that reference the retained user, as defined above |
| googleadconfigs | 1 | 1 | 0 | do not delete |
| empty auth and analytics collections | 0 | 0 | 0 | do not drop |

Expected post-cleanup counts match the Retain column. Empty collections remain so indexes stay.

## Backup

`/home/admin_hts/hisaab-backups/atlas-2026-11-26T10-09-51-667Z.tar.gz` is **not** a current backup. It still has 17 refresh-token lines while production has 18. Restore of that archive was **NOT TESTED**. Do not treat it as restore-ready. Do not overwrite it.

Before any later cleanup, and only after a separate approval to take a new backup:

1. Export every collection and index definition to a new timestamped directory under `/home/admin_hts/hisaab-backups/`. Leave the existing archive in place.
2. Check archive integrity with `gzip -t` or `tar -tzf`.
3. Restore that new archive into a different database name, not `hisaab`.
4. Compare collection counts and index names with production.
5. Drop only the temporary database after the comparison. Do not write to `hisaab` during that test.

That procedure was not run in this phase.

## Unresolved risks

1. Two orphan refresh tokens are unrevoked. They are proposed for deletion, but they were left untouched. A future delete must re-read the collection first.
2. Six notifications created by the retained user are proposed for deletion because `targetUserIds` is empty. Their send events remain in the 29 kept audit logs. If those broadcast documents must stay, say so before approval.
3. Eleven revoked tokens for the retained user are preserved even though they are not live sessions.
4. The old backup is stale and restore is not proven.
5. `credidentries` still has two document shapes. Any future delete must name that collection explicitly.

No cleanup script was run. Services, credentials, indexes, and configuration were not changed.
