# Hisaab live Atlas cleanup — Phase 2.5 pre-delete validation

Status: **PASS**. Production records were not deleted or updated. Deletion was not executed.

Audit time: 2026-11-26T10:36:24.533Z. Database name confirmed: `hisaab`.

## 1. Fresh backup

| Item | Value |
| --- | --- |
| Directory | `/home/admin_hts/hisaab-backups/atlas-predelete-2026-11-26T10-36-11Z` |
| Archive | `/home/admin_hts/hisaab-backups/atlas-predelete-2026-11-26T10-36-11Z.tar.gz` |
| SHA-256 | `7403d9442bbcf7ceab666421389b9f8673c1815c52dc0106bc4b12f802360f98` |
| Integrity | **PASS** (`gzip -t` before the audit continued) |
| Contents | `mongodump` BSON for all 18 collections, including index metadata |
| Older archives | Not overwritten. The 10:09 and 10:23 archives are still in place. |
| Previous restore database | `hisaab_restore_validation_20261126` was not deleted |

## 2. Restore validation

| Item | Value |
| --- | --- |
| Restore database | `hisaab_restore_validation_20261126_p25` |
| Method | `mongorestore` with `--nsFrom hisaab.* --nsTo hisaab_restore_validation_20261126_p25.*` and no `--drop` |
| Collections | 18 source, 18 restored |
| Documents | 160 source, 160 restored |
| Index definitions | **PASS**. Name, key, unique, sparse, and TTL match on every collection. |
| PREMNIVAS P in the restore | `6af84745cb88c8b2d6d1c893`, `ACTIVE`, `SUPER_ADMIN` |

The temporary database was left in place.

## 3. Live counts

Live counts match the Phase 2.3 snapshot and this new backup. No collection drifted.

| Collection | Live | Restored | Phase 2.3 delete | Retain |
| --- | --- | --- | --- | --- |
| users | 20 | 20 | 19 | 1 |
| shops | 27 | 27 | 27 | 0 |
| shopcustomers | 3 | 3 | 3 | 0 |
| creditentries | 2 | 2 | 2 | 0 |
| credidentries | 6 | 6 | 6 | 0 |
| payments | 1 | 1 | 1 | 0 |
| notifications | 11 | 11 | 11 | 0 |
| mobiledevices | 11 | 11 | 7 | 4 |
| refreshtokens | 18 | 18 | 4 | 14 |
| feedbacks | 2 | 2 | 2 | 0 |
| auditlogs | 58 | 58 | 29 | 29 |
| googleadconfigs | 1 | 1 | 0 | 1 |
| googleanalyticsconfigs | 0 | 0 | 0 | 0 |
| disputes | 0 | 0 | 0 | 0 |
| shopinvitations | 0 | 0 | 0 | 0 |
| otpchallenges | 0 | 0 | 0 | 0 |
| pinrecoverychallenges | 0 | 0 | 0 | 0 |
| registrationchallenges | 0 | 0 | 0 | 0 |
| Total | 160 | 160 | 111 | 49 |

`creditentries` and `credidentries` were compared separately. `googleadconfigs` is not in the deletion set.

## 4. Retained account

PREMNIVAS P on production is still `ACTIVE` with `adminRole: SUPER_ADMIN` and roles `CUSTOMER`, `ADMIN`, `SHOP_OWNER`. The ObjectId is unchanged.

| Check | Result |
| --- | --- |
| 14 retained refresh tokens | All 14 exist and `userId` is still `6af84745cb88c8b2d6d1c893` |
| 4 retained devices | All 4 exist and `userId` is still that id |
| Audit logs that reference him as actor or entity | 29 |
| Other Super Admin | Only Thangamanikandan, `6af85cf77f4c6e5d63ddac95`, still `ACTIVE` |
| Six test broadcasts | Still `createdBy` him, still on the deletion list |
| Five feedback notifications | Still targeted at other users, still on the deletion list |
| Orphan tokens `6afc06ced95fbed06790e872` and `6afc06ced95fbed06790e877` | Still unrevoked, `expiresAt` still unset, user ids still absent from `users` |

## 5. Deletion ids

All 111 Phase 2.3 ids still exist. None are missing.

Documents in that set that mention his id are the same exceptions already accepted in Phase 2.4:

- Thangamanikandan’s user document, `assignedBy` is PREMNIVAS P.
- The six test notifications, `createdBy` is PREMNIVAS P.

No shop, payment, device, refresh token, feedback row, credit row, or other-actor audit log in the deletion set is owned by him. No new users, shops, payments, or ledger rows appeared. The deletion list was not expanded.

## 6. Differences from Phase 2.3

None. Live total is still 160. Proposed deletions remain 111. Expected documents after that exact list remain 49.

## Final status

**PASS** for backup, restore, id revalidation, and protection of PREMNIVAS P.

Production deletion was not run. It still needs a separate explicit confirmation.
