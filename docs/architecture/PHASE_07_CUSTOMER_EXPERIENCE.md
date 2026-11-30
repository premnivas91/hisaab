# Phase 07 — Customer Invitations and Customer-Facing Experience

## Executive Summary

Phase 07 introduces a customer-facing portal and cryptographic customer invitation system into Hisaab. Verified customers can now link their accounts to multiple shops and monitor their outstanding balances, credit records, and payment receipts across those stores. Shopkeepers can invite customers via high-entropy hashed invitation tokens, preventing cross-shop data leaks, timing attacks, or unverified linking.

All balance calculations and authorization decisions remain strictly server-side.

---

## 1. Invitation Lifecycle & Security Controls

```
Merchant creates invitation
          │
          ▼
Generate 256-bit random token (hex)
Compute SHA-256 hash
Store tokenHash in DB (status: PENDING)
          │
          ├─────────────────────────────┐
          ▼                             ▼
Public Inspection                Acceptance Flow
GET /api/v1/invitations/:token   POST /api/v1/invitations/:token/accept
- Returns masked phone (+91 98****3210)  - Caller must be authenticated
- Returns store name                     - Verified caller phone MUST match
- No financial data exposed                recipientMobile
                                         - Atomic transition PENDING -> ACCEPTED
                                         - Links ShopCustomer to customerId
                                         - Appends AuditLog
```

### Security Guarantees:
1. **Zero Financial Leakage in URLs**: The invitation token contains no customer balances or transaction records. Public inspection only exposes store name, masked phone number, and expiration date.
2. **Hashed Token Persistence**: Only `tokenHash` (SHA-256) is stored in MongoDB. Even with full database access, plain tokens cannot be reverse-engineered.
3. **Identity & Phone Verification**: Acceptance strictly rejects any caller whose verified authenticated phone (`req.user.mobile`) does not match the invitation's `recipientMobile`.
4. **Replay & Concurrency Protection**: Atomic `findOneAndUpdate` on `{ _id, status: 'PENDING' }` prevents race conditions or double-acceptance.
5. **Revocation & Expiry**: Store owners can explicitly revoke active invitations. Expired tokens are marked `EXPIRED` upon lookup and reject acceptance.

---

## 2. API Endpoints Implemented

### Shopkeeper Invitation Endpoints
- `POST /api/v1/shops/:shopId/invitations`: Create an invitation for a customer (requires shop ownership).
- `GET /api/v1/shops/:shopId/invitations`: List active/historical invitations for the shop.
- `POST /api/v1/shops/:shopId/invitations/:invitationId/revoke`: Revoke a pending invitation.

### Customer Public & Acceptance Endpoints
- `GET /api/v1/invitations/:token`: Public inspection endpoint (returns masked phone, shop name, status).
- `POST /api/v1/invitations/:token/accept`: Authenticated customer accepts and links account.

### Customer Multi-Shop Portal Endpoints
- `GET /api/v1/customer/shops`: Lists all shops where the authenticated customer has an active account, with running outstanding balance per shop and overall sum.
- `GET /api/v1/customer/shops/:shopCustomerId/statement`: Returns itemized ledger history (credits, payments, balance) for the specified shop relationship, verifying ownership.

---

## 3. Frontend Customer Experience

1. **Global Mode Switcher**:
   - `AppEntry` (`apps/client/app/index.tsx`) provides a top toggle between **Shop Owner (Dukaandar)** and **Customer Account (Grahak)** modes.
2. **Customer Portal View (`CustomerPortalHomeView.tsx`)**:
   - Displays aggregated **Total Pending Amount (You Owe)** across all connected merchant stores.
   - Lists each connected store with its phone number, categorized store card, and current due balance.
   - Deep-dives into itemized statements showing credits (red minus) and payments (green plus) with status labels.
   - Includes pull-to-refresh and direct action to link a new store.
3. **Invitation Acceptance View (`InvitationAcceptanceView.tsx`)**:
   - Allows customer to input or open a shared token/link.
   - Displays preview with verified store badge, masked phone verification, and single-click acceptance.
4. **Merchant Invitation Generator**:
   - Integrated into `CustomerDetailAndTransactionView.tsx` where merchants can generate and share active invite codes directly with their customers.

---

## 4. Test & Verification Results

1. **Automated Integration Tests (`npm --workspace=apps/api test`)**:
   - **53 / 53 tests passing across 5 test suites**:
     - `phase07CustomerInvitation.test.ts` (10 tests)
     - `financialLedger.test.ts` (10 tests)
     - `businessApi.test.ts` (13 tests)
     - `auth.test.ts` (11 tests)
     - `infrastructure.test.ts` (9 tests)
2. **TypeScript Monorepo Compilation (`npm run typecheck`)**:
   - All 4 packages/apps compile with zero errors (`@hisaab/contracts`, `@hisaab/config`, `@hisaab/api`, `@hisaab/client`).
3. **Client Web Bundle (`npm --workspace=apps/client run build:web`)**:
   - Successfully built production bundle with Expo Metro static export.
