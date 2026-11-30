# HISAAB — PHASE 3.5.7.4
## Deployment Isolation Report

**Date:** 2026-11-25  

---

### Isolation Configuration
- **Backend Directory:** `/var/www/hisaab/Backend/` (currently empty)
- **Frontend Directory:** `/var/www/hisaab/Frontend/`
- **Backend Port:** `3000` (verified unused on `106.51.0.130`)
- **PM2 Process Name:** `hisaab-api`
- **Apache Routing:** Proxy `/api/` -> `http://127.0.0.1:3000/api/` inside `hisaab.hitasoft.in` VirtualHost without touching other sites in `/etc/apache2/sites-enabled/`.
- **Status:** **PASS**
