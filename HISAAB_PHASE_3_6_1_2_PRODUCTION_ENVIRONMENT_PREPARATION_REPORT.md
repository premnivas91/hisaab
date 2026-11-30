# HISAAB — PHASE 3.6.1.2
## Production Environment Preparation Report

**Date:** 2026-11-25  

---

### Required `/var/www/hisaab/Backend/.env` Inventory (No Secrets Included)
| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `PORT` | Yes | `3000` |
| `DB_MODE` | Yes | `atlas` |
| `ATLAS_URI` | Yes | `mongodb+srv://...` pointing to `hisaab` |
| `MONGODB_DATABASE` | Yes | `hisaab` |
| `JWT_SECRET` | Yes | Independent, >= 32 chars |
| `JWT_REFRESH_SECRET` | Yes | Independent, >= 32 chars |
| `CORS_ORIGINS` | Yes | `https://hisaab.hitasoft.in` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` (or project/client/key) | Yes | Required by `validateEnv()` in `production` |

**Status:** **PASS** (Checklist prepared; production `.env` not created yet; secret rotation not yet executed).
