# Hisaab — Production Rollback Plan

This rollback plan provides deterministic, fail-safe procedures to revert Hisaab deployments on server `106.51.0.130` without impacting other co-hosted applications.

---

## 1. Rollback Triggers

Initiate this rollback procedure immediately if any of the following occur during or after deployment:
1. **API Process Failure**: PM2 process `hisaab-api` fails to start or enters an `errored` / `crash-loop` state.
2. **Health Check Failure**: `curl -f http://127.0.0.1:<PORT>/api/v1/ready` returns `503 Service Unavailable` or connection refused.
3. **Co-hosted App Impact**: Any other PM2 process or website on the server reports downtime or conflicts.
4. **Port Conflict**: The selected API port was claimed by another service.
5. **Nginx Configuration Failure**: `sudo nginx -t` fails, threatening Nginx reload.
6. **Frontend Routing Failure**: The web interface returns 502/504 Bad Gateway or blank screens due to build errors.

---

## 2. Pre-Deployment Backup Checklist (Prerequisite)

Before any new deployment script touches the server, ensure the pre-deployment backup has been created:

```bash
# 1. Capture timestamp
BACKUP_TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/var/backups/hisaab/release_${BACKUP_TIMESTAMP}"
sudo mkdir -p "${BACKUP_DIR}"

# 2. Backup existing Hisaab build and environment files (if directory exists)
if [ -d "/var/www/hisaab" ]; then
    echo "Backing up current Hisaab directory..."
    sudo cp -r /var/www/hisaab/apps/api/dist "${BACKUP_DIR}/api_dist" 2>/dev/null || true
    sudo cp -r /var/www/hisaab/apps/web/dist "${BACKUP_DIR}/web_dist" 2>/dev/null || true
    sudo cp /var/www/hisaab/apps/api/.env "${BACKUP_DIR}/api.env" 2>/dev/null || true
    sudo cp /var/www/hisaab/ecosystem.config.cjs "${BACKUP_DIR}/ecosystem.config.cjs" 2>/dev/null || true
fi

# 3. Backup Nginx site configuration
if [ -f "/etc/nginx/sites-available/hisaab.conf" ]; then
    sudo cp /etc/nginx/sites-available/hisaab.conf "${BACKUP_DIR}/nginx_hisaab.conf"
fi

# 4. Backup database state (non-destructive dump of 'hisaab' collection only)
if command -v mongodump >/dev/null 2>&1; then
    echo "Creating safety MongoDB snapshot..."
    # Replace credentials/URI with server environment configuration
    mongodump --uri="${MONGODB_URI}" --db=hisaab --out="${BACKUP_DIR}/mongodump" --gzip 2>/dev/null || true
fi
```

---

## 3. Step-by-Step Rollback Execution

### Step 3.1: Stop Failed Hisaab PM2 Process
Target **only** `hisaab-api`. Never touch other running processes.

```bash
# Check status
pm2 status

# Stop only hisaab-api
pm2 stop hisaab-api 2>/dev/null || true
```

### Step 3.2: Revert Backend Service to Previous Known Good Build
```bash
LATEST_BACKUP=$(ls -td /var/backups/hisaab/release_* | head -1)
echo "Restoring from: ${LATEST_BACKUP}"

# Restore compiled API dist and environment file
if [ -d "${LATEST_BACKUP}/api_dist" ]; then
    sudo rm -rf /var/www/hisaab/apps/api/dist
    sudo cp -r "${LATEST_BACKUP}/api_dist" /var/www/hisaab/apps/api/dist
fi

if [ -f "${LATEST_BACKUP}/api.env" ]; then
    sudo cp "${LATEST_BACKUP}/api.env" /var/www/hisaab/apps/api/.env
fi

if [ -f "${LATEST_BACKUP}/ecosystem.config.cjs" ]; then
    sudo cp "${LATEST_BACKUP}/ecosystem.config.cjs" /var/www/hisaab/ecosystem.config.cjs
fi

# Restart the previous backend build under PM2
pm2 restart hisaab-api || pm2 start /var/www/hisaab/ecosystem.config.cjs --env production
pm2 save
```

### Step 3.3: Revert Frontend Web Assets
```bash
if [ -d "${LATEST_BACKUP}/web_dist" ]; then
    sudo rm -rf /var/www/hisaab/apps/web/dist
    sudo cp -r "${LATEST_BACKUP}/web_dist" /var/www/hisaab/apps/web/dist
    sudo chown -R www-data:www-data /var/www/hisaab/apps/web/dist
fi
```

### Step 3.4: Revert Nginx Configuration (If Modified)
```bash
if [ -f "${LATEST_BACKUP}/nginx_hisaab.conf" ]; then
    sudo cp "${LATEST_BACKUP}/nginx_hisaab.conf" /etc/nginx/sites-available/hisaab.conf
    sudo nginx -t && sudo systemctl reload nginx
fi
```

### Step 3.5: Database Restoration (Only if Data Invariant Was Compromised)
> [!WARNING]
> Database restoration must only be executed if data corruption occurred. Financial ledger records must not be overwritten unless strictly necessary.

```bash
if [ -d "${LATEST_BACKUP}/mongodump/hisaab" ]; then
    echo "Restoring Hisaab database collection..."
    mongorestore --uri="${MONGODB_URI}" --db=hisaab "${LATEST_BACKUP}/mongodump/hisaab" --drop --gzip
fi
```

---

## 4. Post-Rollback Verification

Execute the following verification commands to ensure complete recovery:

1. **Verify Hisaab API Health**:
   ```bash
   curl -f -s http://127.0.0.1:3000/api/v1/ready | grep '"ready":true'
   # Expected output contains: {"success":true,"data":{"ready":true}}
   ```

2. **Verify Co-Hosted Applications Health**:
   ```bash
   # Check that all other PM2 apps are online
   pm2 status

   # Check Nginx syntax and status
   sudo nginx -t
   sudo systemctl status nginx --no-pager
   ```

3. **Verify Hisaab Specific Error Logs**:
   ```bash
   pm2 logs hisaab-api --lines 50 --nostream
   ```
