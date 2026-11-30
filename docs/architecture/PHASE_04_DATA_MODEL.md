# Phase 04: Shared Database Models & Financial Rules

## 1. Executive Summary

Phase 04 establishes the core financial data models, ledger architecture, and integer-based balance engine for Hisaab:
- **Server as the Single Source of Truth**: All running balances are derived dynamically from finalized ledger records. Clients never supply, modify, or cache authoritative balances.
- **Integer Minor-Unit Arithmetic (Paise)**: Financial quantities are strictly stored as integer paise to eliminate floating-point rounding errors.
- **Append-Only Immutability**: Financial records (`CreditEntry`, `Payment`) are never physically deleted or edited. Corrections occur via explicit status transitions (`REVERSED`) with compulsory actor attribution, reasons, and timestamps.
- **Strict Idempotency**: All credit entries and payment submissions support `idempotencyKey` unique indexing per shop to guarantee network retries never produce duplicate charges or payments.
- **Multi-Tenant Shop Isolation**: A single customer (`User`) maintains completely segregated ledger accounts across different shops (`ShopCustomer`).

---

## 2. Entity Models & Database Schemas

### A. User (`apps/api/src/models/User.ts`)
- `mobile`: String, unique E.164 normalized phone number (`+91XXXXXXXXXX`).
- `name`: Optional display name.
- `roles`: `['CUSTOMER']` default; can hold `['SHOP_OWNER', 'ADMIN']`.
- `status`: `ACTIVE`, `SUSPENDED`, `INACTIVE`.
- `tokenVersion`: Number, incremented on global logout for immediate token invalidation.

### B. Shop (`apps/api/src/models/Shop.ts`)
- `ownerId`: ObjectId ref `User` (Index `{ ownerId: 1, status: 1 }`).
- `name`: String, required shop name.
- `category`: String (Default: `Kirana & Grocery`).
- `phone`: String, shop contact phone.
- `address`: Embedded sub-document (`line1`, `line2`, `city`, `state`, `pincode`).
- `status`: `ACTIVE`, `SUSPENDED`, `ARCHIVED`.

### C. ShopCustomer (`apps/api/src/models/ShopCustomer.ts`)
- Decouples global user identities from shop-specific customer ledgers.
- `shopId`: ObjectId ref `Shop`.
- `customerId`: Optional ObjectId ref `User` (populated once customer registers).
- `customerPhone`: E.164 phone.
- `customerName`: Local name given by shop owner.
- `invitationStatus`: `NONE`, `INVITED`, `REGISTERED`.
- `invitationTokenHash`: Protected hash for unregistered customer verification.
- `status`: `ACTIVE`, `ARCHIVED`, `BLOCKED`.
- **Indexes**:
  - `{ shopId: 1, customerPhone: 1 }` (Unique compound index preventing duplicate entries per shop).
  - `{ customerId: 1, status: 1 }` (Fast multi-shop aggregation for customers).

### D. CreditEntry (`apps/api/src/models/CreditEntry.ts`)
- Represents a debt-increasing purchase.
- `shopId`: ObjectId ref `Shop`.
- `shopCustomerId`: ObjectId ref `ShopCustomer`.
- `amountMinor`: Positive integer in paise ($\ge 1$).
- `currency`: ISO 4217, default `'INR'`.
- `effectiveDate`: Business transaction date (distinct from `createdAt`).
- `idempotencyKey`: String, unique per shop.
- `status`: `FINALIZED`, `REVERSED`, `CANCELLED`.
- `reversalReason`, `reversedAt`, `reversedBy`: Audit metadata.
- `createdBy`: ObjectId ref `User`.

### E. Payment (`apps/api/src/models/Payment.ts`)
- Represents a debt-reducing payment.
- `shopId`: ObjectId ref `Shop`.
- `shopCustomerId`: ObjectId ref `ShopCustomer`.
- `amountMinor`: Positive integer in paise ($\ge 1$).
- `paymentMethod`: `CASH`, `UPI`, `BANK_TRANSFER`, `CHEQUE`.
- `paymentDate`: Business transaction date.
- `idempotencyKey`: String, unique per shop.
- `status`: `FINALIZED`, `REVERSED`, `CANCELLED`.
- `reversalReason`, `reversedAt`, `reversedBy`: Audit metadata.
- `receivedBy`: ObjectId ref `User`.

### F. AuditLog (`apps/api/src/models/AuditLog.ts`)
- Append-only immutable log for all financial and relationship state changes.
- `actorId`: User initiating the action.
- `action`: `CREDIT_CREATED`, `CREDIT_REVERSED`, `PAYMENT_RECORDED`, `PAYMENT_REVERSED`, `CUSTOMER_LINKED`, etc.
- `entityType`: Target entity name.
- `entityId`: Target document ObjectId.
- `shopId`: Associated shop ObjectId.
- `correlationId`: Trace request ID.

---

## 3. Financial Ledger Business Rules

$$\text{Outstanding Balance (Paise)} = \sum_{\text{FINALIZED}} (\text{CreditEntry.amountMinor}) - \sum_{\text{FINALIZED}} (\text{Payment.amountMinor})$$

1. **Credit Increases Balance**: A finalized credit entry adds to the customer's outstanding balance.
2. **Payment Decreases Balance**: A finalized payment reduces the customer's outstanding balance.
3. **No Overpayments**: A payment cannot exceed the current outstanding balance. Submissions attempting to pay more than the outstanding debt are rejected with a validation error.
4. **Reversal Balance Protection**: Reversing a credit entry is rejected if the reversal would cause the customer's balance to drop below zero.
5. **No Physical Deletions**: Deleting financial records is prohibited. Corrections are performed via reversals that preserve the original record, log the reason, timestamp, and actor ID.

---

## 4. Test Suite Execution Results

All automated tests across the monorepo passed cleanly (30 total tests across 3 suites):
- `__tests__/infrastructure.test.ts`: 6 passed.
- `__tests__/auth.test.ts`: 12 passed.
- `__tests__/financialLedger.test.ts`: 12 passed.
  - User and Shop model validation.
  - Shop-customer relationship uniqueness per phone and shop.
  - Multi-shop customer association with strict balance isolation.
  - Minor-unit paise calculations for credit entries and running balances.
  - Partial payments and multiple payment deductions.
  - Overpayment prevention.
  - Idempotency key duplicate protection on retries.
  - Reversal status transitions without physical data loss.
  - Append-only audit record creation.
  - Currency and non-integer validation rejections.
  - Shop-wide receivables and active customer count aggregations.

```
PASS __tests__/infrastructure.test.ts (6 tests)
PASS __tests__/auth.test.ts (12 tests)
PASS __tests__/financialLedger.test.ts (12 tests)

Test Suites: 3 passed, 3 total
Tests:       30 passed, 30 total
Snapshots:   0 total
Time:        19.457 s
```
Centralized TypeScript check (`npm run typecheck`) passed with 0 errors.
