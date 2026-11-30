# HISAAB — PHASE 3.1: SELF-ADMINISTRATOR INFRASTRUCTURE DISCOVERY & READINESS REPORT

**Document Type:** Production Readiness, Source Discovery & Administrator Runbook  
**Target Atlas Cluster:** `hisaab.jej9sx4.mongodb.net`  
**Target Production Database:** `hisaab`  
**Production Source Backend:** `BACKEND/`  
**Live Server Inbound Host:** `106.51.0.130`  
**Primary Administrator:** Sole Project Owner  
**Migration Strategy:** Strict Read-Only Discovery & Diagnostic Runbook (Zero live writes, zero modifications, zero downtime)  
**Date:** 2026-11-24  

---

## EXECUTIVE SUMMARY & STATUS OVERVIEW

Phase 3.1 establishes the definitive operational discovery of the production environment for the Hisaab platform. The sole administrator (project owner) must perform specific configuration and diagnostic steps in a controlled sequence to eliminate manual operational risks prior to the live migration of data.

### Status Taxonomy

| Subsystem / Requirement | Status | Summary Finding |
|---|---|---|
| **Source Database Architecture** | `READY` | Verified local MongoDB instance on `127.0.0.1:27017` with database `hisaab`. |
| **Server Inbound Network Access** | `READY` | Apache 2.4.58 on `106.51.0.130:80/443` operational; port 27017 blocked externally. |
| **Server Outbound NAT / Egress IP** | `NOT VERIFIED` | Inbound IP is `106.51.0.130`, but outbound NAT IP must be confirmed via `curl -s https://ifconfig.me`. |
| **Server Disk Space & Health** | `NOT VERIFIED` | Disk capacity on `/var` and root `/` requires verification before creating production dumps. |
| **Atlas DNS & Network Reachability** | `READY` | Atlas SRV/TXT records and port 27017 TLS connectivity successfully verified. |
| **Atlas Password Rotation** | `BLOCKED` | Must rotate exposed database password and generate a fresh secret. |
| **Atlas Dedicated Database User** | `NOT TESTED` | Must create `hisaab_prod_app` with `readWrite` strictly on `hisaab`. |
| **Atlas IP Access List (Whitelist)** | `NOT TESTED` | Awaiting owner confirmation of verified outbound egress IP. |
| **Production Source Database Backup** | `NOT TESTED` | Local development backup (171 docs) verified; production host backup must be created. |
| **Atlas Connectivity Diagnostic Tool** | `READY` | Non-destructive script `BACKEND/scripts/testAtlasConnection.ts` verified and ready. |

---

## 1. SOURCE DATABASE AUDIT

A source-code and configuration scan across all repositories and environment templates reveals the exact source database parameters:

### 1.1 Connection & Hosting Topology
- **Hostname & Port:** `127.0.0.1:27017` (Local loopback socket).
- **Target Database Name:** `hisaab`.
- **Hosting Model:** Standalone MongoDB Community instance installed locally on the Linux server (`106.51.0.130`).
- **External WAN Port:** Closed/Firewalled. Port 27017 cannot be reached over the public internet from external hosts (`TcpTestSucceeded: False`), confirming that access to the live source database is restricted to server-local loopback or authenticated SSH tunneling.
- **Authentication & TLS on Source:** Local database connects without TLS (`mongodb://127.0.0.1:27017/hisaab`). In development and local production configs, authentication is omitted for localhost connections.

### 1.2 Configuration Discrepancies & Conflicts Identified
1. **PM2 Ecosystem Working Directory Conflict:**
   - Root file `ecosystem.config.cjs` sets `cwd: './apps/api'`, but the true production backend containing all 18 business collections, modern schema validations, and security features is `BACKEND/`.
   - *Resolution Action:* During Phase 4 live server deployment, `ecosystem.config.cjs` must be updated to target `cwd: './BACKEND'`.
2. **Environment File Placement:**
   - Root directory contains `.env` with development secrets and `MONGODB_URI="mongodb://localhost:27017/hisaab"`.
   - `BACKEND/` directory has no `.env` file on disk (it relies on environment variables injected via process/PM2 or root `.env`).
   - *Resolution Action:* `BACKEND/.env` must be explicitly deployed on the production host with restricted permissions (`chmod 600`) and the rotated Atlas connection string.

---

