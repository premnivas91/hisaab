# HISAAB — PHASE 3.5.6.2
## Existing Website and Resource Protection Report

**Date:** 2026-11-25  

---

### Isolation Plan
- **Existing Apps:** Ports `3004`, `8003`, `4001`, `4002`, `5010` are in use by other services and must not be touched.
- **Hisaab Backend:** Dedicated PM2 process (`hisaab-api`) on port `3000` (currently unused), reading `/var/www/hisaab/Backend/.env`.
- **Hisaab Frontend:** Static web export in `/var/www/hisaab/Frontend/`.
- **Status:** **PASS** (Isolation boundaries defined; no existing apps modified)
