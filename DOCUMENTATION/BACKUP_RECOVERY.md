# HISAAB PLATFORM – BACKUP & DISASTER RECOVERY RUNBOOK
**Document ID:** HISAAB-DR-001  
**Target RPO (Recovery Point Objective):** < 1 Hour  
**Target RTO (Recovery Time Objective):** < 30 Minutes  
**Classification:** Confidential – Operations  

---

## 1. Strategy & Architecture

Data integrity and continuous business continuity are vital for financial ledger platforms. Hisaab's disaster recovery strategy utilizes:
1. **Live Continuous Replication:** Multi-node MongoDB replica set across independent availability zones.
2. **Automated Daily Encrypted Backups:** Gzip-compressed `mongodump` dumps encrypted using AES-256-CBC and mirrored to immutable off-site cloud storage.
3. **Point-in-Time Recovery (PITR):** MongoDB oplog streaming for zero-data-loss restoration.

```
┌───────────────────────┐
│ Production MongoDB    │
│ Primary Replica Node  │
└──────────┬────────────┘
           │
           │ Hourly / Daily Backup (mongodump)
           ▼
┌───────────────────────┐
│ Backup Compression    │
│ & AES-256 Encryption  │
└──────────┬────────────┘
           │
           ├──────────────────────────────┐
           ▼                              ▼
┌───────────────────────┐     ┌───────────────────────┐
│ Local Disk Storage    │     │ Off-Site Cloud Vault  │
│ (7-Day Rolling Cache) │     │ (AWS S3 / GCS Bucket) │
└───────────────────────┘     └───────────────────────┘
```

---

## 2. Automated Backup Execution

The backup process is automated using the hardened production script at `scripts/backup-db.sh`.

### Manual Backup Trigger
```bash
# Export production connection string and backup path
export MONGODB_URI="mongodb+srv://admin:<password>@cluster0.mongodb.net/hisaab"
export BACKUP_DIR="/var/backups/hisaab"

# Execute backup
bash scripts/backup-db.sh
```

### Production Cron Schedule
Add the following entry to root cron (`crontab -e`) to execute automated daily backups at 02:00 AM IST and retain 30 days of archives:
```cron
0 2 * * * /bin/bash /opt/hisaab/scripts/backup-db.sh >> /var/log/hisaab-backup.log 2>&1
```

### Client-Side Encryption
Encrypt the generated archive prior to cloud transfer:
```bash
openssl enc -aes-256-cbc -salt -pbkdf2 \
  -in /var/backups/hisaab/hisaab_backup_20261106.tar.gz \
  -out /var/backups/hisaab/hisaab_backup_20261106.tar.gz.enc \
  -pass file:/etc/hisaab/backup_encryption_key.bin
```

---

## 3. Disaster Recovery & Restoration Procedures

> **CRITICAL PRE-REQUISITE:** Never restore directly into a live production database without executing a dry-run into a staging or isolated verification instance first.

### Step-by-Step Restoration
1. **Decrypt Backup Archive:**
   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 \
     -in hisaab_backup_20261106.tar.gz.enc \
     -out hisaab_backup_20261106.tar.gz \
     -pass file:/etc/hisaab/backup_encryption_key.bin
   ```
2. **Execute Restoration Script:**
   ```bash
   bash scripts/restore-db.sh hisaab_backup_20261106.tar.gz "mongodb://127.0.0.1:27017/hisaab"
   ```
3. **Verify Ledger Balances:**
   Run the ledger integrity reconciliation script:
   ```bash
   npm run build:api
   node dist/scripts/reconcileCustomerIdentities.js
   ```
4. **Rebuild Indexes:**
   Mongoose models automatically ensure required indexes upon application connection. Confirm all unique indexes on `User.phone`, `ShopCustomer`, and `CreditEntry.idempotencyKey` are active.

---

## 4. Disaster Recovery Drill Schedule
- **Monthly Drill:** Restore the latest backup into a secondary staging cluster.
- **Verification Criterion:** 100% of customer balances and credit entries must match production totals with 0 discrepancies.
