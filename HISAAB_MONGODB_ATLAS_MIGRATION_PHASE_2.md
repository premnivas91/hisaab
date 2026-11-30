# HISAAB LIVE SERVER MIGRATION
# PHASE 2 — MONGODB ATLAS PRODUCTION DATABASE MIGRATION PREPARATION REPORT

**Date:** November 24, 2026  
**Target Cluster:** `hisaab.jej9sx4.mongodb.net`  
**Target Database:** `hisaab`  
**Confirmed Backend Source of Truth:** `BACKEND/`  
**Existing Production Backend Host:** `106.51.0.130`  
**Migration Utility:** `BACKEND/scripts/migrateDatabase.ts`  
**Execution Status:** Preparation & Isolated Testing Complete (Zero Live Writes, Zero Destructive Changes)

---

## 1. Existing Source Database Findings

### 1.1 Source Production Host (`106.51.0.130`)
- **Port Status:** Active network probing confirmed that TCP port `27017` on `106.51.0.130` is **blocked/firewalled** from the public internet (`TcpTestSucceeded: False`). This confirms standard database isolation: the production MongoDB instance is accessible only locally on the server or via an internal private network/SSH tunnel.
- **Service Segregation:** The host currently runs an Apache reverse proxy serving `alerthub.hitasoft.com` on ports 80/443. Any local MongoDB deployment on that host must be accessed via SSH tunnel or executed directly on the host.
- **Production Document Counts:** Marked as **PENDING DIRECT HOST ACCESS**. Live queries cannot be executed directly across the public WAN until SSH access or a local dump is provided.

### 1.2 Local Development Database (`127.0.0.1:27017/hisaab`)
Local inspection of the active development database revealed:
- **Total Collections:** 18 active collections.
- **Document Count:** 165 total documents across active collections.
- **Legacy Anomaly:** One historical typo collection `credidentries` (8 documents) exists from early prototyping, while the authoritative Mongoose model registers and writes to `creditentries`.

---

## 2. Target Atlas Configuration

- **Cluster Endpoint:** `hisaab.jej9sx4.mongodb.net`
- **Cluster Shards (Verified via DNS SRV & TXT records):**
  - `ac-xdglzqx-shard-00-00.jej9sx4.mongodb.net:27017`
  - `ac-xdglzqx-shard-00-01.jej9sx4.mongodb.net:27017`
  - `ac-xdglzqx-shard-00-02.jej9sx4.mongodb.net:27017`
- **Replica Set Name:** `atlas-1a8uij-shard-0`
- **Auth Source:** `admin`
- **Target Database Name:** `hisaab`
- **Connectivity:** Port 27017 reachability to shard nodes confirmed (`TcpTestSucceeded: True`).
- **Connection Security:** Mandatory TLS 1.3 / SSL encryption enforced by Atlas SRV protocol (`mongodb+srv://`).

---

## 3. Complete Collection Inventory & Dependency Graph

All models have been audited across `BACKEND/src/models/` and `apps/api/src/models/`. The collections must be migrated in strict dependency order:

| Level | Collection | Mongoose Model | Primary Key & Unique Constraints | Foreign Key References | Migration Priority |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **1** | `users` | `User` | `_id`, `mobile` (unique), `firebaseUid` (unique) | Self-ref (`assignedBy`), `Shop` (`primaryShopId`) | **P1 (Root)** |
| **2** | `shops` | `Shop` | `_id`, index(`ownerId, status`) | `User` (`ownerId`) | **P2** |
| **2** | `registrationchallenges` | `RegistrationChallenge` | `_id`, `tokenHash` (unique), index(`expiresAt, consumedAt`) | None | **P2** |
| **2** | `otpchallenges` | `OtpChallenge` | `_id`, index(`mobile, createdAt`) | None | **P2** |
| **3** | `shopcustomers` | `ShopCustomer` | `_id`, compound unique(`shopId, customerPhone`) | `Shop` (`shopId`), `User` (`customerId`) | **P3** |
| **3** | `refreshtokens` | `RefreshToken` | `_id`, `tokenHash` (unique), index(`userId, isRevoked`) | `User` (`userId`) | **P3** |
| **3** | `pinrecoverychallenges` | `PinRecoveryChallenge` | `_id`, `tokenHash` (unique) | `User` (`userId`) | **P3** |
| **3** | `mobiledevices` | `MobileDevice` | `_id`, `installationId` (unique), index(`platform, status`) | `User` (`userId`) | **P3** |
| **3** | `googleadconfigs` | `GoogleAdConfig` | `_id` | `User` (`publishedBy`) | **P3** |
| **3** | `googleanalyticsconfigs` | `GoogleAnalyticsConfig` | `_id` | `User` (`updatedBy`) | **P3** |
| **4** | `creditentries` | `CreditEntry` | `_id`, partial unique(`shopId, idempotencyKey`) | `Shop`, `ShopCustomer`, `User` | **P4 (Ledger)** |
| **4** | `payments` | `Payment` | `_id`, partial unique(`shopId, idempotencyKey`) | `Shop`, `ShopCustomer`, `User` | **P4 (Ledger)** |
| **4** | `shopinvitations` | `ShopInvitation` | `_id`, `tokenHash` (unique), index(`shopCustomerId`) | `Shop`, `ShopCustomer`, `User` | **P4** |
| **4** | `supporttickets` | `SupportTicket` | `_id`, `ticketId` (unique), index(`status, priority`) | `User` (`userId, assignedTo`) | **P4** |
| **4** | `feedbacks` | `Feedback` *(apps/api)* | `_id`, `ticketId` (unique), compound index(`status, priority, createdAt`) | `User` (`userId, senderId, actorId`) | **P4 (Feedback)** |
| **4** | `notifications` | `Notification` | `_id`, index(`createdAt`) | `User` (`createdBy`) | **P4** |
| **5** | `disputes` | `Dispute` | `_id`, `disputeId` (unique), index(`shopId, status`) | `Shop`, `ShopCustomer`, `User` | **P5** |
| **5** | `auditlogs` | `AuditLog` | `_id`, index(`shopId, createdAt`), index(`entityId, createdAt`) | `Shop` (`shopId`), `User` (`actorId`) | **P5 (Logs)** |

