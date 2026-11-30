# Hisaab live Atlas cleanup — Phase 2.3 final approval manifest

Status: **NOT EXECUTED.** Production data was not modified. This list is waiting for explicit approval.

Read time: 2026-11-26T10:26:52.229Z. Database: `hisaab`. Live total: **160** documents, same as the verified backup.

## Recovery reference

| Item | Value |
| --- | --- |
| Archive | `/home/admin_hts/hisaab-backups/atlas-fresh-2026-11-26T10-23-48Z.tar.gz` |
| SHA-256 | `97bcb24912af2df195f59f9b3c56838e04ac06e84e4885492d1858dc9e1c99cb` |
| Restore database | `hisaab_restore_validation_20261126` (left in place) |
| Older archive | `/home/admin_hts/hisaab-backups/atlas-2026-11-26T10-09-51-667Z.tar.gz` (left in place, 159 documents) |

Every document proposed below was present when the 160-document backup was taken. Live collection counts at 10:26 UTC match that backup. No new document appeared after the backup.

## 159 versus 160

The older archive has 159 documents because `refreshtokens` had 17 rows. The verified backup and the live database have **18**.

The additional document is a refresh token that must be **kept**:

| Field | Value |
| --- | --- |
| Collection | `refreshtokens` |
| `_id` | `6b0806250b6595eca151915b` |
| userId | `6af84745cb88c8b2d6d1c893` (PREMNIVAS P) |
| Created | 2026-11-26T10:12:53.896Z |
| Expires | 2026-12-03T10:12:53.893Z |
| isRevoked | false |
| In the 160-document backup | yes |
| In the older 159-document archive | no |

It is his current unrevoked session token. It is not a deletion candidate.

No other collection differs between the 159-document archive, the Phase 2.1 read, the 160-document backup, and this read.

## Retained account

PREMNIVAS P, `6af84745cb88c8b2d6d1c893`, is `ACTIVE` with `adminRole: SUPER_ADMIN` and the same ObjectId. Thangamanikandan, `6af85cf77f4c6e5d63ddac95`, is still `ACTIVE` / `SUPER_ADMIN` and is in the user deletion list.

Re-checked exceptions:

- Payments whose `receivedBy` is the retained user: **none**. The only payment stays on the deletion list.
- Notifications whose `targetUserIds` contains the retained user: **none**. All 11 stay on the deletion list.
- Refresh tokens for the retained user: **14**, same ids as Phase 2.1, including the extra token above. All 14 stay.
- Devices for the retained user: **4**, same ids, all `userId` still his. All 4 stay.
- Audit logs with `actorId` or `entityId` equal to the retained user: **29**. No newer log references him. All 29 stay.
- `googleadconfigs` (1), `googleanalyticsconfigs` (0), and the empty auth collections stay, including indexes. They are not dropped.
- `creditentries` and `credidentries` are listed separately.

## Exact deletion ids

Proposed deletion: **111** documents. Expected remaining total: **49**.

### users — delete 19, keep 1

Keep `6af84745cb88c8b2d6d1c893`.

Delete these ids. None is the retained user. The second id is Thangamanikandan. All are in the verified backup.

`6af83bd899258fd50665a7b7`, `6af84716cb88c8b2d6d1c881`, `6af85cf77f4c6e5d63ddac95`, `6afaddb1176d2601f2a29b77`, `6afadf27b5b16e33535cfe6f`, `6afc06ced95fbed06790e86e`, `6afc121d8039b430727c0d92`, `6afc1223c564c9f22228047c`, `6afc1223c564c9f22228047e`, `6afc1223c564c9f22228047f`, `6afc1224c564c9f222280481`, `6afc1224c564c9f222280483`, `6afc1224c564c9f222280487`, `6afc1225c564c9f222280488`, `6afc1225c564c9f22228048a`, `6afc122c4465fbbe2fc06c98`, `6afc3280c8c74f4c83ca8056`, `6afc3280c8c74f4c83ca8057`, `6afc3281c8c74f4c83ca805a`.

Reason: retailer, customer, and the extra Super Admin accounts. The retained user owns no shop.

### shops — delete 27, keep 0

No shop has `ownerId` `6af84745cb88c8b2d6d1c893`.

