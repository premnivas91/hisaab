# HISAAB — PHASE 3.6.2.9.1
## Expo Error Root Cause Report

**Date:** 2026-11-25  

---

- **Error Location:** `FRONTEND/src/api/client.ts:121` (`Production EXPO_PUBLIC_API_URL must use HTTPS or local LAN test IP.`).
- **Root Cause:** `resolveApiBaseUrl()` runs at module top-level during Expo Router static rendering (`render.js.bundle` with `transform.environment=node`), where `babel-preset-expo` does not inline `EXPO_PUBLIC_DEPLOYMENT_TARGET` into Node SSR bundles the same way as client bundles.
- **Status:** **PASS** (Root cause identified)
