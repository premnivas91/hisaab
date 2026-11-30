# Hisaab live Atlas cleanup — Phase 2 final deletion manifest

Status: **NOT APPROVED FOR EXECUTION. No production data was modified.**

This document is a read-only proposal. It does not authorize `delete`, `drop`, `update`, or `bulkWrite`.

## 1. Database identity

| Item | Value |
| --- | --- |
| Database | `hisaab` |
| Mode | Atlas, via the production backend configuration |
| Audit time | 2026-11-26T10:16:35.138Z |
| Follow-up reference read | same day, immediately after the audit (refresh tokens and devices) |
| Writes performed | None |

Counts at audit time:

| Collection | Count |
| --- | --- |
| users | 20 |
| shops | 27 |
| shopcustomers | 3 |
| creditentries | 2 |
| credidentries | 6 |
| payments | 1 |
| disputes | 0 |
| shopinvitations | 0 |
| notifications | 11 |
| mobiledevices | 11 |
| refreshtokens | 18 |
| otpchallenges | 0 |
| pinrecoverychallenges | 0 |
| registrationchallenges | 0 |
| feedbacks | 2 |
| auditlogs | 58 |
| googleadconfigs | 1 |
| googleanalyticsconfigs | 0 |

No invoice or bill collection exists. No `supporttickets` collection exists.

## 2. Retained Super Admin

| Field | Value |
| --- | --- |
| User ID | `6af84745cb88c8b2d6d1c893` |
| Name | PREMNIVAS P |
| Status | ACTIVE |
| adminRole | SUPER_ADMIN |
| roles | CUSTOMER, ADMIN, SHOP_OWNER |
| accountType | SHOP_OWNER |
| activeMode | CUSTOMER |
| primaryShopId | none |
| Shops owned | 0 |
| Last login | 2026-11-26T10:12:53.844Z |
| Explicit adminPermissions | empty array (role supplies Super Admin access) |

The credential fields were not printed. The user document itself is the record that must remain, including `pinHash` and the other auth fields stored on it.

Account-related rows that must remain:

- `mobiledevices` where `userId` is `6af84745cb88c8b2d6d1c893` (4): `6afbeb38de756e06214ff201`, `6afc2c66de756e06214ff202`, `6afc5371607ac4fb4de8eb5f`, `6afc5373607ac4fb4de8eb60`
- `refreshtokens` where `userId` is `6af84745cb88c8b2d6d1c893` (14). Four of those are not revoked: `6b052289c3be994ed3397f5b`, `6b05250dc3be994ed3397f6f`, `6b0806250b6595eca151915b`, and the rest of this user’s 14 tokens (10 already `isRevoked: true`).
- `auditlogs` where `actorId` is `6af84745cb88c8b2d6d1c893` (29), including the log that provisioned the other Super Admin. Those rows stay so the retained admin’s own history is not erased.

## 3. Additional Super Admin proposed for removal

| Field | Value |
| --- | --- |
| User ID | `6af85cf77f4c6e5d63ddac95` |
| Name | Thangamanikandan |
| Status | ACTIVE |
| adminRole | SUPER_ADMIN |
| roles | ADMIN, CUSTOMER |
| Shops, devices, refresh tokens, audit events as actor | 0 |

This user is included in the `users` deletion set below. Removing the user document does not remove the retained admin’s audit rows that mention this id.

## 4. Collection manifest

`creditentries` and `credidentries` are separate collections. They are not aliases.

`creditentries` fields: `_id`, `shopId`, `shopCustomerId`, `amountMinor`, `currency`, `description`, `effectiveDate`, `status`, `createdBy`, `createdAt`, `updatedAt`, `__v`, `reversalReason`, `reversedAt`, `reversedBy`. Both rows use `amountMinor` and point at shop `6af83bd899258fd50665a7b9`.

`credidentries` fields on the sampled documents are mixed. Some use `shopId`, `shopCustomerId`, `amountMinor`, `currency`, `description`, `status`. At least one uses `type: GIVE` and `amount` and has no `shopId`. This collection is not a Mongoose model in the current backend and has only the default `_id` index.

