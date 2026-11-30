# HISAAB — PHASE 3.6.1.5
## Deployment Package and Backup Plan

**Date:** 2026-11-25  

---

- **Frontend Package:** `FRONTEND/dist/` (exported with `EXPO_PUBLIC_API_URL=https://hisaab.hitasoft.in`).
- **Backend Package:** `BACKEND/dist/`, `BACKEND/package.json`, `BACKEND/package-lock.json` (install prod deps on server with `npm ci --omit=dev`).
- **Excluded:** `.env`, `node_modules` (rebuilt on Linux), local DBs, logs, `.git`.
- **Pre-Deploy Backup:** Archive `/var/www/hisaab/Frontend/` and `/etc/apache2/sites-enabled/hisaab.hitasoft.in.conf` before replacement.
- **Status:** **PASS**
