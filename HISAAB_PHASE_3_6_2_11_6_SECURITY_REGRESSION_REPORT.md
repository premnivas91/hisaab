# HISAAB — PHASE 3.6.2.11.6
## Security Regression Report

**Date:** 2026-11-25  

---

- `validateApiBaseUrl()` in `FRONTEND/src/api/client.ts` continues to enforce HTTPS in production and allow `http://hisaab.hitasoft.com` only when `deploymentTarget === 'testing'`.
- **Status:** **PASS**
