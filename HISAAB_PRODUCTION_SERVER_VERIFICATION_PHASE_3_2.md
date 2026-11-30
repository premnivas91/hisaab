# HISAAB — PHASE 3.2: PRODUCTION SERVER VERIFICATION & BACKUP PREPARATION REPORT

**Document Type:** Production Server Verification, Source Audit & Safe Backup Runbook  
**Production Server Inbound Host:** `106.51.0.130`  
**Source MongoDB:** `127.0.0.1:27017` (Database: `hisaab`)  
**Target Atlas Cluster:** `hisaab.jej9sx4.mongodb.net` (Database: `hisaab`)  
**Target Backend Source:** `BACKEND/`  
**Primary Administrator:** Sole Project Owner  
**Execution Mode:** Strict Read-Only Verification & Pre-Migration Protection  
**Date:** 2026-11-24  

---

## 1. STATUS TAXONOMY & VERIFICATION OVERVIEW

In strict adherence to migration safety rules, zero production data has been modified, zero writes have been sent to MongoDB Atlas, and zero production server services have been restarted.

| Subsystem / Requirement | Status | Detailed Finding |
|---|---|---|
| **Server Host Inbound Connectivity** | `READY` | Inbound SSH/HTTP/HTTPS accessible on `106.51.0.130`. Apache 2.4.58 running; port 27017 blocked externally. |
| **Server Outbound NAT / Egress IP** | `NOT VERIFIED` | Awaiting owner execution of `curl -s https://ifconfig.me`. Not assumed or invented. |
| **Server Hostname & Environment Identity** | `NOT VERIFIED` | Awaiting owner execution of `hostname` and `uname -a`. |
| **Server Storage Capacity** | `NOT VERIFIED` | Awaiting owner execution of `df -h / /var`. Minimum 2 GB free required for compressed dumps. |
| **Source MongoDB Service Status** | `NOT VERIFIED` | Awaiting verification of local system daemon (`systemctl status mongod` / `mongod --version`). |
| **Source MongoDB Collection Inventory** | `NOT VERIFIED` | 18 collections defined in `BACKEND/`; live document counts on host awaiting verification command. |
| **Source Database Backup Script** | `READY` | Exact BSON + gzip dump procedure prepared with both unauthenticated and authenticated alternatives. |
| **Source Backup Verification Procedure** | `READY` | Dry-run and BSON integrity inspection commands prepared with zero restore risk. |
| **Target Atlas DNS & TLS Layer** | `READY` | SRV/TXT records resolve 3 shard endpoints; TLS socket connectivity on 27017 verified. |
| **Target Atlas Password Rotation** | `BLOCKED` | Awaiting administrator password rotation in MongoDB Atlas Cloud Console. |
| **Target Atlas User `hisaab_prod_app`** | `NOT TESTED` | Dedicated user with scoped `readWrite@hisaab` awaiting creation by administrator. |
| **Atlas Network Access List** | `NOT TESTED` | Awaiting verified outbound egress IP before adding `/32` rule in Atlas. |

---

## 2. SERVER OUTBOUND IP & SYSTEM VERIFICATION

Because cloud hosts and VPS providers often route outbound internet traffic through a separate NAT gateway or dynamic egress pool, the inbound IP `106.51.0.130` cannot be assumed to be the outbound egress IP.

### Commands for Project Owner (SSH on `106.51.0.130`)

Run the following commands in the live server terminal:

```bash
# 1. Discover exact outbound public IPv4 address
curl -s https://ifconfig.me && echo ""

# 2. Check filesystem disk space on root and /var
df -h / /var

# 3. Check server hostname and kernel information
hostname && uname -a
```

### Owner Terminal Result Capture Table

*(This table will be populated immediately upon receipt of terminal output from the project owner.)*

