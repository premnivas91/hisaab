# Customer Identity & Transaction Preservation Architecture

## 1. Executive Summary

In Hisaab, shop owners routinely extend credit and accept payments for customers before those customers have registered an authenticated user account. When a customer subsequently signs up using that same mobile number, the system must link their account to all existing shop customer identities automatically and idempotently.

**The Golden Financial Invariant**: Never lose, duplicate, reset, or incorrectly transfer financial transactions during signup or account linking. Historical credit entries and payments remain immutable ledger events; only the identity relationship state is linked.

---

## 2. Identity & Relationship Model

Hisaab employs a two-tier decoupled identity model that separates verified global user authentication accounts from tenant shop-customer relationship ledgers:

```
+-------------------------------------------------------------+
|                     User (Global Auth)                      |
| _id: ObjectId("u_101")                                      |
| mobile: "+919840055555" (E.164, unique indexed)             |
| roles: ['CUSTOMER']                                         |
| status: 'ACTIVE'                                            |
+-------------------------------------------------------------+
                               ^
                               | (customerId reference when linked)
        +----------------------+----------------------+
        |                                             |
+-------+-------------------------+   +---------------+-------------------------+
|    ShopCustomer (Shop A)        |   |    ShopCustomer (Shop B)                |
| _id: ObjectId("sc_001")         |   | _id: ObjectId("sc_002")                 |
| shopId: ObjectId("shop_A")      |   | shopId: ObjectId("shop_B")              |
| customerPhone: "+919840055555"  |   | customerPhone: "+919840055555"          |
| customerName: "Vimal (Groceries)|   | customerName: "Vimal (Veggies)"         |
| linkingStatus: 'LINKED'         |   | linkingStatus: 'LINKED'                 |
| invitationStatus: 'REGISTERED'  |   | invitationStatus: 'REGISTERED'          |
| customerId: ObjectId("u_101")   |   | customerId: ObjectId("u_101")           |
+---------------------------------+   +-----------------------------------------+
        |                                             |
        +---------------+                             +---------------+
        |               |                             |               |
+-------v-------+ +-----v---------+           +-------v-------+ +-----v---------+
|  CreditEntry  | |    Payment    |           |  CreditEntry  | |    Payment    |
| shopCustomer: | | shopCustomer: |           | shopCustomer: | | shopCustomer: |
|   "sc_001"    | |   "sc_001"    |           |   "sc_002"    | |   "sc_002"    |
| amount: 35000 | | amount: 10000 |           | amount: 12000 | | amount: 0     |
+---------------+ +---------------+           +---------------+ +---------------+
```

### Key Entities
1. **`User` (`apps/api/src/models/User.ts`)**:
   - Represents a verified individual who proved possession of a mobile number via OTP verification.
   - Unique sparse index on `{ mobile: 1 }`.
2. **`ShopCustomer` (`apps/api/src/models/ShopCustomer.ts`)**:
   - Represents a tenant-specific relationship between a `Shop` (`shopId`) and a customer phone number (`customerPhone`).
   - Fields:
     - `linkingStatus`: `'PROVISIONAL' | 'LINKED'` (Default: `'PROVISIONAL'`).
     - `customerId`: Optional ObjectId ref `User` (populated upon verification/linking).
     - `displayPhone`: Formatted representation (e.g. `+91 98400 55555`).
     - `linkedAt`: Timestamp when account linking occurred.
     - `invitationStatus`: `'NONE' | 'INVITED' | 'REGISTERED'`.
   - Compound unique constraint `{ shopId: 1, customerPhone: 1 }` guarantees that a single phone number can only have exactly one relationship per store.
   - Multi-tenant isolation: Shop A and Shop B maintain distinct `ShopCustomer` records, preventing cross-store data leakage.
3. **`CreditEntry` & `Payment` (`apps/api/src/models/CreditEntry.ts`, `Payment.ts`)**:
   - Financial ledger records link strictly to `shopCustomerId: ObjectId` and `shopId: ObjectId`.
   - They **never** link to `userId` or loose phone number strings.
   - Financial integrity is preserved unconditionally because ledger records reference stable `ShopCustomer` ObjectIds that never change during signup or linking.

---

## 3. Provisional Customer Lifecycle

