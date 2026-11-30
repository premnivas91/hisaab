# Hisaab live database cleanup preview

Status: **STOP. No documents were deleted.**

Generated: 26 Nov 2026, 10:09 UTC.

Connected database: `hisaab` on MongoDB Atlas (`DB_MODE=atlas`). The backend database name matches this database. Connection strings, PINs, password hashes, and JWT material are not included here.

## Backup

| Item | Value |
| --- | --- |
| Method | Read-only export of every discovered collection to newline-delimited JSON, plus `indexes.json` |
| Time | 2026-11-26T10:09:54.085Z |
| Directory | `/home/admin_hts/hisaab-backups/atlas-2026-11-26T10-09-51-667Z` |
| Archive | `/home/admin_hts/hisaab-backups/atlas-2026-11-26T10-09-51-667Z.tar.gz` (14171 bytes, mode 600) |
| Integrity | **PASS** — `gzip -t` succeeded. Each `.ndjson` line count matches the live collection count (159 documents). |
| Restore | Files can be reinserted with a controlled import. A restore into a second database was **NOT TESTED**, so a live restore has not been proven. Indexes are recorded in `indexes.json` and were not dropped. |

`mongodump` was not used. This export is the recovery copy for this preview.

## Super Admin identity — ambiguous

Authorization in `admin.service.ts` treats a user as Super Admin when `adminRole` is `SUPER_ADMIN`, or when `roles` contains `ADMIN` and `adminRole` is unset.

Two **ACTIVE** users have `adminRole: SUPER_ADMIN`. Neither owns a shop. They are not the same account.

| Id | Name | Roles | Account type | Created | Last login | Refresh tokens | Devices | Audit events as actor |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `6af84745cb88c8b2d6d1c893` | PREMNIVAS P | CUSTOMER, ADMIN, SHOP_OWNER | SHOP_OWNER | 2026-11-14 | 2026-11-26 | 13 | 4 | 29 |
| `6af85cf77f4c6e5d63ddac95` | Thangamanikandan | ADMIN, CUSTOMER | CUSTOMER | 2026-11-14 | none | 0 | 0 | 0 |

Mobile numbers are omitted. Both accounts have an empty explicit `adminPermissions` array. Effective Super Admin permissions come from `adminRole`, not from that array.

**Phase 4 is blocked until you name which account to preserve.** Preserving both would leave a second admin login, which does not match “exactly the intended Super Admin account remains.” Preserving only one would delete the other admin.

## Users

20 users total: 17 `ACTIVE`, 3 `DEACTIVATED`.

Role membership (a user can have more than one role): CUSTOMER 20, SHOP_OWNER 8, ADMIN 2. Both admins also have CUSTOMER. One admin also has SHOP_OWNER.

## Collection manifest

Preserve counts below assume **one** Super Admin is chosen later. They are not an approval to delete.

| Collection | Existing | Preserve (proposal) | Planned deletion (proposal) | Notes |
| --- | --- | --- | --- | --- |
| users | 20 | 1 | 19 | The preserved document is the Super Admin you select. Includes retailer, customer, and the other Super Admin. |
| shops | 27 | 0 | 27 | 13 ACTIVE, 9 ARCHIVED, 5 with no status. 24 distinct `ownerId` values. Neither Super Admin owns a shop. |
| shopcustomers | 3 | 0 | 3 | Shop–customer links. |
| creditentries | 2 | 0 | 2 | Credit ledger rows. |
| credidentries | 6 | 0 | 6 | Extra collection, not a current Mongoose model. Only the default `_id` index. Treated as leftover business/test data. |
| payments | 1 | 0 | 1 | Payment row. |
| disputes | 0 | 0 | 0 | Keep the collection and its 10 indexes. |
| shopinvitations | 0 | 0 | 0 | Keep collection and 9 indexes. |
| notifications | 11 | 0 | 11 | User/shop notifications. |
| mobiledevices | 11 | only the chosen admin’s devices | the rest | Chosen admin has 4 or 0 devices. See table above. |
| refreshtokens | 17 | only the chosen admin’s tokens | the rest | Chosen admin has 13 or 0 tokens. |
| otpchallenges | 0 | 0 | 0 | Keep collection and indexes. |
| pinrecoverychallenges | 0 | 0 | 0 | Keep collection and indexes. |
| registrationchallenges | 0 | 0 | 0 | Keep collection and indexes. |
| feedbacks | 2 | 0 | 2 | User feedback. No `supporttickets` collection exists. |
| auditlogs | 58 | logs whose `actorId` is the preserved Super Admin | the rest | Proposal only. PREMNIVAS P has 29. Thangamanikandan has 0. |
| googleadconfigs | 1 | 1 | 0 | Application configuration. |
| googleanalyticsconfigs | 0 | 0 | 0 | Keep the empty config collection and its index. |

No invoice or bill collection was found. Pending balances are fields on shop/customer documents, not a separate collection.

Indexes are not in the deletion plan. Collections will not be dropped.

## What stays, once you choose one Super Admin

- That user’s document, `adminRole: SUPER_ADMIN`, roles, status, and credential fields (`pinHash` and related auth fields). Credentials will not be rewritten.
- That user’s refresh tokens and device rows, so an existing admin session is not the thing being cleared. Other users’ tokens will be removed so old sessions cannot continue.
- `googleadconfigs` and `googleanalyticsconfigs`.
- Empty auth-challenge collections and all indexes.
- Audit logs authored by the preserved Super Admin, under the proposal above.

## What this preview does not do

No `deleteMany`, no drops, and no credential changes were run.

Reply with the id to **preserve**:

- `6af84745cb88c8b2d6d1c893` (PREMNIVAS P), or
- `6af85cf77f4c6e5d63ddac95` (Thangamanikandan), or
- both, if both admin logins must remain.

Deletion will not start until you approve that choice and this manifest.