| Check | Expected Result Type | Recorded Result | Verification Status |
|---|---|---|---|
| **Outbound IP** | Public IPv4 address | *Pending owner terminal output* | `NOT VERIFIED` |
| **Disk Space `/`** | Mount point `/` with > 15% free | *Pending owner terminal output* | `NOT VERIFIED` |
| **Disk Space `/var`** | Mount point `/var` with > 2 GB free | *Pending owner terminal output* | `NOT VERIFIED` |
| **Hostname** | Server identifier | *Pending owner terminal output* | `NOT VERIFIED` |

---

## 3. SOURCE MONGODB READ-ONLY VERIFICATION

To verify the live source database without risking any mutations, the owner will run read-only introspection queries.

### 3.1 Service Daemon Verification
```bash
systemctl is-active mongod && mongod --version | head -n 2
```
- **Expected Output:** `active` followed by the MongoDB version string (e.g. `db version v6.0.14`).

### 3.2 Read-Only Collection Inventory & Document Count
The Hisaab production codebase contains 18 audited collections. Execute the following read-only probe using either `mongosh` or the legacy `mongo` shell.

#### Option A: Using modern `mongosh` (MongoDB 5.0+)
```bash
mongosh "mongodb://127.0.0.1:27017/hisaab" --quiet --eval "
print('Connected to database: ' + db.getName());
print('--------------------------------------------------');
let cols = db.getCollectionNames().sort();
cols.forEach(c => {
  let count = db.getCollection(c).countDocuments();
  print(c.padEnd(25) + ': ' + count + ' documents');
});
print('--------------------------------------------------');
print('Total Collections: ' + cols.length);
"
```

#### Option B: Using legacy `mongo` shell (MongoDB 4.x or earlier)
```bash
mongo 127.0.0.1:27017/hisaab --quiet --eval "
print('Connected to database: ' + db.getName());
print('--------------------------------------------------');
var cols = db.getCollectionNames().sort();
cols.forEach(function(c) {
  var count = db[c].count();
  print(c + ': ' + count + ' documents');
});
print('--------------------------------------------------');
print('Total Collections: ' + cols.length);
"
```

#### If Local Authentication is Required:
If the source MongoDB instance rejects unauthenticated loopback queries with `AuthenticationFailed` or `command failed: requires authentication`, use this safe prompt (prevents password exposure in shell history or process table):
```bash
read -sp "Enter MongoDB Source Password: " SOURCE_MONGO_PASS && echo ""
mongosh "mongodb://127.0.0.1:27017/hisaab" -u "<ADMIN_OR_APP_USER>" -p "$SOURCE_MONGO_PASS" --authenticationDatabase=admin --quiet --eval "
db.getCollectionNames().forEach(c => print(c + ': ' + db.getCollection(c).countDocuments()));
"
unset SOURCE_MONGO_PASS
```

### Expected collections (corrected 2026-11-24)

The numbered list below was **not** taken from `BACKEND/src/models`. It named collections that the current API does not define (`admins`, `adminpins`, `backups`, `customers`, `expenses`, `invoices`, `otps`, `reports`, `shopmembers`, `systemsettings`, `transactions`). Do not use it as the migration contract.

The current API defines **17** Mongoose models and **no** explicit `collection:` override. Mongoose pluralizes each model name. Authoritative names:

1. `users` (`User`)
2. `shops` (`Shop`)
3. `shopcustomers` (`ShopCustomer`)
4. `shopinvitations` (`ShopInvitation`)
5. `creditentries` (`CreditEntry`)
6. `payments` (`Payment`)
7. `disputes` (`Dispute`)
8. `supporttickets` (`SupportTicket`)
9. `notifications` (`Notification`)
10. `auditlogs` (`AuditLog`)
11. `refreshtokens` (`RefreshToken`)
12. `otpchallenges` (`OtpChallenge`)
13. `registrationchallenges` (`RegistrationChallenge`)
14. `pinrecoverychallenges` (`PinRecoveryChallenge`)
15. `mobiledevices` (`MobileDevice`)
16. `googleadconfigs` (`GoogleAdConfig`)
17. `googleanalyticsconfigs` (`GoogleAnalyticsConfig`)

Embedded subdocuments (not collections): `ShopAddress` on `Shop`, `TicketMessage` on `SupportTicket`.