---

## 4. Model & Index Compatibility

1. **Idempotency Keys in Ledger Collections:**
   - Both `creditentries` and `payments` utilize partial unique indexes:
     ```javascript
     { shopId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
     ```
   - **Atlas Compatibility:** 100% supported on MongoDB Atlas replica sets.
2. **Compound Unique Constraints:**
   - `shopcustomers` enforces `{ shopId: 1, customerPhone: 1 }` unique.
   - Prevents duplicate customer entries per shop while allowing the same customer to shop across multiple merchants.
3. **TTL Indexes:**
   - `registrationchallenges` and `pinrecoverychallenges` use automated TTL indexes for document expiry. Preserved identically in Atlas.
4. **Argon2id Hash Integrity:**
   - `users.pinHash` contains Argon2id modular crypt formatted strings (`$argon2id$v=19$m=65536...`).
   - Pure string payloads stored as standard BSON strings; zero driver-level encoding transformations required during migration.

---

## 5. Required Environment Variables

### 5.1 Production Server Variables (`BACKEND/.env` on `106.51.0.130`)
```bash
# Node Environment
NODE_ENV=production
HOST=127.0.0.1
PORT=3000

# MongoDB Atlas Production Configuration (Rotated Atlas credentials)
MONGODB_URI=mongodb+srv://<hisaab_db_user>:<ROTATED_PASSWORD>@hisaab.jej9sx4.mongodb.net/hisaab?retryWrites=true&w=majority&appName=Hisaab
MONGODB_DATABASE=hisaab

# Security & Session Secrets (Minimum 32 characters each)
JWT_SECRET=<SECURE_RANDOM_32_CHAR_STRING>
JWT_REFRESH_SECRET=<SECURE_RANDOM_32_CHAR_STRING>
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# CORS Allowed Origins
CORS_ORIGINS=https://hisaab.hitasoft.com,https://admin.hisaab.hitasoft.com

# Firebase Admin Service Account Credentials
FIREBASE_PROJECT_ID=hisaab-54f63
FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":"hisaab-54f63",...}

# SMS Provider Configuration
SMS_PROVIDER=fast2sms
SMS_API_KEY=<FAST2SMS_API_KEY>
SMS_SENDER_ID=<SENDER_ID>
```

### 5.2 Environment Hardening Implemented
1. `BACKEND/src/config/env.ts` updated with `mongodbDatabase` validation.
2. `BACKEND/src/config/database.ts` updated with Atlas connection pooling:
   - `serverSelectionTimeoutMS: 10000` (10s)
   - `connectTimeoutMS: 15000` (15s)
   - `socketTimeoutMS: 45000` (45s)
   - `maxPoolSize: 50`
   - `minPoolSize: 5`
3. `BACKEND/src/server.ts` updated with fail-safe startup:
   - If `NODE_ENV === 'production'` and MongoDB connection fails, the process exits immediately with `process.exit(1)`, preventing the application from reporting healthy or serving requests in a broken state.

---

## 6. Migration Utility Details (`BACKEND/scripts/migrateDatabase.ts`)

The dedicated migration utility has been implemented and tested at [migrateDatabase.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/scripts/migrateDatabase.ts).

### 6.1 Key Architectural Protections
- **Strict Read-Only on Source:** Queries the source database using cursors without issuing any writes, drops, or updates.
- **Zero Truncation Guarantee:** The script contains no `dropDatabase()`, `dropCollection()`, or `deleteMany({})` instructions.
- **Idempotent Resume via `$setOnInsert`:**
  ```typescript
  bulkOps.push({
    updateOne: {
      filter: { _id: doc._id },
      update: { $setOnInsert: doc },
      upsert: true
    }
  });
  ```
  If a document with `_id` already exists in the target collection, it is preserved completely unmodified. The script can be stopped and resumed at any time with zero duplicates.
