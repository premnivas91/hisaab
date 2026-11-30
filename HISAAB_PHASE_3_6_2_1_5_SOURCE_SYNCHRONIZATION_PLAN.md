# HISAAB — PHASE 3.6.2.1.5
## Source Synchronization Plan (NOT EXECUTED)

**Date:** 2026-11-25  

---

- **Frontend:** Export `FRONTEND/dist/` with `EXPO_PUBLIC_API_URL=http://hisaab.hitasoft.com` (or `https://hisaab.hitasoft.com` once SSL is enabled), backup `/var/www/hisaab/Frontend/`, and upload `dist/`.
- **Backend:** Upload `BACKEND/dist/`, `BACKEND/package.json`, `BACKEND/package-lock.json` to `/var/www/hisaab/Backend/`, run `npm ci --omit=dev`, create `/var/www/hisaab/Backend/.env` (`DB_MODE=atlas`, `NODE_ENV=production`, `PORT=3000`), and start `hisaab-api` via PM2.
- **Excluded:** `.env`, `node_modules`, local DBs, logs, caches.
- **Status:** **PASS**
