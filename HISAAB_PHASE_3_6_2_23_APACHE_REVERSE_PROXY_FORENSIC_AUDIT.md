# HISAAB — PHASE 3.6.2.23
## Apache Reverse Proxy Forensic Audit

**Date:** 2026-11-25  

---

### Final Status: **PARTIALLY RESOLVED** (Root cause 100% identified; administrator `sudo` action pending)

### 1. Confirmed Root Cause
In `/etc/apache2/sites-enabled/hisaab.hitasoft.in-le-ssl.conf` (`ServerName hisaab.hitasoft.com`), Apache is currently proxying `/api/` to **port `8003` (`Hitasoft-Invoice`)** instead of **port `3000` (`hisaab-api`)**:
```apache
    # Hitasoft Invoix API -> Node.js backend (PM2 "Hitasoft-Invoice", port 8003)
    ProxyPass        /api/ http://127.0.0.1:8003/api/
    ProxyPassReverse /api/ http://127.0.0.1:8003/api/
    ProxyPass        /health http://127.0.0.1:8003/health
    ProxyPass        /ready  http://127.0.0.1:8003/ready
```

### 2. PM2 `hisaab-api` Status
- `pm2 list` showed `hisaab-api` (`pid 853350`, `↺ 295`, `uptime 0s`, `online`).

### 3. Proposed Minimal Correction
In `/etc/apache2/sites-enabled/hisaab.hitasoft.in-le-ssl.conf` inside `<VirtualHost *:443>`:
- Replace `8003` with `3000`:
```apache
    ProxyPass        /api/ http://127.0.0.1:3000/api/
    ProxyPassReverse /api/ http://127.0.0.1:3000/api/
    ProxyPass        /health http://127.0.0.1:3000/health
    ProxyPass        /ready  http://127.0.0.1:3000/ready
```

### 4. Administrator Runbook (`sudo` required on `106.51.0.130`)
1. Backup:
   ```bash
   sudo cp /etc/apache2/sites-enabled/hisaab.hitasoft.in-le-ssl.conf /home/admin_hts/hisaab_backups/hisaab-ssl-before-api-proxy.conf.bak
   ```
2. Update `8003` -> `3000` in `/etc/apache2/sites-enabled/hisaab.hitasoft.in-le-ssl.conf`.
3. Validate and reload:
   ```bash
   sudo apache2ctl configtest && sudo systemctl reload apache2
   ```
4. Rollback (if needed):
   ```bash
   sudo cp /home/admin_hts/hisaab_backups/hisaab-ssl-before-api-proxy.conf.bak /etc/apache2/sites-enabled/hisaab.hitasoft.in-le-ssl.conf && sudo apache2ctl configtest && sudo systemctl reload apache2
   ```
