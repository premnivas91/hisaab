# Hisaab live Atlas cleanup — Phase 2.2 backup and restore validation

Status: **PASS**. Production database `hisaab` was not modified. No cleanup was run.

## Backup

| Item | Value |
| --- | --- |
| Tool | `mongodump` / `mongorestore` (BSON, not JSON) |
| Taken at | 2026-11-26T10:23:51.475Z |
| Source database | `hisaab` |
| Cluster host | `hisaab.jej9sx4.mongodb.net` |
| Directory | `/home/admin_hts/hisaab-backups/atlas-fresh-2026-11-26T10-23-48Z` |
| Archive | `/home/admin_hts/hisaab-backups/atlas-fresh-2026-11-26T10-23-48Z.tar.gz` |
| SHA-256 | `97bcb24912af2df195f59f9b3c56838e04ac06e84e4885492d1858dc9e1c99cb` |
| Archive integrity | **PASS** (`gzip -t`) |
| Previous archive | Still present: `/home/admin_hts/hisaab-backups/atlas-2026-11-26T10-09-51-667Z.tar.gz` |

The dump directory includes each collection’s `.bson` data and `.metadata.json` index metadata.

## Source counts

Total documents: **160**.

PREMNIVAS P (`6af84745cb88c8b2d6d1c893`) was present before the dump: `ACTIVE`, `adminRole` `SUPER_ADMIN`, roles `CUSTOMER`, `ADMIN`, `SHOP_OWNER`.

| Collection | Documents | Indexes |
| --- | --- | --- |
| auditlogs | 58 | 9 |
| credidentries | 6 | 1 |
| creditentries | 2 | 8 |
| disputes | 0 | 10 |
| feedbacks | 2 | 11 |
| googleadconfigs | 1 | 2 |
| googleanalyticsconfigs | 0 | 1 |
| mobiledevices | 11 | 13 |
| notifications | 11 | 14 |
| otpchallenges | 0 | 4 |
| payments | 1 | 8 |
| pinrecoverychallenges | 0 | 6 |
| refreshtokens | 18 | 6 |
| registrationchallenges | 0 | 6 |
| shopcustomers | 3 | 9 |
| shopinvitations | 0 | 9 |
| shops | 27 | 6 |
| users | 20 | 11 |

## Restore

Target database: `hisaab_restore_validation_20261126`.

It did not exist before this restore. `mongorestore` used `--nsFrom hisaab.* --nsTo hisaab_restore_validation_20261126.*` and was not given `--drop`. The production database name was not the restore target.

The temporary database was left in place.

## Comparison

| Check | Result |
| --- | --- |
| Restored database name | `hisaab_restore_validation_20261126` |
| Collection names | Same 18 collections |
| Document counts | Match on every collection |
| Total documents | 160 = 160 |
| Index counts | Match on every collection |
| Index definitions | **PASS** after comparing name, key, unique, sparse, and TTL, ignoring list order |
| Retained Super Admin | Same id, name, `ACTIVE`, `SUPER_ADMIN`, same roles |
| BSON types on that user | `_id` is `ObjectId`. `mobile` and `pinHash` are strings. Values were not printed. |

An earlier unordered JSON compare reported definition differences on 11 collections. A second compare that sorted index descriptors found **0** differences. No index is missing.

## Production after the restore

A read of `hisaab` after the restore still shows database name `hisaab`, 20 users, and PREMNIVAS P `ACTIVE` / `SUPER_ADMIN`. No production documents, indexes, tokens, PM2 processes, Apache config, or application files were changed.

## Discrepancies

None that affect counts, indexes, or the retained Super Admin.

The temporary database `hisaab_restore_validation_20261126` is an extra database on the same Atlas cluster. It is not production. It was not deleted.

Cleanup of production is still not approved.
