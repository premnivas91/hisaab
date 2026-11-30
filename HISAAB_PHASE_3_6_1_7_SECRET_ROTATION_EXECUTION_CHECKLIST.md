# HISAAB — PHASE 3.6.1.7
## Secret Rotation Execution Checklist (Manual / Deployment Phase)

**Date:** 2026-11-25  

---

1. Rotate `premnivasp_db_user` password in MongoDB Atlas → Database Access.
2. Update `ATLAS_URI` with the new password.
3. Generate independent `JWT_SECRET` and `JWT_REFRESH_SECRET` (>= 32 chars each).
4. Write `/var/www/hisaab/Backend/.env` (`chmod 600`).
5. Validate `GET /api/v1/health` without printing `.env` values.
6. Confirm `.env` is not in Git.
- **Status:** **NOT RUN** (deferred to authorized deployment phase).
