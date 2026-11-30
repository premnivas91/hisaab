# Phase 06 — Shared React UI and Live API Integration

## Executive Summary

Phase 06 connected the shared React Native / Expo / React Native Web frontend (`apps/client`) to the live backend REST APIs implemented in Phase 05. The frontend now communicates exclusively with the single backend API server (`/api/v1`) using TanStack Query, typed contracts from `@hisaab/contracts`, and strict financial integrity rules (integer paise handling, idempotency keys, overpayment prevention, and server-side balance calculations).

No mock financial data, local-only balance calculations, or hardcoded balances are used in any part of the UI.

---

## Architecture & Integration Details

### 1. Unified Query Client & Centralized Keys
- Configured TanStack Query Client (`apps/client/src/query/queryClient.ts`) with:
  - `staleTime: 30_000` (30 seconds) for standard business data.
  - `gcTime: 10 * 60_000` (10 minutes) cache retention.
  - Automatic retry controls (disabled for 4xx client errors, retries on 5xx/network errors).
- Centralized Query Keys (`apps/client/src/query/queryKeys.ts`) defining structured query key factories:
  - `myShops` (`['shops', 'list']`)
  - `shopDetails(shopId)` (`['shops', 'detail', shopId]`)
  - `shopDashboard(shopId)` (`['shops', 'dashboard', shopId]`)
  - `shopCustomers(shopId, params)` (`['shops', shopId, 'customers', params]`)
  - `customerDetails(shopId, customerId)` (`['shops', shopId, 'customers', customerId]`)
  - `credits(shopId, customerId)` (`['shops', shopId, 'credits', { customerId }]`)
  - `payments(shopId, customerId)` (`['shops', shopId, 'payments', { customerId }]`)
  - `customerShops` (`['customer', 'shops']`)
  - `customerStatement(customerId)` (`['customer', 'statement', customerId]`)

### 2. Multi-Store Context (`ShopContext`)
- `apps/client/src/context/ShopContext.tsx`:
  - Automatically loads owner's shops via `fetchMyShops()`.
  - Persists active shop selection in memory and provides `selectedShop`, `selectedShopId`, and store switcher selector to all components.
  - Defaults to the first active shop on sign-in.

### 3. Integrated Screens

#### Screen A: Authentication View (`AuthView.tsx`)
- Phone entry with Indian phone regex validation (`+91`).
- Verification code entry with live cooldown timer and Dev OTP display in development mode.
- Auto-token rotation handling via `tokenStorage` and `AuthContext`.

#### Screen B: Shop Dashboard View (`ShopDashboardView.tsx`)
- Shop switcher supporting merchants with multiple branches/stores.
- Displays server-calculated metrics:
  - **Net Outstanding (You Will Get)** (`netOutstandingRupees`).
  - **Total Credit Given** (`totalReceivablesMinor`).
  - **Total Payments Received** (`totalReceivedMinor`).
  - **Active Registered Customers Count**.
- Live recent store transaction feed showing latest credits and payments with status tags.
- Full pull-to-refresh integration.

#### Screen C: Customer List View (`CustomerListView.tsx`)
- Live paginated listing of customers under the selected store (`/api/v1/shops/:shopId/customers`).
- Real-time search with debounced backend query.
- Displays authoritative server-calculated balances (`outstandingBalanceRupees` or `outstandingBalanceMinor / 100`).
- "Add Customer" modal that dispatches `POST /api/v1/shops/:shopId/customers` with immediate query invalidation.

#### Screen D & E: Customer Detail & Financial Transactions View (`CustomerDetailAndTransactionView.tsx`)
- Customer profile header: Name, phone, address, notes, and live outstanding debt card.
- Sub-tabs for filtering ledger: **All Transactions**, **Credit History (Udhaar)**, **Payment History (Jama)**.
- **Give Credit Modal (Udhaar)**:
  - Dispatches `POST /api/v1/shops/:shopId/credits`.
  - Auto-converts user rupee input to integer minor units (paise).
  - Supplies a unique `idempotencyKey` to prevent double-charging on network retry.
  - Automatically invalidates `customerDetails`, `credits`, `shopCustomers`, and `shopDashboard`.
- **Accept Payment Modal (Jama)**:
  - Dispatches `POST /api/v1/shops/:shopId/payments`.
  - Enforces payment methods (`CASH`, `UPI`, `BANK_TRANSFER`).
  - Supplies a unique `idempotencyKey`.
  - Server enforces overpayment prevention (rejects payment $> \text{outstanding debt}$).
  - Automatically invalidates relevant caches.

---

## Verification & Build Results

1. **TypeScript Compilation (`npm run typecheck`)**:
   - `packages/contracts`: PASS (`tsc --noEmit`)
   - `packages/config`: PASS (`tsc --noEmit`)
   - `apps/api`: PASS (`tsc --noEmit`)
   - `apps/client`: PASS (`tsc --noEmit`)
   - Exit Code: `0`

2. **Web Production Bundle (`npm --workspace=apps/client run build:web`)**:
   - Bundled with Expo Metro static web export.
   - 5 Web bundles generated (`entry`, `_layout`, `index`, `_sitemap`, `+not-found`).
   - Output directory: `apps/client/dist`.
   - Exit Code: `0`

3. **Backend Test Suite (`npm --workspace=apps/api test`)**:
   - 4 Test suites, 43 passing tests:
     - `financialLedger.test.ts` (10 tests)
     - `infrastructure.test.ts` (9 tests)
     - `auth.test.ts` (11 tests)
     - `businessApi.test.ts` (13 tests)
   - Exit Code: `0`