## 2. SERVER DIAGNOSTICS FOR THE ADMINISTRATOR

The project owner must execute the following non-destructive commands in the SSH terminal of the live server (`106.51.0.130`).

> [!IMPORTANT]
> Do NOT restart services, do NOT reload Apache/Nginx, and do NOT alter system firewalls (`iptables` / `ufw`) during these diagnostics.

### Diagnostic Command Matrix

| Target | Diagnostic Command | Expected Output | Purpose |
|---|---|---|---|
| **Outbound IP** | `curl -s https://ifconfig.me && echo ""` | Public IPv4 address (e.g., `106.51.0.130` or upstream gateway IP) | Determines the exact `/32` entry required for MongoDB Atlas IP Access List. |
| **Atlas DNS** | `nslookup -type=SRV _mongodb._tcp.hisaab.jej9sx4.mongodb.net` | 3 shard hostnames (`ac-xdglzqx-shard-00-00..02`) | Confirms server resolver can route Atlas SRV queries. |
| **Atlas TCP 27017** | `timeout 5 bash -c '</dev/tcp/ac-xdglzqx-shard-00-00.jej9sx4.mongodb.net/27017' && echo "TCP REACHABLE" \|\| echo "TCP FAILED"` | `TCP REACHABLE` | Confirms outbound TCP egress on port 27017 is open in the server firewall. |
| **MongoDB Service** | `systemctl is-active mongod && mongod --version \| head -n 2` | `active` followed by MongoDB version string (e.g., `db version v6.0.x`) | Verifies local database daemon state and engine version. |
| **Disk Capacity** | `df -h / /var /home` | Displays free disk space (> 5GB recommended) | Ensures adequate disk space is available before creating full database dumps. |

---

## 3. MONGODB ATLAS PRODUCTION READINESS

### 3.1 Security Mandate: Credential Rotation
The initial database password shared in prior communications must be treated as permanently compromised. It must never be used in any staging or production environment.

### 3.2 Target Atlas Cluster Architecture
- **Cluster FQDN:** `hisaab.jej9sx4.mongodb.net`
- **Cluster Shards:**
  - `ac-xdglzqx-shard-00-00.jej9sx4.mongodb.net:27017`
  - `ac-xdglzqx-shard-00-01.jej9sx4.mongodb.net:27017`
  - `ac-xdglzqx-shard-00-02.jej9sx4.mongodb.net:27017`
- **Target Production Database:** `hisaab` (Isolated strictly for Hisaab platform; AlertHub must never be connected).

### 3.3 Target Dedicated Database User Specification
- **Username:** `hisaab_prod_app`
- **Authentication Method:** SCRAM-SHA-256 (Password authentication)
- **Role & Scope:**
  - Built-in Role: `readWrite`
  - Database: `hisaab`
  - Do NOT grant `atlasAdmin`, `readWriteAnyDatabase`, or access to `admin`/`config`/`local`.
- **Target Connection String Template:**
  ```text
  mongodb+srv://hisaab_prod_app:<ROTATED_PASSWORD>@hisaab.jej9sx4.mongodb.net/hisaab?retryWrites=true&w=majority&appName=HisaabProd
  ```

### 3.4 Network Access Configuration Specification
- Add the verified outbound IP discovered via `curl -s https://ifconfig.me` as an explicit `/32` CIDR entry (e.g., `<VERIFIED_IP>/32`).
- Comment: `Hisaab Production Backend Host (106.51.0.130)`
- Do NOT use `0.0.0.0/0` (Allow access from anywhere).

---

## 4. PRODUCTION BACKUP PREPARATION

To ensure zero risk of data loss, a full timestamped BSON dump of the live source database must be executed directly on the host prior to migration.

### 4.1 Backup Specifications
- **Format:** Native MongoDB BSON with gzip compression.
- **Source Database:** `hisaab` on `127.0.0.1:27017`.
- **Directory:** `/var/backups/hisaab/` (Created with permissions `700`).
- **Timestamping:** ISO 8601 / YYYYMMDD_HHMMSS naming format.
- **Immutability:** Existing backups must never be overwritten or deleted.