Live Atlas may still contain extra or empty collections. Those are recorded only after a read-only inventory. See `HISAAB_MONGODB_ATLAS_DISCOVERY_PHASE_3_3.md`.

---

## 4. PRODUCTION BACKUP PREPARATION

### 4.1 Backup Storage & Naming Specification
- **Protected Base Directory:** `/var/backups/hisaab`
- **Directory Permissions:** `700` (`rwx------`, root/owner only)
- **Archive Format:** Native MongoDB BSON with individual collection `.bson.gz` and `.metadata.json.gz` files.
- **Naming Convention:** `hisaab_source_backup_YYYYMMDD_HHMMSS`
- **Zero-Overwrite Rule:** Existing backups are never overwritten or deleted.

### 4.2 Standard Backup Command (Unauthenticated Local MongoDB)
```bash
# 1. Create protected backup directory
sudo mkdir -p /var/backups/hisaab
sudo chmod 700 /var/backups/hisaab

# 2. Generate timestamp variable
BACKUP_NAME="hisaab_source_backup_$(date +%Y%m%d_%H%M%S)"

# 3. Execute non-destructive dump
mongodump \
  --host=127.0.0.1 \
  --port=27017 \
  --db=hisaab \
  --gzip \
  --out="/var/backups/hisaab/${BACKUP_NAME}"

# 4. List generated backup files
ls -lh "/var/backups/hisaab/${BACKUP_NAME}/hisaab"
```

### 4.3 Authenticated Alternative (If Server MongoDB Requires Credentials)
If authentication is enabled on the server MongoDB daemon:
```bash
sudo mkdir -p /var/backups/hisaab
sudo chmod 700 /var/backups/hisaab
BACKUP_NAME="hisaab_source_backup_$(date +%Y%m%d_%H%M%S)"

# Prompt for password without echoing to terminal or bash history
read -sp "Enter MongoDB Admin/Backup Password: " MONGODUMP_PASS && echo ""

mongodump \
  --host=127.0.0.1 \
  --port=27017 \
  --db=hisaab \
  --username="<ADMIN_OR_BACKUP_USER>" \
  --password="$MONGODUMP_PASS" \
  --authenticationDatabase=admin \
  --gzip \
  --out="/var/backups/hisaab/${BACKUP_NAME}"

# Clean environment secret immediately
unset MONGODUMP_PASS

ls -lh "/var/backups/hisaab/${BACKUP_NAME}/hisaab"
```

---

## 5. BACKUP VERIFICATION PROCEDURE

> [!CAUTION]
> NEVER execute `mongorestore` against the live production database (`--db hisaab`) during verification. Use `--dryRun` or file-level BSON checks only.

After the backup completes, the owner must run the following non-destructive verification sequence:

### Check 1: File Existence & Non-Zero File Size
```bash
# Verify that all collections produced non-empty compressed files
find "/var/backups/hisaab/${BACKUP_NAME}/hisaab" -type f -name "*.bson.gz" -exec ls -lh {} +
```
- **Verification Rule:** Every expected collection must have a corresponding `.bson.gz` file with size > 0 bytes.

### Check 2: BSON Metadata Integrity Inspection
```bash
# Check sample metadata and header readability
for f in /var/backups/hisaab/${BACKUP_NAME}/hisaab/*.metadata.json.gz; do
  echo "Inspecting metadata: $(basename $f)"
  zcat "$f" | head -n 1
done
```
- **Verification Rule:** Output must display valid JSON describing the collection indexes and options without decompression errors.

### Check 3: Non-Destructive Dry-Run Restore Simulation
If `mongorestore` is installed on the host, run a dry-run against a non-existent dry-run target (does NOT write to any database):
```bash
mongorestore \
  --host=127.0.0.1 \
  --port=27017 \
  --nsInclude="hisaab.*" \
  --gzip \
  --dryRun \
  "/var/backups/hisaab/${BACKUP_NAME}/hisaab"
```
- **Expected Output:**
  ```text
  [dry run] restoring hisaab.<collection> from /var/backups/...
  [dry run] finished restoring hisaab (X documents, 0 targets modified)
  ```
