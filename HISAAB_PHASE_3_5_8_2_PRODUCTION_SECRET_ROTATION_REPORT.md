# HISAAB — PHASE 3.5.8.2
## Production Secret Rotation Report

**Date:** 2026-11-25  

---

| Secret | Status | Notes |
| --- | --- | --- |
| `ATLAS_URI` DB password | **BLOCKED** | Requires manual password rotation in MongoDB Atlas → Database Access |
| `JWT_SECRET` | **NOT RUN** | To be generated (>= 32 chars) and written to `/var/www/hisaab/Backend/.env` during deployment |
| `JWT_REFRESH_SECRET` | **NOT RUN** | To be generated independently (>= 32 chars) and written to `/var/www/hisaab/Backend/.env` during deployment |
