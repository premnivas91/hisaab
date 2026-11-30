# HISAAB — PHASE 3.5.6.7
## Deployment and Rollback Runbook (FUTURE DEPLOYMENT ONLY)

**Date:** 2026-11-25  

---

### Ordered Deployment Sequence (FUTURE DEPLOYMENT ONLY — DO NOT EXECUTE)
1. **Approval & Window:** Obtain deployment approval.
2. **Backups:** Archive existing `/var/www/hisaab/Frontend/` and take Atlas snapshot.
3. **Atlas Allowlist:** Add `106.51.0.130` to MongoDB Atlas Network Access.
4. **Backend Release:** Upload `BACKEND/` build (`dist/`, `package.json`, `node_modules`) to `/var/www/hisaab/Backend/` and create `/var/www/hisaab/Backend/.env` (`DB_MODE=atlas`, `NODE_ENV=production`, `PORT=3000`).
5. **PM2 Start:** `pm2 start /var/www/hisaab/Backend/dist/server.js --name hisaab-api` and `pm2 save`.
6. **Reverse Proxy & HTTPS:** Configure virtual host on `80`/`443` proxying `/api/` to `http://127.0.0.1:3000` and serving `/var/www/hisaab/Frontend/`.
7. **Frontend Release:** Build `FRONTEND/` with `EXPO_PUBLIC_API_URL=https://<domain>` and upload `dist/` to `/var/www/hisaab/Frontend/`.
8. **Smoke Tests:** Verify `GET /api/v1/health` (`200`), auth login, and read-only shop/customer endpoints.

### Rollback Plan
- `pm2 stop hisaab-api`
- Restore `/var/www/hisaab/Frontend/` from pre-deployment archive.
- **Status:** **PASS**
