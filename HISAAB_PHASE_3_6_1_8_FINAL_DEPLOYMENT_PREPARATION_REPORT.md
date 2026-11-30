# HISAAB — PHASE 3.6.1.8
## Final Deployment Preparation Report

**Date:** 2026-11-25  

---

### Final Classification: **CONDITIONALLY READY — ACTIONS REQUIRED**

### Manual Actions Required During Phase 3.6.2 (Controlled Deployment)
1. Rotate Atlas DB password and generate `JWT_SECRET` / `JWT_REFRESH_SECRET` for `/var/www/hisaab/Backend/.env`.
2. Configure Apache HTTPS (`:443`) + `/api/` reverse proxy for `hisaab.hitasoft.in`.
3. Upload backend & frontend builds, start `hisaab-api` via PM2 on port `3000`, and run smoke tests.

**Status:** **PASS** (Preparation complete; stopped before deployment, awaiting approval for Phase 3.6.2).
