# HISAAB — PHASE 3.6.2.9.3
## Centralized API Validation Report

**Date:** 2026-11-25  

---

- Extracted and exported `validateApiBaseUrl(envUrl, deploymentTarget, isDev)` in `FRONTEND/src/api/client.ts`.
- Allows `http://hisaab.hitasoft.com` **only** when `deploymentTarget === 'testing'`, while preserving HTTPS enforcement for production and rejecting arbitrary HTTP domains.
- **Status:** **PASS**