```
[Shop Owner Adds Customer]
           |
           v
   Normalize Mobile (E.164)
           |
           +---> Verified User Exists?
           |            |
         No|            | Yes
           v            v
[Create Provisional]  [Create Directly Linked]
  linkingStatus:        linkingStatus:
    'PROVISIONAL'         'LINKED'
  customerId: null      customerId: user._id
           |                    |
           +----------+---------+
                      |
                      v
       [Record Credits & Payments]
       (Anchored to stable ShopCustomer _id)
                      |
         Customer Signs Up & Verifies OTP
                      |
                      v
      [Atomic Account Linking Service]
      - Find all ShopCustomers matching verified mobile
      - Verify no conflicting customerId
      - Set customerId = user._id
      - Set linkingStatus = 'LINKED'
      - Set invitationStatus = 'REGISTERED'
      - Log AuditLog (CUSTOMER_LINKED)
                      |
                      v
    [Customer Dashboard & Statement Active]
    - Immediate multi-shop balance discovery
    - Zero transaction churn or duplication
```

1. **Creation**: When a shop owner adds an unregistered customer, a `ShopCustomer` is created with `linkingStatus: 'PROVISIONAL'` and `customerId: undefined`.
2. **Pre-Signup Transactions**: The shop owner can record credits and collect payments immediately. Running balances are calculated dynamically from finalized ledger rows.
3. **Automatic Linking**: When the customer verifies their number via OTP, the system queries all provisional `ShopCustomer` records matching that normalized mobile and binds them to the new `User._id`.
4. **Post-Linking**: The customer immediately sees all stores and balances upon login. The shop owner continues to see the exact same customer ID, balance, and transaction history.

---

## 4. Multi-Shop Relationship Handling

A person often buys on credit from multiple neighborhood stores (e.g. Kirana store, milk vendor, vegetable stall).

1. **Independent Tenancy**: Each store maintains its own independent `ShopCustomer` record.
2. **Complete Isolation**: Store owners only see ledger transactions belonging to their own store. Store A cannot view transactions, balances, or customer notes recorded by Store B.
3. **Unified Customer Experience**: In the Customer Portal (`GET /api/v1/customer/shops`), an authenticated customer sees all stores they are linked to, each store's individual outstanding balance, and the aggregate total outstanding balance.
4. **Statement Drilldown**: In `GET /api/v1/customer/shops/:shopCustomerId/statement`, the customer retrieves itemized credits and payments for a specific store, protected by server-side authorization ensuring the relationship's `customerId` or verified phone matches the caller.

---

## 5. Financial Balance & Transaction Preservation

$$\text{Customer Outstanding Balance} = \sum_{\text{FINALIZED}} (\text{CreditEntry.amountMinor}) - \sum_{\text{FINALIZED}} (\text{Payment.amountMinor})$$

1. **Zero Transaction Modification**: Historical credit entries and payments are never updated, deleted, or recreated during account linking.
2. **Integer Arithmetic**: All monetary quantities are strictly stored as integer minor units (paise for INR). Balances are calculated dynamically by `FinancialLedgerService.calculateCustomerBalance` and are never cached as mutable fields in the database.
3. **Idempotency**: Repeated OTP signups or linking requests perform conditional updates. If a record is already linked to that user, the operation is a no-op that does not generate duplicate transactions or relationships.
4. **ACID Transactions**: Customer linking executes inside MongoDB multi-document ACID transactions with automatic fallback for standalone developer MongoDB instances.
5. **Audit Logging**: An immutable `AuditLog` entry with `action: 'CUSTOMER_LINKED'` records the actor, target `ShopCustomer`, shop ID, and timestamp. OTPs and sensitive tokens are never logged.

---

## 6. Security and Authorization Rules

1. **Proof of Ownership via OTP Verification**: A provisional record is linked **only** after cryptographic OTP verification of the mobile number. Display names, unverified inputs, or user-supplied IDs are never used for linking.
2. **No Client-Supplied Target IDs**: Clients cannot submit arbitrary user IDs or customer IDs to claim an account. All claims are derived strictly from the server-side authenticated session (`req.user.userId` and `req.user.mobile`).
3. **Anti-Enumeration Protection**: OTP requests do not expose whether a mobile number is already registered.
4. **Conflict & Ambiguity Detection**: If a provisional record's phone matches the verified number, but its `customerId` is already assigned to a *different* user ID, the system flags the record as ambiguous, logs an identity security alert, and refuses to auto-merge or overwrite.
5. **Tenant Scoping**: All shop owner mutations and queries verify shop ownership via `verifyShopOwnership(shopId, ownerId)`. Non-owners receive 403 `FORBIDDEN`.

