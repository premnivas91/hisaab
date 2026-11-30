# HISAAB — PHASE 3.6.2.26
## Apache API Gateway Configuration Report

**Date:** 2026-11-25  
**Server:** `106.51.0.130` (`admin_hts`)  

---

### Final Status: **BLOCKED** (`sudo: a password is required` on `106.51.0.130`)

### 1. Completed
- **Backup Created:** `/home/admin_hts/hisaab_backups/hisaab-ssl-before-3000.conf.bak` (`1.8K`) — **PASS**
- **Local Health (`http://127.0.0.1:3000/api/v1/health`):** `200 {"success":true,"data":{"service":"Hisaab","status":"healthy","environment":"production",...}}` — **PASS**

### 2. Required Administrator Commands (`sudo` on `106.51.0.130`)
In `/etc/apache2/sites-enabled/hisaab.hitasoft.in-le-ssl.conf`, change `8003` to `3000`:
```apache
ProxyPass        /api/ http://127.0.0.1:3000/api/
ProxyPassReverse /api/ http://127.0.0.1:3000/api/
```
Then validate and reload Apache:
```bash
sudo apache2ctl configtest && sudo systemctl reload apache2
```