| Collection | Current | Retained | Proposed deletion | Deletion criteria | Dependencies | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| users | 20 | 1 | 19 | `_id` not equal to `6af84745cb88c8b2d6d1c893` | Referenced by shops.ownerId, devices, tokens, feedbacks.userId, auditlogs.actorId | High if the retained id is wrong. Another user, Nivas (`6af84716cb88c8b2d6d1c881`), has a different id and is in the deletion set. Do not match by mobile. |
| shops | 27 | 0 | 27 | every document; none has `ownerId` `6af84745cb88c8b2d6d1c893` | shopcustomers, creditentries, credidentries, payments | Shop names include test stores. Several `ownerId` values have no current user document. |
| shopcustomers | 3 | 0 | 3 | every document | shopId / customerId | None point at the retained user. One customerId (`6afc121d8039b430727c0d8d`) is not in `users`. |
| creditentries | 2 | 0 | 2 | `_id` in `6af83bd899258fd50665a7bd`, `6af83bd899258fd50665a7de` | shopId `6af83bd899258fd50665a7b9`, shopCustomerId `6af83bd899258fd50665a7bb` | Not the same collection as `credidentries`. |
| credidentries | 6 | 0 | 6 | every document in this collection only | shopId / shopCustomerId where present; one row has no shopId | Do not run this filter against `creditentries`. |
| payments | 1 | 0 | 1 | `_id` `6ae84540ce82f910d91d73a1` | shopId `6ae4964e8bfddfbd5a0b4d00` (no matching shop document), shopCustomerId `6ae83c27daf430cc09241f79` | Orphan already. `receivedBy` was not classified; re-read that field before delete and skip the row if it equals the retained user id. |
| disputes | 0 | 0 | 0 | no documents | — | Do not drop the collection or its indexes. |
| shopinvitations | 0 | 0 | 0 | no documents | — | Do not drop. |
| notifications | 11 | 0 expected, gate required | 11 only if the gate is empty | delete a document only when `targetUserIds` does not contain `6af84745cb88c8b2d6d1c893` | `createdBy`, `targetUserIds` | `userId` is not a field. Six of these ids were created by the retained admin as `ADMIN_NOTIFICATION_SENT` and are still proposed for deletion because they are outbound notices, not the admin account. Re-count the gate before delete. |
| mobiledevices | 11 | 4 | 7 | `userId` not equal to `6af84745cb88c8b2d6d1c893` | userId | Several userIds are not in `users`. |
| refreshtokens | 18 | 14 | 4 | `userId` not equal to `6af84745cb88c8b2d6d1c893` | userId, tokenHash | Live count is 18. The backup file has 17. One token was created after the backup. |
| otpchallenges | 0 | 0 | 0 | no documents | — | Do not drop. Required auth collection and indexes stay. |
| pinrecoverychallenges | 0 | 0 | 0 | no documents | — | Do not drop. |
| registrationchallenges | 0 | 0 | 0 | no documents | — | Do not drop. |
| feedbacks | 2 | 0 | 2 | `_id` `6afadf27b5b16e33535cfe61` (userId `6afaddb1176d2601f2a29b77`), `_id` `6afadf27b5b16e33535cfe8b` (userId `6afadf27b5b16e33535cfe6f`) | userId | Neither user is the retained admin. |
| auditlogs | 58 | 29 | 29 | `actorId` not equal to `6af84745cb88c8b2d6d1c893` | actorId, entityId, shopId | Kept rows still mention users and shops that this manifest deletes. That is intentional history for the retained admin. |
| googleadconfigs | 1 | 1 | 0 | none | application config | Do not delete. |
| googleanalyticsconfigs | 0 | 0 | 0 | none | application config | Do not drop. |

### Users proposed for deletion (19)

`6af83bd899258fd50665a7b7`, `6af84716cb88c8b2d6d1c881`, `6af85cf77f4c6e5d63ddac95`, `6afaddb1176d2601f2a29b77`, `6afadf27b5b16e33535cfe6f`, `6afc06ced95fbed06790e86e`, `6afc121d8039b430727c0d92`, `6afc1223c564c9f22228047c`, `6afc1223c564c9f22228047e`, `6afc1223c564c9f22228047f`, `6afc1224c564c9f222280481`, `6afc1224c564c9f222280483`, `6afc1224c564c9f222280487`, `6afc1225c564c9f222280488`, `6afc1225c564c9f22228048a`, `6afc122c4465fbbe2fc06c98`, `6afc3280c8c74f4c83ca8056`, `6afc3280c8c74f4c83ca8057`, `6afc3281c8c74f4c83ca805a`.

The second id is Thangamanikandan.

### Shops proposed for deletion (27)