`6af83bd899258fd50665a7b9`, `6afb03ef89980dcdf0787646`, `6afb040c31c6748ac8fb2158`, `6afb043554ff2ec48008d168`, `6afb0450891fb00579fae65e`, `6afb04b8fbf8b8d7ec6ee2ad`, `6afb04f2538c8d53152bb436`, `6afbf96b92f86a767a13c7e0`, `6afbfa0f26da273baaea6f9a`, `6afc06ced95fbed06790e879`, `6afc06ced95fbed06790e87a`, `6afc0771d68bae1cefc12fed`, `6afc0771d68bae1cefc12fee`, `6afc0777a38dd35efdcbb578`, `6afc1186e588f49dcdd23cbd`, `6afc1186e588f49dcdd23cc0`, `6afc12164cb455c438032ce8`, `6afc12174cb455c438032ceb`, `6afc121d8039b430727c0d93`, `6afc121d8039b430727c0d94`, `6afc122c4465fbbe2fc06c99`, `6afc31b895c31f1440142c67`, `6afc31e62d46eba41e2afb25`, `6afc323f42e62d645dd5c6dd`, `6afc3265ed85f3e60db5c8d1`, `6afc3280c8c74f4c83ca8058`, `6afc3281c8c74f4c83ca805b`.

### shopcustomers — delete 3, keep 0

`6af83bd899258fd50665a7bb`, `6afc121d8039b430727c0d8e`, `6afc3281c8c74f4c83ca805c`.

None uses the retained user as `customerId`.

### creditentries — delete 2, keep 0

| `_id` | shopId | shopCustomerId | createdBy |
| --- | --- | --- | --- |
| `6af83bd899258fd50665a7bd` | `6af83bd899258fd50665a7b9` | `6af83bd899258fd50665a7bb` | `6af83bd899258fd50665a7b7` |
| `6af83bd899258fd50665a7de` | `6af83bd899258fd50665a7b9` | `6af83bd899258fd50665a7bb` | `6af83bd899258fd50665a7b1` |

`createdBy` is not the retained user.

### credidentries — delete 6, keep 0

This is not `creditentries`.

| `_id` | shopId | shopCustomerId |
| --- | --- | --- |
| `6afc06ced95fbed06790e875` | `6af83bd899258fd50665a7b9` | `6afc06ced95fbed06790e874` |
| `6afc0771d68bae1cefc12fe9` | `6af83bd899258fd50665a7b9` | `6afc0771d68bae1cefc12fe8` |
| `6afc1186e588f49dcdd23cc2` | none | `6afc1186e588f49dcdd23cc1` |
| `6afc12174cb455c438032ced` | `6afc12174cb455c438032ceb` | `6afc12174cb455c438032cec` |
| `6afc121d8039b430727c0d8f` | `6af83bd899258fd50665a7b9` | `6afc121d8039b430727c0d8e` |
| `6afc3281c8c74f4c83ca805d` | `6afc3281c8c74f4c83ca805b` | `6afc3281c8c74f4c83ca805c` |

None reference the retained user.

### payments — delete 1, keep 0

`6ae84540ce82f910d91d73a1`. `receivedBy` is `6ae4964e8bfddfbd5a0b4cf3`, not the retained user. Shop and shop-customer ids are not in those collections.

### notifications — delete 11, keep 0

`6afadf27b5b16e33535cfe63`, `6afadf27b5b16e33535cfe8d`, `6afadf27b5b16e33535cfec0`, `6afadf27b5b16e33535cfec7`, `6afadf27b5b16e33535cfed4`, `6afc044d7540d1dfd9a9cad5`, `6afc2c7eb549311ed1a2d4bb`, `6afc2cb4b549311ed1a2d4d7`, `6afc37858e0d05ce16be80c5`, `6afc53d91efad7a9800a422c`, `6afc53f61efad7a9800a4258`.

No `targetUserIds` entry is the retained user. Six were created by him as empty `ALL_USERS` test broadcasts. Their send events remain in the 29 kept audit logs.

### mobiledevices — delete 7, keep 4

Keep, because `userId` is `6af84745cb88c8b2d6d1c893`: `6afbeb38de756e06214ff201`, `6afc2c66de756e06214ff202`, `6afc5371607ac4fb4de8eb5f`, `6afc5373607ac4fb4de8eb60`.

