# HISAAB — PHASE 3.3: MONGODB ATLAS CONNECTIVITY & PRODUCTION DATABASE DISCOVERY

**Date of this pass:** 2026-11-24, about 16:25 IST  
**Production server:** `106.51.0.130`  
**SSH account verified this pass:** `admin_hts`  
**Server hostname:** `appkodes`  
**Server OS:** Ubuntu 24.04.1 LTS  
**Hisaab paths checked only:** `/var/www/hisaab/`, `/var/www/hisaab/Frontend/`, `/var/www/hisaab/Backend/`  
**Atlas cluster:** `hisaab.jej9sx4.mongodb.net`  
**Database name on the wire:** `hisaab`  
**Phase status:** **BLOCKED** (not COMPLETED)  
**Phase 3.4:** **BLOCKED**

The server password is not written here. No other site on this machine was opened, restarted, or edited. No database record was written, deleted, exported, or imported.

---

## 1. Executive summary

The production server login now works as `admin_hts`. The public address leaving the server is `106.51.0.130`. MongoDB Shell `2.12.0` is already installed. Atlas DNS resolves, and `db.runCommand({ ping: 1 })` returned `{ ok: 1 }` on database `hisaab`.

That session is **not logged in**. `connectionStatus` showed no database user. Listing collections was refused: `not authorized on hisaab`. Counts, sizes, indexes, and `db.stats` were not collected.

The expected 17 Mongoose collections were confirmed again in the project source. They were **not** confirmed inside Atlas.

`/var/www/hisaab/Backend/` exists and is empty. `/var/www/hisaab/Frontend/` contains the published website files. Nothing outside `/var/www/hisaab` was changed.

---

## 2. SSH access verification

| Check | Status | Evidence |
|---|---|---|
| Username | **READY** | Login as `admin_hts` succeeded. `whoami` printed `admin_hts`. |
| Host | **READY** | `hostname` printed `appkodes`. Outbound IPv4 printed `106.51.0.130`. |
| OS | **READY** | Ubuntu 24.04.1 LTS. |
| Hisaab directories | **READY** | Both folders exist and are owned by `admin_hts`. |
| Other live projects | **READY** | Not listed and not modified. |
| SSH config change | **READY** | None made. |
| Password in Git or this report | **READY** | Not stored. |

Earlier failures for `root`, `ubuntu`, `hisaab`, `premn`, `admin`, and `deploy` were the wrong account names. Those attempts were not repeated.

---

## 3. Application collection names (source code only)

Status: **READY** as an application contract. Status against Atlas: **NOT VERIFIED**.

No model sets a custom collection name. The 17 names are:

1. `users`
2. `shops`
3. `shopcustomers`
4. `shopinvitations`
5. `creditentries`
6. `payments`
7. `disputes`
8. `supporttickets`
9. `notifications`
10. `auditlogs`
11. `refreshtokens`
12. `otpchallenges`
13. `registrationchallenges`
14. `pinrecoverychallenges`
15. `mobiledevices`
16. `googleadconfigs`
17. `googleanalyticsconfigs`

`/var/www/hisaab/Backend/` has no application files yet, so the live server copy of the API was not available to re-read. The list above is from the project on the operator workstation (`BACKEND/src/models`).

---

## 4. Atlas security verification

| Check | Status | Evidence |
|---|---|---|
| Cluster reachable from the server | **READY** | SRV lookup returned three hosts: `ac-xdglzqx-shard-00-00`, `-01`, and `-02` on port `27017`. |
| Ping | **READY** | `{ ok: 1 }` |
| Logged-in database user | **FAILED** | `authenticatedUsers` was `[]`. |
| Permission to read collections | **FAILED** | `listCollections` returned `Unauthorized` / `not authorized on hisaab`. |
| Password rotation | **NOT VERIFIED** | Not performed. The old password was not reused. |
| Allowlist limited to `106.51.0.130/32` | **NOT VERIFIED** | The server can open a connection, so some allowlist entry permits this IP. The Atlas screen was not opened, so it is not proven that access is limited to this one address. |
| Unrestricted `0.0.0.0/0` | **NOT VERIFIED** | Not changed. Not confirmed absent. |

---

## 5. MongoDB connectivity test

Command run on the server, with no password in the command:

`mongosh "mongodb+srv://hisaab.jej9sx4.mongodb.net/hisaab" --quiet --eval "db.runCommand({ ping: 1 })"`

Result:

```text
{ ok: 1 }
```

Follow-up:

```text
DB=hisaab
AUTH_USERS=[]
OK=1
```

Then `getCollectionNames()` failed with `MongoServerError: (Unauthorized) not authorized on hisaab to execute command { listCollections: 1 ... }`.

MongoDB Shell on the server: `/usr/bin/mongosh` version `2.12.0`. A local MongoDB server was not installed or started.

---

## 6. Live inventory

| Item | Status | Result |
|---|---|---|
| Actual database name | **READY** | `hisaab` |
| Collection names | **FAILED** | Not authorized |
| Document counts | **NOT VERIFIED** | Not collected |
| Collection size and storage size | **NOT VERIFIED** | Not collected |
| Index definitions and counts | **NOT VERIFIED** | Not collected |
| Database statistics | **NOT VERIFIED** | Not collected |
| Missing, extra, or empty collections | **NOT VERIFIED** | Cannot compare until a database user can list collections |

No customer records, phone numbers, PIN hashes, tokens, or payment details were read.

---

## 7. Issues and remaining blockers

1. **BLOCKED:** Atlas accepted the network connection and ping, then refused to list data because no database user was authenticated.
2. **NOT VERIFIED:** The replacement database password and the `readWrite` role on `hisaab` were not confirmed in the Atlas website.
3. **NOT VERIFIED:** Whether Network Access is only `106.51.0.130/32`.
4. The API folder on the server, `/var/www/hisaab/Backend/`, is empty. That does not block discovery, and it was not filled in during this phase.

---

## 8. Phase completion decision

**Not COMPLETED.**

A live ping proved the network path. A live inventory did not succeed. Phase 3.4 stays blocked.

| Criterion | Status |
|---|---|
| SSH to the production server | **READY** |
| Stay away from other projects | **READY** |
| MongoDB Shell present | **READY** |
| Atlas ping `{ ok: 1 }` | **READY** |
| Authenticated read of collections | **FAILED** |
| Counts, sizes, indexes, stats | **NOT VERIFIED** |
| Comparison with all 17 models | **NOT VERIFIED** |
| Production data left unchanged | **READY** |

---

## 9. Evidence timestamps

| Time | Event |
|---|---|
| 2026-11-24 ~16:22 IST | Owner supplied the SSH account name `admin_hts` and the Hisaab directories. |
| Same session | `whoami` = `admin_hts`, hostname = `appkodes`, outbound IP = `106.51.0.130`. |
| Same session | `mongosh` 2.12.0, SRV records for the three Atlas shard hosts, ping `{ ok: 1 }`, collection list unauthorized. |
