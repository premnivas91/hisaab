# HISAAB — PHASE 3.6.2.7.4
## Expo SSR HTTP Validation Fix Report

**Date:** 2026-11-25  

---

- `FRONTEND/src/api/client.ts` updated with `EXPO_PUBLIC_DEPLOYMENT_TARGET === 'testing'` for `http://hisaab.hitasoft.com`.
- `npx expo export --platform web --clear` still failed on SSR `render.js.bundle` (requires `https://hisaab.hitasoft.com` or passing `EXPO_PUBLIC_DEPLOYMENT_TARGET` in `FRONTEND/.env` during export).
- **Status:** **FAIL**