`6af83bd899258fd50665a7b9`, `6afb03ef89980dcdf0787646`, `6afb040c31c6748ac8fb2158`, `6afb043554ff2ec48008d168`, `6afb0450891fb00579fae65e`, `6afb04b8fbf8b8d7ec6ee2ad`, `6afb04f2538c8d53152bb436`, `6afbf96b92f86a767a13c7e0`, `6afbfa0f26da273baaea6f9a`, `6afc06ced95fbed06790e879`, `6afc06ced95fbed06790e87a`, `6afc0771d68bae1cefc12fed`, `6afc0771d68bae1cefc12fee`, `6afc0777a38dd35efdcbb578`, `6afc1186e588f49dcdd23cbd`, `6afc1186e588f49dcdd23cc0`, `6afc12164cb455c438032ce8`, `6afc12174cb455c438032ceb`, `6afc121d8039b430727c0d93`, `6afc121d8039b430727c0d94`, `6afc122c4465fbbe2fc06c99`, `6afc31b895c31f1440142c67`, `6afc31e62d46eba41e2afb25`, `6afc323f42e62d645dd5c6dd`, `6afc3265ed85f3e60db5c8d1`, `6afc3280c8c74f4c83ca8058`, `6afc3281c8c74f4c83ca805b`.

### Shop customers, devices, and tokens

Shop customers, all proposed for deletion: `6af83bd899258fd50665a7bb`, `6afc121d8039b430727c0d8e`, `6afc3281c8c74f4c83ca805c`.

Devices proposed for deletion (`userId` is not the retained admin): `6ae4964e1a26f86df2e9c621`, `6ae4964e8bfddfbd5a0b4d1f`, `6afc06ced95fbed06790e871`, `6afc06ced95fbed06790e876`, `6afc07520dc411c31bd9e911`, `6afc0771d68bae1cefc12fea`, `6afc121d8039b430727c0d90`.

Refresh tokens proposed for deletion: `6afc06ced95fbed06790e872`, `6afc06ced95fbed06790e877`, `6afc0771d68bae1cefc12feb`, `6afc121d8039b430727c0d91`.

## 5. Dependency notes

- The retained user owns no shop and is not a `shopcustomers.customerId`.
- Many shop `ownerId` values and some device `userId` values do not exist in `users`. Deleting shops does not require those users to exist.
- Audit rows kept for the retained admin point at user and shop ids that this manifest deletes. The rows remain.
- Safe order, if this manifest is later approved: financial and link rows (`payments`, `creditentries`, `credidentries`, `shopcustomers`), then `shops`, then `feedbacks`, `notifications` (after the targetUserIds gate), `mobiledevices`, `refreshtokens`, other users’ `auditlogs`, then `users` except the retained id. Do not drop empty collections.

## 6. Expected counts after this manifest

| Collection | Expected count |
| --- | --- |
| users | 1 |
| shops | 0 |
| shopcustomers | 0 |
| creditentries | 0 |
| credidentries | 0 |
| payments | 0 |
| notifications | 0, unless the targetUserIds gate retains any |
| mobiledevices | 4 |
| refreshtokens | 14, unless new tokens appear before execution |
| feedbacks | 0 |
| auditlogs | 29 |
| googleadconfigs | 1 |
| googleanalyticsconfigs | 0 |
| disputes, shopinvitations, otpchallenges, pinrecoverychallenges, registrationchallenges | 0, collections and indexes still present |

## 7. Backup verification

Archive: `/home/admin_hts/hisaab-backups/atlas-2026-11-26T10-09-51-667Z.tar.gz`

| Check | Result |
| --- | --- |
| `gzip -t` | **PASS** |
| Collection coverage | **PASS** for the 18 collections that existed at backup time. Same names as the live database. |
| Document counts vs live | **FAIL** as a current snapshot. `refreshtokens` backup has 17 lines; live count is 18. The retained user’s `lastLoginAt` is also later than the backup. Every other collection’s backup line count still matches the live count from this audit. |
| Restore into a separate database | **NOT TESTED** |
| Restorable claim | Not made. The archive is intact, but it is not a proven restore and it is one refresh token behind production. |

## 8. Risks and unresolved items

1. Refresh-token drift. Re-read `refreshtokens` immediately before any future delete and keep every token whose `userId` is the retained id.
2. `payments.receivedBy` was not printed. Skip that payment if `receivedBy` is the retained user.
3. `notifications.targetUserIds` was not enumerated. Do not delete a notification that includes the retained user id.
4. `credidentries` has two document shapes. Delete only inside that collection.
5. Empty auth and config collections must not be dropped.
6. A newer backup should be taken before any later execution, because this archive is already stale for `refreshtokens` and has not been restore-tested.

## 9. Production statement

No production data was modified. Apache, PM2, backend code, frontend files, and other hosted applications were not changed. This manifest was not executed.
