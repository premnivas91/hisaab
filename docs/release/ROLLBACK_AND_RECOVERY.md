# Hisaab Phase 10 — Rollback and Disaster Recovery Runbook

## 1. Principles & Objectives

- **RTO (Recovery Time Objective)**: < 15 minutes for API service rollback; < 1 hour for full database restoration.
- **RPO (Recovery Point Objective)**: < 1 hour for operational database recovery.
- **Zero Data Loss on Financial Records**: Transaction and ledger collections must maintain strict ACID consistency without orphan entries.

---

## 2. Emergency Version Rollback (API & Web)

If a newly deployed release introduces breaking bugs or severe regressions:

### Step 1: Drain Traffic or Display Maintenance Page (if database corrupted)
If the regression is cosmetic or purely backend logic without schema corruption, skip to Step 2.
```bash
# Optional: switch Nginx to maintenance mode
sudo cp /var/www/hisaab/maintenance.html /var/www/hisaab/apps/client/dist/index.html
```

### Step 2: Roll Back API Binary / Code
Using Git tags or pre-built artifact releases:
```bash
cd /var/www/hisaab

# Checkout previous release tag (e.g. v1.0.4)
git checkout tags/v1.0.4

# Re-run build for reliable artifact compilation
npm ci --omit=dev
npm --workspace=@hisaab/contracts run build
npm --workspace=@hisaab/config run build
npm --workspace=@hisaab/api run build

# Gracefully reload PM2 workers with zero downtime
pm2 reload ecosystem.config.js --update-env
```

### Step 3: Roll Back Web SPA Assets
```bash
# If using versioned artifact directories (e.g. /var/www/hisaab/releases/v1.0.4/client/dist)
sudo rm /var/www/hisaab/apps/client/dist
sudo ln -s /var/www/hisaab/releases/v1.0.4/client/dist /var/www/hisaab/apps/client/dist

# Reload Nginx
sudo systemctl reload nginx
```

### Step 4: Validate Health
```bash
curl -f https://api.hisaab.com/health || echo "HEALTH CHECK FAILED"
curl -f https://api.hisaab.com/readiness || echo "READINESS CHECK FAILED"
```

---

## 3. MongoDB Backup Procedures

### 3.1 Automated Snapshot Schedule
Use standard cron with `mongodump` archiving directly to encrypted off-site cloud storage (AWS S3, Google Cloud Storage, or Azure Blob).

```bash
#!/usr/bin/env bash
# /usr/local/bin/backup-hisaab-mongo.sh
set -euo pipefail

BACKUP_DIR="/var/backups/mongodb"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
ARCHIVE_NAME="hisaab_backup_${TIMESTAMP}.gz"
MONGODB_URI="mongodb://backup_user:${BACKUP_PASSWORD}@127.0.0.1:27017/hisaab_production?authSource=admin"

mkdir -p "${BACKUP_DIR}"

# Run consistent dump using archive compression
mongodump --uri="${MONGODB_URI}" --archive="${BACKUP_DIR}/${ARCHIVE_NAME}" --gzip --oplog

# Sync to S3 encrypted bucket
aws s3 cp "${BACKUP_DIR}/${ARCHIVE_NAME}" "s3://hisaab-production-db-backups/${ARCHIVE_NAME}" --sse aws:kms

# Retain only last 7 days locally
find "${BACKUP_DIR}" -type f -name "hisaab_backup_*.gz" -mtime +7 -delete
```

Add cron entry running hourly:
```cron
0 * * * * /usr/local/bin/backup-hisaab-mongo.sh >> /var/log/hisaab/db-backup.log 2>&1
```

---

## 4. Database Disaster Recovery & Restoration

### Scenario A: Targeted Collection Restoration (Accidental Data Corruption)
If a single collection (e.g. `auditlogs` or `adconfigs`) is corrupted:
```bash
# Extract only specific collection from gzipped archive
mongorestore --uri="${MONGODB_URI}" --archive="/var/backups/mongodb/hisaab_backup_20261023_090000.gz" --gzip --nsInclude="hisaab_production.adconfigs" --drop
```

### Scenario B: Full Database Point-in-Time Restore (PITR)
1. Stop API processes to prevent incoming writes during restoration:
   ```bash
   sudo -u hisaab pm2 stop hisaab-api
   ```
2. Verify restore target integrity:
   ```bash
   mongorestore --uri="${MONGODB_URI}" --archive="/var/backups/mongodb/hisaab_backup_20261023_090000.gz" --gzip --oplogReplay --drop
   ```
3. Restart API and verify readiness:
   ```bash
   sudo -u hisaab pm2 start hisaab-api
   curl -s http://127.0.0.1:4000/readiness
   ```

---

## 5. Security Incident & Secret Rotation Runbook

In the event of suspected token compromise or credential leakage:

### 1. Rotate JWT Secrets
Changing `JWT_ACCESS_SECRET` immediately invalidates all active sessions across Web, Android, and iOS.
1. Generate new secrets:
   ```bash
   NEW_ACCESS_SECRET=$(openssl rand -base64 48)
   NEW_REFRESH_SECRET=$(openssl rand -base64 48)
   ```
2. Update `/var/www/hisaab/apps/api/.env.production` with new values.
3. Reload API processes:
   ```bash
   sudo -u hisaab pm2 reload hisaab-api --update-env
   ```
4. All mobile and web apps will receive `401 Unauthorized` and prompt users to re-authenticate via verified OTP.

### 2. Invalidate Stolen Refresh Tokens in MongoDB
If an individual account is compromised, revoke sessions without a full secret rotation:
```javascript
// Connect to mongo shell
use hisaab_production;

// Invalidate all refresh tokens for specific user
db.refreshtokens.deleteMany({ userId: ObjectId("<COMPROMISED_USER_ID>") });
```