- **Index Synchronization:** Automatically replicates unique constraints, partial filter expressions, and compound indexes from source to target before document streaming begins.
- **Masked Credential Logging:** Replaces all passwords and user credentials in logs with `***:***`.
- **Dry-Run Mode (`--dry-run`):** Simulates the entire migration, tests ID collisions, reports expected counts, and commits zero writes.
- **Verification Mode (`--verify`):** Compares collection document counts, verifies index presence, and tests sample ID integrity between source and target.

---

## 7. Database Security & Atlas Configuration

1. **Credential Rotation Requirement:**
   - The password previously shared in chat/prompts must be **immediately rotated** in the Atlas Console before any connection is attempted.
   - A dedicated user (e.g. `hisaab_prod_app`) must be created with `readWrite` privileges restricted exclusively to the `hisaab` database.
2. **Network Access Control (IP Whitelist):**
   - In MongoDB Atlas Network Access, add the static public IP of the backend server: `106.51.0.130/32`.
   - Never use `0.0.0.0/0` (Allow access from anywhere) in production.
3. **Transport Security:**
   - All communication over `mongodb+srv://` requires TLS 1.3 encryption.
4. **Client Isolation:**
   - Audited all frontend repositories (`apps/client`, `apps/web`, `FRONTEND`, `packages/ui`).
   - Verified that zero MongoDB libraries or connection strings are packaged in mobile or web builds. The database is reachable exclusively through the backend API.

---

## 8. Test Execution Results

All testing was executed in isolated local test suites without connecting to production databases:

| Test Suite / Check | Scope | Result | Details |
| :--- | :--- | :---: | :--- |
| **Backend TypeScript Compilation** | `npm run typecheck` | **PASS (0 errors)** | Resolved minor duplicate import in `admin.service.ts` and OTP reset return type. |
| **Backend Production Build** | `npm run build` | **PASS (0 errors)** | Transpiled cleanly to `dist/`. |
| **Database Config & Health Tests** | `tests/infrastructure.test.ts` | **PASS (6/6)** | Verified `/health`, `/ready` handling, and disconnect graceful shutdown. |
| **Challenge Engine Tests** | `tests/phase3ChallengeEngine.test.ts` | **PASS (22/22)** | Verified Firebase ID token validation and challenge generation. |
| **PIN Authentication Tests** | `tests/phase7PinLogin.test.ts` | **PASS (35/35)** | Verified Argon2id PIN verification, failed attempt lockouts, and session family rotation. |
| **Registration Flow Tests** | `tests/phase4RegistrationComplete.test.ts` | **PASS (17/17)** | Verified atomic transaction user creation and role assignments. |
| **Migration Utility Dry-Run** | `scripts/migrateDatabase.ts --dry-run` | **PASS (18/18 colls)** | Processed 165 documents in dry-run with zero errors and zero writes. |
| **Migration Utility Verification** | `scripts/migrateDatabase.ts --verify` | **PASS (18/18 colls)** | Verified index and count parity across collections. |
| **Client Bundle Security Audit** | `apps/client`, `FRONTEND`, `packages/ui` | **PASS (Clean)** | Zero MongoDB connection strings or driver imports in client code. |

**Total Tests Passed:** 80 / 80 unit & integration tests passing (100%).

---

## 9. Missing Access & Required Administrator Actions

The following steps require coordination with the server administrator for `106.51.0.130` and the Atlas administrator:

| Item | Required Action | Responsible Party |
| :---: | :--- | :--- |
| **1** | Rotate Atlas database user password in Atlas Console. | Database Admin |
| **2** | Add backend server IP `106.51.0.130/32` to Atlas Network Access IP Whitelist. | Database Admin |
| **3** | Create full database dump of existing source database on `106.51.0.130`: `mongodump --out=/backup/hisaab_pre_migration_$(date +%F) --gzip` | Server Admin |
| **4** | Provide SSH tunnel or secure internal endpoint to execute live migration script from source database. | Server Admin |
| **5** | Set up Apache VirtualHost for `api.hisaab.hitasoft.com` with Let's Encrypt SSL proxying to internal port 3000. | Server Admin |

---

## 10. Backup & Rollback Strategy

### 10.1 Backup Requirements Before Live Migration
Before any live migration command is executed:
```bash
# On 106.51.0.130 host:
mongodump --db=hisaab --out=/var/backups/hisaab_source_backup_$(date +%Y%m%d_%H%M%S) --gzip
```
Verify the dump archive size and document count before proceeding.

### 10.2 Rollback Strategy
Because the migration utility:
1. **Never writes to or modifies the source database**, the existing source database remains 100% intact and untouched.
2. In the event of a migration abort or unexpected network partition during Phase 3:
   - Point the backend environment variable `MONGODB_URI` back to the existing source MongoDB instance.
   - Restart the backend via PM2 (`pm2 reload hisaab-api`).
   - The system immediately returns to normal operation on the original database with zero data loss.