Delete: `6ae4964e1a26f86df2e9c621`, `6ae4964e8bfddfbd5a0b4d1f`, `6afc06ced95fbed06790e871`, `6afc06ced95fbed06790e876`, `6afc07520dc411c31bd9e911`, `6afc0771d68bae1cefc12fea`, `6afc121d8039b430727c0d90`.

### refreshtokens — delete 4, keep 14

Keep every token whose `userId` is `6af84745cb88c8b2d6d1c893`, including `6b0806250b6595eca151915b`.

Delete only:

| `_id` | userId | isRevoked |
| --- | --- | --- |
| `6afc06ced95fbed06790e872` | `6afc06ced95fbed06790e870` | false |
| `6afc06ced95fbed06790e877` | `6afc06ced95fbed06790e873` | false |
| `6afc0771d68bae1cefc12feb` | `6afc0771d68bae1cefc12fe7` | true |
| `6afc121d8039b430727c0d91` | `6afc121d8039b430727c0d8d` | true |

Those user ids are not in `users` and are not the retained account. Two are still unrevoked. They were not changed in this audit.

### feedbacks — delete 2, keep 0

| `_id` | userId |
| --- | --- |
| `6afadf27b5b16e33535cfe61` | `6afaddb1176d2601f2a29b77` |
| `6afadf27b5b16e33535cfe8b` | `6afadf27b5b16e33535cfe6f` |

### auditlogs — delete 29, keep 29

Delete only these ids. Each was checked so `actorId` and `entityId` are not the retained user.

`6af83bd899258fd50665a7cd`, `6af83bd899258fd50665a7e8`, `6af83bd999258fd50665a7f4`, `6af83bd899258fd50665a7e3`, `6af83e9c13674f27007fc673`, `6af83ea013674f27007fc67d`, `6af83ea513674f27007fc687`, `6af83ea813674f27007fc690`, `6af83eac13674f27007fc699`, `6af83f3113674f27007fc6af`, `6af84160cfda024d6a9bf407`, `6af84503cb88c8b2d6d1c862`, `6afadf27b5b16e33535cfec2`, `6afadf27b5b16e33535cfec9`, `6afadf27b5b16e33535cfed6`, `6afc070840f55be360594032`, `6afc070840f55be36059403f`, `6afc076740f55be360594090`, `6afc077140f55be3605940b0`, `6afc077140f55be3605940bd`, `6afc077140f55be3605940ca`, `6afc1186b549311ed1a2d15f`, `6afc1217b549311ed1a2d1e9`, `6afc1217b549311ed1a2d1f6`, `6afc121db549311ed1a2d22a`, `6afc121db549311ed1a2d237`, `6afc121db549311ed1a2d244`, `6afc32818e0d05ce16be8042`, `6afc32818e0d05ce16be804f`.

## Expected counts

| Collection | Now | Delete | After |
| --- | --- | --- | --- |
| users | 20 | 19 | 1 |
| shops | 27 | 27 | 0 |
| shopcustomers | 3 | 3 | 0 |
| creditentries | 2 | 2 | 0 |
| credidentries | 6 | 6 | 0 |
| payments | 1 | 1 | 0 |
| notifications | 11 | 11 | 0 |
| mobiledevices | 11 | 7 | 4 |
| refreshtokens | 18 | 4 | 14 |
| feedbacks | 2 | 2 | 0 |
| auditlogs | 58 | 29 | 29 |
| googleadconfigs | 1 | 0 | 1 |
| googleanalyticsconfigs | 0 | 0 | 0 |
| disputes | 0 | 0 | 0 |
| shopinvitations | 0 | 0 | 0 |
| otpchallenges | 0 | 0 | 0 |
| pinrecoverychallenges | 0 | 0 | 0 |
| registrationchallenges | 0 | 0 | 0 |
| Total | 160 | 111 | 49 |

After this list, the only user is PREMNIVAS P, still the only Super Admin. His user document, 14 refresh tokens, 4 devices, and 29 audit logs remain. Empty collections and `googleadconfigs` remain so indexes stay.

## Unresolved risks

1. Two orphan refresh tokens are unrevoked. They are on the deletion list and were not touched.
2. Six notification documents he created are on the deletion list because `targetUserIds` is empty. The audit rows for those sends are kept.
3. Any document created after 2026-11-26T10:26:52.229Z is outside this list and must be re-read before a later delete.
4. The temporary restore database and both archives must not be deleted as part of cleanup.

Production data has not been modified. No deletion will run until this exact id list is approved.