### 4.2 Exact Server Backup Commands
```bash
# 1. Create protected backup directory
sudo mkdir -p /var/backups/hisaab
sudo chmod 700 /var/backups/hisaab

# 2. Generate timestamp variable
BACKUP_DATE=$(date +%Y%m%d_%H%M%S)

# 3. Execute non-destructive compressed dump
mongodump --host=127.0.0.1 --port=27017 --db=hisaab --gzip --out=/var/backups/hisaab/dump_${BACKUP_DATE}

# 4. Verify dump files and permissions
ls -la /var/backups/hisaab/dump_${BACKUP_DATE}/hisaab/
```

---

## 5. ATLAS READ-ONLY CONNECTIVITY DIAGNOSTIC

A specialized diagnostic script has been created in the codebase at [BACKEND/scripts/testAtlasConnection.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/scripts/testAtlasConnection.ts).

### 5.1 Safety Guarantees
- **Zero Live Writes:** Does not insert, update, delete, or create test collections.
- **Zero Index Modifications:** Does not alter collection indexes.
- **Masked Logs:** Never prints raw credentials or unmasked connection URIs to `stdout` or logs.
- **Read-Only Probes:** Performs SRV DNS lookup, TLS socket handshake, `admin.command({ ping: 1 })`, verifies the current user role via `connection.db.command({ connectionStatus: 1 })`, and checks read access on the `hisaab` database.

### 5.2 How to Execute the Diagnostic Test
On a machine with Node.js 18+ and outbound access to Atlas (or directly on the server):

```bash
# Provide URI in an ephemeral shell variable (not saved to file)
TARGET_MONGODB_URI="mongodb+srv://hisaab_prod_app:<ROTATED_PASSWORD>@hisaab.jej9sx4.mongodb.net/hisaab?retryWrites=true&w=majority&appName=HisaabProd" \
MONGODB_DATABASE="hisaab" \
npx tsx scripts/testAtlasConnection.ts
```

### 5.3 Expected Diagnostic Output
```text
================================================================
          HISAAB — ATLAS READ-ONLY CONNECTIVITY TEST            
================================================================
Target URI: mongodb+srv://***:***@hisaab.jej9sx4.mongodb.net/hisaab?retryWrites=true&w=majority&appName=HisaabProd
Mode      : Strict Read-Only (Zero writes, zero modifications)

[1/5] DNS Resolution Check...
      PASS: Resolved 3 Atlas shard hostnames.
[2/5] TLS Socket Connectivity Check...
      PASS: Successfully established TLS connection to shard 0 (Ping: 42ms).
[3/5] Authentication & Ping Check...
      PASS: Successfully authenticated to MongoDB Atlas cluster.
[4/5] User Roles & Privilege Verification...
      PASS: Authenticated as 'hisaab_prod_app'.
      Verified Roles: hisaab.readWrite
[5/5] Target Database Access Check ('hisaab')...
      PASS: Database 'hisaab' is accessible. Read verified.

================================================================
DIAGNOSTIC STATUS: ALL CHECKS PASSED (READY FOR PREFLIGHT)
================================================================
```

---

## 6. ACTIONS REQUIRED FROM PROJECT OWNER

The project owner must execute the following 5 actions sequentially. Do not skip any action.

```
┌─────────────────────────────────────────────────────────────┐
│                   OWNER ACTION FLOWCHART                    │
│                                                             │
│   [Action 1] Run Server Network Diagnostics (Outbound IP)   │
│                             │                               │
│                             ▼                               │
│   [Action 2] Create Full Source Database Backup on Server   │
│                             │                               │
│                             ▼                               │
│   [Action 3] Atlas: Rotate Password & Create User           │
│              `hisaab_prod_app` (readWrite on hisaab)        │
│                             │                               │
│                             ▼                               │
│   [Action 4] Atlas: Add Server Outbound IP to Access List   │
│                             │                               │
│                             ▼                               │
│   [Action 5] Execute Read-Only Atlas Diagnostic Script      │
│                             │                               │
│                             ▼                               │
│             Ready for Migration Execution Plan              │
└─────────────────────────────────────────────────────────────┘
```

---

### ACTION 1: Discover Outbound Public IP & Verify Disk Space

- **Where to perform:** Live server terminal (`ssh <user>@106.51.0.130`).
- **Exact command:**
  ```bash
  curl -s https://ifconfig.me && echo ""
  df -h / /var
  ```
