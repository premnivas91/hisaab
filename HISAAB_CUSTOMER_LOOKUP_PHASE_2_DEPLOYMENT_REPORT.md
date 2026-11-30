# Hisaab — Existing Customer Lookup Fix: Phase 2 Production Deployment & Verification Report

**Deployment Date & Time:** 2026-11-27 18:08 IST (12:38 UTC)  
**Target Environment:** Production (`https://hisaab.hitasoft.com`)  
**SSH Host:** `admin_hts@hisaab.hitasoft.com`

---

## 1. Status Summary

| Category | Status | Details |
| :--- | :--- | :--- |
| **Implemented** | Complete | Backend `GET /api/v1/shops/:shopId/customers/lookup`, `POST /customers` role guard, Frontend `QuickActionModal.tsx` & `client.ts`. |
| **Automated Tests** | Passed | `BACKEND/tests/customerLookupAndLinking.test.ts` (7/7 passed), Backend `tsc --noEmit` & `tsc`, Frontend `tsc --noEmit` & `expo export --platform web`. |
| **Deployed (Backend)** | Complete | Deployed `BACKEND/dist/*` and `BACKEND/src/routes/customers.ts` to `/var/www/hisaab/Backend/`; restarted `hisaab-api` (PID 979425, online). |
| **Deployed (Frontend Web)** | Complete | Deployed `FRONTEND/dist/*` (Expo web export) to `/var/www/hisaab/Frontend/`. |
| **Physically Verified (Android)** | Pending APK Build/Install | Device `10BE8B22PZ000CS` is connected via ADB, but an updated Android APK containing the `QuickActionModal.tsx` change has not yet been built/installed and manually walked through on-device. |

---

## 2. Pre-Deployment Audit & Builds
- **Backend TypeScript (`npm run typecheck`)**: Passed (0 errors).
- **Backend Production Build (`npm run build`)**: Passed (0 errors).
- **Backend Customer Lookup Tests (`npx jest tests/customerLookupAndLinking.test.ts`)**: 7 passed, 7 total.
- **Frontend TypeScript (`npm run typecheck`)**: Passed (0 errors).
- **Frontend Production Web Build (`npm run build:web`)**: Passed (`Exported: dist`, 18 static routes, web bundle `index-e30f11e1015a6b3478d8e6a6c23ed816.js` 2.9MB).
- **Security & Privacy Audit**:
  - `GET /api/v1/shops/:shopId/customers/lookup` enforces `authenticate`, `requireShopOwner()`, and `findOwnedShop(shopId, ownerId)`.
  - Returns only minimal fields (`userId`, `name`, `displayPhone`) for `REGISTERED_UNLINKED` and never exposes PINs, OTPs, tokens, or unrelated shop data.

---

## 3. Production Backup & Rollback
Backups were created on `admin_hts@hisaab.hitasoft.com` prior to deployment:
- **Backend Backup:** `/home/admin_hts/hisaab_backups/backend_dist_20261127_123627.tar.gz` (185K)
- **Frontend Backup:** `/home/admin_hts/hisaab_backups/frontend_full_20261127.tar.gz` (2.5M)

**Rollback Procedure (if needed):**
```bash
tar -xzf ~/hisaab_backups/backend_dist_20261127_123627.tar.gz -C /var/www/hisaab/Backend
tar -xzf ~/hisaab_backups/frontend_full_20261127.tar.gz -C /var/www/hisaab
pm2 restart hisaab-api
```

---

## 4. PM2 & API Health Verification
- **PM2 Process (`hisaab-api`)**: `online` (PID `979425`, fork mode, 0% CPU, 58.2MB).
- **Health Endpoint (`GET https://hisaab.hitasoft.com/api/v1/health`)**:
  - `HTTP 200`: `{"success":true,"data":{"service":"Hisaab","status":"healthy","environment":"production","timestamp":"2026-11-27T12:38:03.109Z","version":"1.0.0"}}`
- **Unauthenticated Lookup Rejection (`GET https://hisaab.hitasoft.com/api/v1/shops/000000000000000000000000/customers/lookup?phone=7708006989`)**:
  - `HTTP 401`: `{"success":false,"error":{"code":"UNAUTHORIZED","message":"Authentication token missing or invalid."}}`

---

## 5. Next Steps for Physical Android Verification
1. Build and install the updated Android release/dev APK from `FRONTEND/` onto device `10BE8B22PZ000CS`.
2. Sign in as Shop Owner (`9789815228`), open **Add Credit**, search `7708006989`, and verify:
   - Registered customer name (`Mahalaxmi`) and `Hisaab User` badge appear.
   - `+ New Customer` provisional flow is NOT displayed.
   - Link the customer without submitting a credit/debit transaction, then verify the shop appears under **My Shops** on the customer account (`7708006989`).