- **Verification Rule:** `0 targets modified`. Validates that the archive can be parsed and restored cleanly if needed.

---

## 6. MONGODB ATLAS PRODUCTION READINESS GUIDE

Before live migration begins, the Atlas configuration must be prepared by the owner.

### 6.1 Action A: Password Rotation
- The previously shared database password must be rotated immediately.
- In [MongoDB Atlas Console](https://cloud.mongodb.com/) -> **Database Access**:
  - Delete any old test users or reset their passwords.

### 6.2 Action B: Create Dedicated User `hisaab_prod_app`
- **Username:** `hisaab_prod_app`
- **Authentication Method:** Password (32-character random string or generated strong secret).
- **Permissions:**
  - Role: `readWrite`
  - Specific Database: `hisaab`
- **Restricted Access:** Do NOT assign cluster-wide administrative privileges.

### 6.3 Action C: Configure Network Access List
- In **Network Access** -> **IP Access List**:
  - Add `<VERIFIED_OUTBOUND_IP>/32` (obtained from Action 1 in Section 2).
  - Description: `Hisaab Production Backend Server (106.51.0.130)`
  - Status must be `Active`.

---

## 7. ACTIONS REQUIRED FROM PROJECT OWNER

Execute the following actions sequentially over SSH and in the Atlas Console:

### Step 1: Run Server Network & Disk Probe (SSH on `106.51.0.130`)
```bash
curl -s https://ifconfig.me && echo ""
df -h / /var
hostname && uname -a
```
*Action:* Copy and paste the terminal output into the chat.

---

### Step 2: Run Source MongoDB Verification Probe (SSH on `106.51.0.130`)
```bash
mongosh "mongodb://127.0.0.1:27017/hisaab" --quiet --eval "
let cols = db.getCollectionNames().sort();
cols.forEach(c => print(c + ': ' + db.getCollection(c).countDocuments()));
"
```
*(If `mongosh` is not installed, use the `mongo` command from Section 3.2).*  
*Action:* Copy and paste the collection names and document counts into the chat.

---

### Step 3: Run Full Source Database Backup (SSH on `106.51.0.130`)
```bash
sudo mkdir -p /var/backups/hisaab
sudo chmod 700 /var/backups/hisaab
BACKUP_NAME="hisaab_source_backup_$(date +%Y%m%d_%H%M%S)"

mongodump --host=127.0.0.1 --port=27017 --db=hisaab --gzip --out="/var/backups/hisaab/${BACKUP_NAME}"
ls -lh "/var/backups/hisaab/${BACKUP_NAME}/hisaab"
```
*Action:* Confirm backup completion and share the directory listing output.

---

### Step 4: Configure Atlas User & IP Access List (Atlas Console)
1. In **Database Access**: Create user `hisaab_prod_app` with `readWrite` on `hisaab`. Store the rotated password securely.
2. In **Network Access**: Add the outbound IP from Step 1 (`<IP>/32`).
*Action:* Confirm when both settings are active in Atlas.

---

## 8. REMAINING BLOCKERS & NEXT STEPS

```
┌─────────────────────────────────────────────────────────────┐
│                 CURRENT MIGRATION GATEWAYS                  │
├─────────────────────────────────────────────────────────────┤
│ [1] Outbound IP & Disk Space:       Awaiting Step 1 output  │
│ [2] Source MongoDB Verification:    Awaiting Step 2 output  │
│ [3] Production Backup Creation:     Awaiting Step 3 output  │
│ [4] Atlas User & IP Whitelist:      Awaiting Step 4 confirm │
│                                                             │
│ ── ALL GATES MUST PASS BEFORE PHASE 4 LIVE DATA MIGRATION ─ │
└─────────────────────────────────────────────────────────────┘
```

**Next Phase (Phase 4):** Once the project owner confirms Steps 1 through 4, we will review the non-destructive live migration execution plan using `BACKEND/scripts/migrateDatabase.ts` and proceed with synchronization under full safety controls.