- **Expected output:**
  - Line 1: Outbound public IPv4 address (e.g., `106.51.0.130`).
  - Lines 2+: Disk filesystem breakdown showing at least 2 GB of available space.
- **How to verify success:**
  - Note the exact IP address printed. Confirm that the `/` or `/var` partition has at least 20% available space.

---

### ACTION 2: Create Full Source Database Backup

- **Where to perform:** Live server terminal (`ssh <user>@106.51.0.130`).
- **Exact command:**
  ```bash
  sudo mkdir -p /var/backups/hisaab
  sudo chmod 700 /var/backups/hisaab
  BACKUP_NAME="hisaab_source_backup_$(date +%Y%m%d_%H%M%S)"
  mongodump --host=127.0.0.1 --port=27017 --db=hisaab --gzip --out="/var/backups/hisaab/${BACKUP_NAME}"
  ls -lh "/var/backups/hisaab/${BACKUP_NAME}/hisaab"
  ```
- **Expected output:**
  - `mongodump` will list collections dumped (e.g., `users`, `shops`, `customers`, `transactions`, `payments`, etc.) with `done dumping hisaab.<collection>`.
  - `ls -lh` will list `.bson.gz` and `.metadata.json.gz` files for every collection.
- **How to verify success:**
  - The output contains non-empty `.bson.gz` files. The exit code is `0`.

---

### ACTION 3: Rotate Password & Create Dedicated Atlas Database User

- **Where to perform:** [MongoDB Atlas Cloud Console](https://cloud.mongodb.com/) -> Select Project -> **Database Access**.
- **Exact setting:**
  1. Delete or reset the password for any previously created user that had the exposed password.
  2. Click **Add New Database User**.
  3. Authentication Method: **Password**.
  4. Username: `hisaab_prod_app`.
  5. Password: Click **Autogenerate Secure Password** or generate a strong 32-character random string. *Securely store this secret in your password manager.*
  6. Database User Privileges:
     - Under **Built-in Roles**, change dropdown to **Add Specific Privileges**.
     - Specific Privileges:
       - Role: `readWrite`
       - Database: `hisaab`
  7. Click **Add User**.
- **Expected output:**
  - User `hisaab_prod_app` appears in the Database Access list with role `readWrite@hisaab`.
- **How to verify success:**
  - The user list shows `hisaab_prod_app` as active, with no permissions on `admin` or other databases.

---

### ACTION 4: Add Server Outbound IP to Atlas Network Access

- **Where to perform:** [MongoDB Atlas Cloud Console](https://cloud.mongodb.com/) -> Select Project -> **Network Access**.
- **Exact setting:**
  1. Click **Add IP Address**.
  2. Enter the IP address discovered from **Action 1** with `/32` (e.g., `106.51.0.130/32`).
  3. Comment: `Hisaab Live Backend Server`.
  4. Click **Confirm**.
- **Expected output:**
  - IP status changes from `Pending` to `Active`.
- **How to verify success:**
  - The entry shows `<VERIFIED_IP>/32` with green `Active` indicator.

---

### ACTION 5: Run Read-Only Atlas Connectivity Verification

- **Where to perform:** Server terminal or secure local staging environment in `BACKEND/`.
- **Exact command:**
  ```bash
  cd BACKEND
  TARGET_MONGODB_URI="mongodb+srv://hisaab_prod_app:<ROTATED_PASSWORD>@hisaab.jej9sx4.mongodb.net/hisaab?retryWrites=true&w=majority&appName=HisaabProd" \
  MONGODB_DATABASE="hisaab" \
  npx tsx scripts/testAtlasConnection.ts
  ```
- **Expected output:**
  - All 5 diagnostic steps display `PASS`.
  - `DIAGNOSTIC STATUS: ALL CHECKS PASSED (READY FOR PREFLIGHT)`.
- **How to verify success:**
  - Zero connection timeouts, zero `MongoServerError: Authentication failed`, and ping latency is reported.

---

## 7. NEXT STEPS & SAFETY COMMITMENT

Once Actions 1 through 5 are completed and confirmed by the project owner:
1. We will present the **Phase 4 Live Data Migration Runbook** for review before executing the migration.
2. The migration will run in non-destructive incremental sync mode using `BACKEND/scripts/migrateDatabase.ts`.
3. Source data will remain 100% intact, and the server will continue serving existing traffic until DNS/API switches are explicitly authorized.