---

## 7. Phone Normalization Rules

Mobile numbers are normalized using `normalizePhoneNumber(raw, defaultCountryCode)`:
- Strips punctuation, spaces, and hyphens.
- Converts international trunk prefix `00` to `+`.
- Validates international ITU-T E.164 standards (`^\+[1-9]\d{6,14}$`).
- Standardizes Indian numbers (`+91`) across 10-digit national, 11-digit with trunk `0`, and 12-digit with prefix `91`.
- Clean display formatting via `formatDisplayPhone` (e.g. `+91 98400 55555`).

---

## 8. Safe Existing-Data Reconciliation Plan

The reconciliation script `apps/api/src/scripts/reconcileCustomerIdentities.ts` provides a safe, repeatable migration path:
- **Default Dry-Run Mode (`--dry-run`)**: Scans all `ShopCustomer` records, checks user consistency, and prints an audit report without altering database rows.
- **Ambiguity Reporting**: Explicitly lists records with phone/user mismatches or orphaned references for manual review.
- **Zero Financial Impact**: Does not touch `CreditEntry` or `Payment` collections.
- **Repeatable Execution**: Safe to execute repeatedly without duplicating data.

---

## 9. Automated Test Verification Results

All 7 test suites (83 total tests) passed with 0 failures:

| Test Suite | Tests | Result | Focus Area |
| :--- | :--- | :--- | :--- |
| `customerAccountLinking.test.ts` | 19 | **PASS** | 18 specification scenarios + identity reconciliation |
| `businessApi.test.ts` | 13 | **PASS** | Shop creation, customer linking, credit/payment idempotency, portal |
| `financialLedger.test.ts` | 12 | **PASS** | Double-entry logic, minor paise arithmetic, reversal guards |
| `auth.test.ts` | 12 | **PASS** | OTP request/verify, JWT rotation, session revocation |
| `phase07CustomerInvitation.test.ts` | 11 | **PASS** | Cryptographic token invites, phone matching, portal statements |
| `phase09AdminDeviceAd.test.ts` | 10 | **PASS** | Admin controls, device heartbeats, ad configuration |
| `infrastructure.test.ts` | 6 | **PASS** | Health checks, readiness probes, route 404s |
| **Total** | **83** | **PASS** | **100% Passing** |

### Verified Test Scenarios:
1. Shop owner adds unregistered customer (`linkingStatus: 'PROVISIONAL'`).
2. Provisional customer created with stable database ObjectId.
3. Credit recorded before customer signup against provisional ID.
4. Payment recorded before customer signup; running balance decreases.
5. Customer signs up with identical phone number and completes OTP verification.
6. Account links automatically across all shop customer relationships.
7. All historical transactions remain unchanged (exact same IDs, amounts, dates, and status).
8. Customer sees outstanding balances immediately after signup in customer portal.
9. Shop owner still sees identical customer history and dashboard totals.
10. Multi-shop customer relationships remain segregated and private to each shop.
11. Account linking does not duplicate customer relationships per shop.
12. Repeating signup or calling linking repeatedly is idempotent with zero transaction duplication.
13. Concurrent customer creation requests are safely handled (one succeeds, one returns 409).
14. Unverified identity or mismatched phone cannot claim provisional records.
15. Two different customers cannot read each other's statements.
16. Ambiguous duplicate identity claimed by another user is flagged and not auto-merged.
17. Adding an already registered customer directly associates in `LINKED` state.
18. Existing credit, payment, and reversal APIs remain completely compatible.
19. Identity reconciliation utility accurately identifies states in dry-run mode without modifying data.

---

## 10. Remaining Risks & Operational Recommendations

1. **Production Migration Execution**: Prior to running `reconcileCustomerIdentities --apply` in staging or production, run `reconcileCustomerIdentities --dry-run` to inspect and resolve any ambiguous historical entries.
2. **MongoDB Replica Set**: In production, ensure MongoDB runs as a replica set so multi-document ACID transactions execute natively. The service automatically falls back to conditional atomic updates when standalone MongoDB is detected.
3. **SMS Gateway Rate Limits**: Ensure SMS gateway credentials and outbound rate limits are scaled to handle peak verification volumes.
