# Phase 05: Shared REST APIs and Live Data

## 1. Executive Summary

Phase 05 implements the authenticated business REST APIs under `/api/v1` that serve the unified frontend across Web, Android, and iOS. All financial transactions, balance aggregations, and authorization checks remain strictly server-side.

---

## 2. API Endpoints Specification

### A. Shop Management (`/api/v1/shops`)

| Method | Endpoint | Authorization | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/shops` | Authenticated | Creates a new shop owned by the authenticated caller and adds `SHOP_OWNER` role to user profile. |
| `GET` | `/api/v1/shops` | Authenticated | Returns all active shops owned by the caller. |
| `GET` | `/api/v1/shops/:shopId` | Authenticated Owner | Retrieves detailed shop metadata (blocks non-owners with `403 FORBIDDEN`). |
| `PUT` | `/api/v1/shops/:shopId` | Authenticated Owner | Updates store name, address, and contact numbers. |

---

### B. Customer Management (`/api/v1/shops/:shopId/customers`)

| Method | Endpoint | Authorization | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/shops/:shopId/customers` | Authenticated Owner | Links a customer to the shop via normalized mobile (`+91XXXXXXXXXX`). Connects to registered `User` document if already signed up. Prevents duplicate phone entries per shop (`409`). |
| `GET` | `/api/v1/shops/:shopId/customers` | Authenticated Owner | Lists customers with pagination (`page`, `limit`), search filter, and attaches live running balance. |
| `GET` | `/api/v1/shops/:shopId/customers/:shopCustomerId` | Authenticated Owner | Retrieves a single customer relationship with running balance. |
| `GET` | `/api/v1/shops/:shopId/customers/search` | Authenticated Owner | Searches whether an Indian mobile is already registered on Hisaab. |

---

### C. Financial Credits (`/api/v1/shops/:shopId/credits`)

| Method | Endpoint | Authorization | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/shops/:shopId/credits` | Authenticated Owner | Records a credit purchase in integer paise. Enforces positive minor units, validates relationship, supports `idempotencyKey`, and logs audit trail. |
| `GET` | `/api/v1/shops/:shopId/credits` | Authenticated Owner | Lists credit history with pagination and date filters (`startDate`, `endDate`). |
| `POST` | `/api/v1/shops/:shopId/credits/:creditId/reverse` | Authenticated Owner | Reverses a finalized credit entry with a mandatory reason, preventing negative customer balance. |

---

### D. Payments (`/api/v1/shops/:shopId/payments`)

| Method | Endpoint | Authorization | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/shops/:shopId/payments` | Authenticated Owner | Records received payment in paise. Verifies payment does not exceed current outstanding balance. Supports `idempotencyKey`. |
| `GET` | `/api/v1/shops/:shopId/payments` | Authenticated Owner | Lists payment history with pagination and date filters. |
| `POST` | `/api/v1/shops/:shopId/payments/:paymentId/reverse` | Authenticated Owner | Reverses a finalized payment with reason. |

---

### E. Shop Dashboard (`/api/v1/shops/:shopId/dashboard`)

| Method | Endpoint | Authorization | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/shops/:shopId/dashboard` | Authenticated Owner | Returns shop overview, total receivables (paise), total received (paise), net outstanding, active customer count, and combined recent transaction feed. |

---

### F. Customer Multi-Shop Portal (`/api/v1/customer`)

| Method | Endpoint | Authorization | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/customer/shops` | Authenticated Customer | Lists all stores where caller is linked, outstanding balances per store, and net total debt across all stores. |
| `GET` | `/api/v1/customer/shops/:shopCustomerId/statement` | Authenticated Customer | Retrieves customer's itemized transaction ledger for a specific shop. Prevents viewing statements belonging to other users (`404`). |

---

## 3. Financial Integrity & Concurrency Controls

1. **Idempotency**: All credit entries and payment submissions support `idempotencyKey`. Repeated network calls with the same key safely return the previously committed record with `isDuplicate: true` and HTTP `200`.
2. **Server-Calculated Balances**: Every mutating endpoint recalculates and returns the latest customer running balance directly from finalized ledger entries.
3. **Overpayment Protection**: Payments exceeding the current outstanding amount are rejected with `400 Bad Request`.
4. **Append-Only Auditing**: Every store creation, customer link, credit entry, and payment records an immutable audit log entry in MongoDB.

---

## 4. Test Suite Execution Summary

4 full test suites covering 43 test cases passed with 100% success rate:
- `__tests__/infrastructure.test.ts`: Health, readiness, CORS allowlist, and 404s.
- `__tests__/auth.test.ts`: OTP generation, cooldown, verification, JWT refresh rotation, reuse detection, and session revocation.
- `__tests__/financialLedger.test.ts`: Integer minor-unit ledger math, multi-tenant isolation, overpayment protection, and non-destructive reversals.
- `__tests__/businessApi.test.ts`: Shop CRUD, customer linking, credit entries, payments, dashboard metrics, customer multi-shop view, and unauthorized access denials.

```
PASS apps/api/__tests__/financialLedger.test.ts (12 tests)
PASS apps/api/__tests__/infrastructure.test.ts (6 tests)
PASS apps/api/__tests__/businessApi.test.ts (13 tests)
PASS apps/api/__tests__/auth.test.ts (12 tests)

Test Suites: 4 passed, 4 total
Tests:       43 passed, 43 total
Snapshots:   0 total
Time:        10.821 s
```
Centralized TypeScript check (`npm run typecheck`) and the production build (`build:api`) compiled cleanly with **0 errors**.
