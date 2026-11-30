# Hisaab — Existing Registered Customer Lookup & Linking Fix Report

## Root Cause
1. **Frontend (`FRONTEND/src/components/QuickActionModal.tsx`)**: When searching for a customer in Add Credit / Add Debit, `QuickActionModal` only queried `fetchShopCustomers(shopId, ...)` (`GET /api/v1/shops/:shopId/customers`). When no shop-specific `ShopCustomer` record existed for a valid 10-digit mobile number (e.g. `7708006989`), it immediately offered `+ New Customer` and set `pendingNewCustomer` (provisional customer flow).
2. **Backend (`BACKEND/src/routes/customers.ts`)**: `GET /api/v1/shops/:shopId/customers` only queries `ShopCustomer.find({ shopId, ... })`. There was no endpoint to look up global registered `User` accounts by normalized mobile number before creating a provisional customer.

## Backend Changes
- **`BACKEND/src/routes/customers.ts`**:
  - Added `GET /api/v1/shops/:shopId/customers/lookup?phone=...` (placed before `/:shopCustomerId`):
    - Enforces `authenticate`, `requireShopOwner()`, and `findOwnedShop(shopId, ownerId)`.
    - Normalizes phone numbers via `normalizePhoneNumber(rawPhone) || normalizeIndianMobile(rawPhone)` (handling `7708006989`, `+917708006989`, and `+91 77080 06989` to `+917708006989`).
    - Returns `ALREADY_LINKED` if an active `ShopCustomer` already exists for `(shopId, normalizedPhone)`.
    - Returns `REGISTERED_UNLINKED` with minimal customer info (`userId`, `name`, `displayPhone`) if a registered `User` with `CUSTOMER` role exists globally.
    - Returns `INCOMPATIBLE_ROLE` if a registered `User` exists without the `CUSTOMER` role.
    - Returns `NOT_FOUND` if no registered `User` exists.
  - Updated `POST /api/v1/shops/:shopId/customers` to reject linking accounts without the `CUSTOMER` role (`409 INCOMPATIBLE_ROLE`).

## Frontend Changes
- **`FRONTEND/src/api/client.ts`**:
  - Added `CustomerLookupResult` interface and `lookupShopCustomerByPhone(shopId, phone)`.
- **`FRONTEND/src/components/QuickActionModal.tsx`**:
  - Added `lookupShopCustomerByPhone` query when shop-specific search returns 0 matches for a valid mobile number.
  - Added `linkCustomerMutation` calling `addShopCustomer(shopId, { phone, name })` to link an existing registered Hisaab user without showing `+ New Customer` or requiring name entry.
  - Handled `ALREADY_LINKED`, `REGISTERED_UNLINKED`, `INCOMPATIBLE_ROLE`, and `NOT_FOUND` states distinctly.

## Database Relationship Behavior
- Linking an existing registered `User` via `POST /api/v1/shops/:shopId/customers` creates a `ShopCustomer` document with `customerId = registeredUser._id`, `linkingStatus = 'LINKED'`, `invitationStatus = 'REGISTERED'`, and `linkedAt = new Date()`.
- Existing `User` profile, PIN, auth, and ledger records are untouched; duplicate `(shopId, customerPhone)` links are prevented (`409 CUSTOMER_EXISTS`).
- Once linked, `GET /api/v1/customer/shops` returns the shop under the customer's **My Shops**.

## Tests & Build Results
- **Backend Jest (`BACKEND/tests/customerLookupAndLinking.test.ts`)**: **7 passed, 7 total** (covering `REGISTERED_UNLINKED`, `ALREADY_LINKED`, `NOT_FOUND`, `+91`/spaced normalization, duplicate prevention, `INCOMPATIBLE_ROLE`, `403` unauthorized lookup, ledger preservation, and `My Shops` visibility).
- **Backend TypeScript & Build (`npm run typecheck && npm run build`)**: **Passed** (0 errors).
- **Frontend TypeScript (`FRONTEND`: `npm run typecheck`)**: **Passed** (0 errors).

## Physical Device Verification Status
- **Not executed** in this environment (requires deploying the updated backend/frontend build and testing on the physical Android device with shop owner & customer `7708006989`).

## Production Deployment Recommendation
1. Deploy the updated `BACKEND` (`dist/` built cleanly) and `FRONTEND` bundle.
2. Run the Phase 6 physical device verification checklist on the dedicated test accounts (`7708006989`) without submitting a real credit/debit transaction.
