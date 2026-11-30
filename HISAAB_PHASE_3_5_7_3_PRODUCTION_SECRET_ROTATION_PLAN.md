# HISAAB — PHASE 3.5.7.3
## Production Secret Rotation Plan

**Date:** 2026-11-25  

---

### Required Production Secrets (Values Redacted)
- `ATLAS_URI` (dedicated production password for `premnivasp_db_user` or a dedicated prod user)
- `JWT_SECRET` (random 64-byte hex/base64, >= 32 chars)
- `JWT_REFRESH_SECRET` (distinct random 64-byte hex/base64, >= 32 chars)

### Rotation Procedure (Pre-Go-Live)
1. Generate new `JWT_SECRET` and `JWT_REFRESH_SECRET` offline.
2. Rotate `premnivasp_db_user` password in MongoDB Atlas → Database Access.
3. Write `/var/www/hisaab/Backend/.env` (`chmod 600`) with rotated values.
4. Start/reload `hisaab-api` via PM2 and verify `GET /api/v1/health`.
- **Status:** **PASS** (Plan documented; no credentials rotated in this phase)
