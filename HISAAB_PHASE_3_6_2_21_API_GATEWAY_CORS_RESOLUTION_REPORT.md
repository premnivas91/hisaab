# HISAAB — PHASE 3.6.2.21
## Production API Gateway, CORS & OPTIONS Preflight Resolution Report

**Date:** 2026-11-25  

---

### Final Status: **BLOCKED** (Apache `/api/` proxy requires administrator `sudo` update)

### 1. Backend Health & CORS Update
- **`.env` Backup:** `/home/admin_hts/hisaab_backups/20261125_134900/backend.env.bak` (`chmod 600`) — **PASS**
- **`CORS_ORIGINS` Updated:** `https://hisaab.hitasoft.com,http://hisaab.hitasoft.com` — **PASS**
- **PM2 `hisaab-api`:** Restarted with `--update-env`, `online` — **PASS**

### 2. Public HTTPS API & Preflight
- **`https://hisaab.hitasoft.com/api/v1/health`:** **FAIL** (`HTTP/1.1 404 Not Found` — Apache still forwards `/api/` to `127.0.0.1:3000/` without `/api/`).
- **Port `3000` Firewall:** Remains closed externally (**PASS**).

### 3. Pending Administrator Action (`sudo` required on `106.51.0.130`)
Update `/etc/apache2/sites-enabled/hisaab.hitasoft.in-le-ssl.conf` inside `<VirtualHost *:443>`:
```apache
ProxyPreserveHost On
ProxyPass /api/ http://127.0.0.1:3000/api/
ProxyPassReverse /api/ http://127.0.0.1:3000/api/
```
Then run:
```bash
sudo apache2ctl configtest && sudo systemctl reload apache2
```
