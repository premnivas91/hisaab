# HISAAB – Duplicate Account Type Screen Resolution & Conditional Mandatory Profile Implementation Report

**Date:** November 13, 2026  
**Project:** Hisaab (Retail & Customer Ledger Ecosystem)  
**Deliverable Status:** COMPLETED & VERIFIED  

---

## 1. Executive Summary

During Hisaab user registration, users experienced a critical UX defect: the **Account Type** selection screen appeared twice consecutively in two disparate visual styles:
1. First inside `AuthView.tsx` (Screen 6, minimalist layout).
2. Immediately afterward inside `HomeScreen.tsx`, which rendered `AccountTypeSelectionView.tsx` (rich card layout with radio buttons, feature checklists, and the red Hindi brand badge "हि").

Investigation into the codebase revealed that `POST /api/v1/auth/register/complete` explicitly persisted `isOnboarded: false` on newly registered `User` records without collecting mandatory profile fields or provisioning the initial primary `Shop` for merchants. Consequently, upon receiving the registration session and user payload, `HomeScreen.tsx` evaluated `!user.isOnboarded` as `true` and intercepted the user with `AccountTypeSelectionView.tsx`.

### Core Resolutions Implemented:
1. **Consolidated into Exactly ONE Screen:** Replaced the legacy minimalist account selection screen inside `AuthView.tsx` with the polished, branded design reference (red "हि" badge, radio indicators, role tags, feature checklists, light/dark mode adaptation, responsive multi-column/stack layout, and keyboard-avoiding scroll container).
2. **Conditional Mandatory Profile Fields:**
   - **Customer:** Full Name (required, min 2, max 100 chars, trimmed whitespace, rejecting empty/whitespace-only), read-only verified mobile with "Verified" badge. Shop fields are completely hidden. Assigned roles: `['CUSTOMER']`, `accountType: 'CUSTOMER'`.
   - **Shop Owner:** Shop Name (required, min 2, max 150 chars), Shop Category (required selector offering the 12 standard business categories, with an explicit description input if "Other" is selected), Shop Address (Address Line 1, optional Line 2, Area/Locality, City, State, and 6-digit Indian PIN code `^\d{6}$`), optional Owner Name, and read-only verified mobile. Assigned roles: `['CUSTOMER', 'SHOP_OWNER']`, `accountType: 'SHOP_OWNER'`.
   - **Form State & Interactivity:** Form updates instantly upon switching account types, preserves common name input, and strictly disables the "Complete Registration" button until all mandatory fields for the selected role are valid.
3. **Backend Atomicity & Shop Creation:** Updated `POST /api/v1/auth/register/complete` to validate all mandatory fields, set `isOnboarded: true`, and automatically provision the merchant's initial primary `Shop` linked to `user.primaryShopId` (supporting both MongoDB replica set transactions and standalone durable recovery).
4. **Direct Navigation:** Upon completion, `HomeScreen.tsx` inspects `user.isOnboarded === true` and routes immediately to the appropriate dashboard (`MERCHANT` or `CUSTOMER`), never showing an onboarding or account type screen again.

---

## 2. Root Cause Analysis

Tracing the execution path from frontend through backend revealed two root causes creating the duplicate screen loop:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                 PREVIOUS DEFECTIVE FLOW                                │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ 1. User verifies Firebase OTP and enters PIN in AuthView.tsx                           │
│ 2. AuthView displays Screen 1: 'SELECT_ACCOUNT_TYPE' (minimalist choice cards)          │
│ 3. User taps Continue -> AuthView calls POST /api/v1/auth/register/complete            │
│ 4. Backend creates User with:                                                          │
│      - isOnboarded: false  <--- ROOT CAUSE 1                                           │
│      - primaryShopId: undefined (No Shop created for SHOP_OWNER) <--- ROOT CAUSE 2     │
│ 5. AuthView receives user, calls setUser(res.data.user)                                │
│ 6. HomeScreen.tsx detects user.isOnboarded === false:                                  │
│      if (!user.isOnboarded) return <AccountTypeSelectionView />                        │
│ 7. User is forced to select Account Type a SECOND TIME!                                │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

### Specific Deficiencies Identified:
1. **`BACKEND/src/routes/auth.ts` lines 557 & 757**:
   `User.create` explicitly set `isOnboarded: false` on the new user document, treating full registration completion as incomplete onboarding.
2. **Missing Profile Data Contract**:
   `RegisterCompletePayload` in `@hisaab/contracts` only contained `{ pin, confirmPin, accountType }`. It lacked fields for customer full name, shop name, shop category, and shop address.
3. **No Automatic Shop Provisioning**:
   If a user chose `SHOP_OWNER`, no `Shop` document was created during registration, requiring a subsequent call to `/api/v1/auth/select-account-type`.
4. **Dual UI Components**:
   Both `AuthView.tsx` (`SELECT_ACCOUNT_TYPE`) and `HomeScreen.tsx` (`AccountTypeSelectionView.tsx`) implemented account selection logic independently.

---

## 3. Canonical Registration Flow & Architecture

The registration sequence is now strictly unified:

```
[1. Enter Mobile]
       │
       ▼
[2. Receive Firebase SMS OTP]
       │
       ▼
[3. Verify OTP & Retrieve Firebase ID Token]
       │
       ▼
[4. Backend Verifies Identity & Issues Registration Challenge]
       │
       ▼
[5. Create 6-Digit PIN]
       │
       ▼
[6. Confirm 6-Digit PIN]
       │
       ▼
[7. Unified Account Type & Conditional Profile Screen] (Exactly ONCE)
       ├── Customer Selected:
       │     ├── Read-only Verified Phone Number
       │     └── Full Name (Required, 2-100 chars)
       └── Shop Owner Selected:
             ├── Read-only Verified Phone Number
             ├── Shop Name (Required, 2-150 chars)
             ├── Shop Category Dropdown (12 standard options + Other description)
             ├── Shop Address (Line 1, Line 2 opt, Area, City, State, 6-digit PIN)
             └── Owner Display Name (Optional)
       │
       ▼
[8. Submit POST /api/v1/auth/register/complete]
       ├── Validates mandatory profile fields
       ├── Creates User with isOnboarded: true
       ├── If Shop Owner: Provisions initial primary Shop & links primaryShopId
       ├── Marks challenge consumed & creates session
       └── Returns UserProfile & AuthTokens
       │
       ▼
[9. HomeScreen.tsx Detects isOnboarded === true]
       ├── If accountType === 'SHOP_OWNER' -> Directly opens Merchant Dashboard
       └── If accountType === 'CUSTOMER'   -> Directly opens Customer Dashboard
```

---

## 4. UI Implementation Details

### File: `packages/ui/src/components/AuthView.tsx`

1. **Brand Identity Header:**
   - Displayed the red Hindi brand badge `"हि"` (`#C8102E`, rounded square).
   - Heading: *"Choose Your Account Type"*.
   - Subtitle: *"Select how you plan to use Hisaab. Roles and permissions adapt automatically."*

2. **Account Selection Cards:**
   - **Customer Card:**
     - Left icon: Circular container with wallet icon (`#C8102E` on light background).
     - Title: "Customer" with a "Personal" role pill tag.
     - Radio button indicator showing selection state.
     - Description: *"Track your personal credit balance and view digital statements across stores."*
     - Feature checklist (4 bullets with green check-circle icons):
       - Track Udhaar & payments across all registered shops.
       - Instant digital transaction statements & receipts.
       - One-tap discrepancy reporting & disputes.
       - CUSTOMER role only (Safe & lightweight).
   - **Shop Owner Card:**
     - Left icon: Circular container with store icon.
     - Title: "Shop Owner" with a "Business" role pill tag.
     - Radio button indicator showing selection state.
     - Description: *"Record customer credit, accept payments, and manage store books."*
     - Feature checklist (4 bullets with green check-circle icons):
       - Full Dual Access: Holds both `SHOP_OWNER` & `CUSTOMER` roles.
       - Record customer credit (Udhaar) & received payments.
       - Multi-store management, ledger statements & reminders.
       - Switch between Shop Owner and Customer mode anytime.

3. **Customer Form Section:**
   - **Verified Mobile Number:** Read-only input styled with muted background and a green "Verified" badge with a shield icon. Populated automatically from `registeredPhone`.
   - **Full Name:** Text input with real-time validation (min 2, max 100 characters). Trims leading/trailing whitespace. Displays inline error helper text if length is invalid.

4. **Shop Owner Form Section:**
   - **Shop Name:** Text input (min 2, max 150 characters) with real-time validation.
   - **Shop Category:** Dropdown selector populated with `STANDARD_SHOP_CATEGORIES`:
     1. Grocery / Kirana Store
     2. Supermarket
     3. Medical Shop / Pharmacy
     4. Textile / Clothing
     5. Mobile & Electronics
     6. Hardware & Electrical
     7. Hotel / Restaurant
     8. Bakery / Sweets
     9. Stationery / Book Shop
     10. Wholesale / Distribution
     11. General Store
     12. Other
   - **Category Description:** If "Other" is selected, an extra input appears for the user to specify their category description (required, min 2, max 100 characters).
   - **Shop Address:**
     - Address Line 1 (required, min 2 chars).
     - Address Line 2 (optional).
     - Area / Locality (required, min 2 chars).
     - City (required, min 2 chars).
     - State (required, min 2 chars).
     - PIN Code (required, 6 numeric digits `^\d{6}$`).
   - **Owner Display Name:** Optional text input.
   - **Verified Mobile Number:** Read-only input with "Verified" badge.

5. **Interactivity & State Preservation:**
   - Form validity is computed reactively via `useMemo(isFormValid)`.
   - The "Complete Registration" button remains disabled with `opacity: 0.5` until all required fields are valid.
   - Switching from Customer to Shop Owner auto-populates `ownerName` from `fullName`, preserving user progress.
   - Switching back to Customer suppresses shop fields and ensures no shop is created.
   - Nested inside a `KeyboardAvoidingView` and `ScrollView` with `keyboardShouldPersistTaps="handled"` to prevent mobile virtual keyboards from obscuring inputs.

---

## 5. Backend Implementation & Schema Enhancements

### 1. Shared Contracts (`packages/contracts/src/index.ts`)
Added `STANDARD_SHOP_CATEGORIES`, `RegisterShopAddressPayload`, and updated `RegisterCompletePayload`:
```typescript
export const STANDARD_SHOP_CATEGORIES = [
  'Grocery / Kirana Store',
  'Supermarket',
  'Medical Shop / Pharmacy',
  'Textile / Clothing',
  'Mobile & Electronics',
  'Hardware & Electrical',
  'Hotel / Restaurant',
  'Bakery / Sweets',
  'Stationery / Book Shop',
  'Wholesale / Distribution',
  'General Store',
  'Other',
] as const;

export interface RegisterShopAddressPayload {
  line1: string;
  line2?: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
}

export interface RegisterCompletePayload {
  challengeToken?: string;
  registrationChallenge?: string;
  pin: string;
  confirmPin: string;
  accountType: AccountType;
  fullName?: string;
  name?: string;
  shopName?: string;
  shopCategory?: string;
  categoryDescription?: string;
  shopAddress?: RegisterShopAddressPayload;
}
```

### 2. Shop Model (`BACKEND/src/models/Shop.ts`)
- Added `area` to `IShopAddress` and `ShopAddressSchema`.
- Expanded `name.maxlength` to 150 characters.

### 3. Registration Route (`BACKEND/src/routes/auth.ts`)
- Implemented `validateProfileFields(accountType, body)`:
  - If `CUSTOMER`: validates `fullName` (2-100 chars, non-whitespace).
  - If `SHOP_OWNER`: validates `shopName` (2-150 chars), `shopCategory`, `categoryDescription` (if Other), and `shopAddress` (Line 1, Area, City, State, and 6-digit PIN code).
- In both **Strategy A (Replica Set Transactions)** and **Strategy B (Standalone Durable Recovery)**:
  - Challenge authentication & duplicate account checks are executed first.
  - Profile validation occurs before reservation / user creation; on error, returns 400 without consuming the challenge or creating partial accounts.
  - If `SHOP_OWNER`: Provisions the primary `Shop` document (`isPrimary: true`, `status: 'ACTIVE'`), assigns roles `['CUSTOMER', 'SHOP_OWNER']`, and links `user.primaryShopId = shop._id`.
  - If `CUSTOMER`: Assigns roles `['CUSTOMER']`, sets `name: fullName.trim()`, and does NOT create a shop.
  - Sets `isOnboarded: true` on the created `User` record.
  - Standalone rollback handler deletes the provisioned shop if subsequent user creation fails, avoiding orphaned shop records.

---

## 6. Verification & Automated Test Results

### 1. Test Suite: `phase4RegistrationComplete.test.ts`
Ran all 24 unit and integration tests covering PIN registration, challenge lifecycle, standalone crash recovery, transaction atomicity, and the newly added mandatory profile validation test cases:

```
PASS tests/phase4RegistrationComplete.test.ts (12.375 s)
  Phase 4: Registration Completion Validation Tests
    √ rejects missing or too short challenge token with INVALID_REGISTRATION_CHALLENGE (144 ms)
    √ rejects invalid, short, long, or non-numeric PIN with PIN_INVALID (22 ms)
    √ rejects PIN confirmation mismatch with PIN_CONFIRMATION_MISMATCH (6 ms)
    √ rejects invalid or unsupported account type with INVALID_ACCOUNT_TYPE (11 ms)
    √ rejects non-existent challenge token with INVALID_REGISTRATION_CHALLENGE (8 ms)
    √ rejects challenge with purpose mismatch with CHALLENGE_PURPOSE_MISMATCH (8 ms)
    √ rejects already consumed challenge with CHALLENGE_ALREADY_USED (8 ms)
    √ rejects expired challenge with CHALLENGE_EXPIRED (5 ms)
  Phase 4: Account Creation & Session Issuance (Standalone Strategy)
    √ successfully creates Customer account, hashes PIN with Argon2id, excludes PIN, and issues session (116 ms)
    √ successfully creates Shop Owner account with [CUSTOMER, SHOP_OWNER] roles (71 ms)
    √ rejects duplicate accounts when mobile or Firebase UID exists with 409 ACCOUNT_ALREADY_EXISTS (10 ms)
    √ rejects concurrent registration requests on the same challenge with 409 REGISTRATION_IN_PROGRESS (8 ms)
    √ handles duplicate key error (code 11000) during User.create cleanly with 409 ACCOUNT_ALREADY_EXISTS (59 ms)
  Phase 4: Standalone Crash Recovery & Idempotency Tests
    √ recovers from interruption after User was created: retry completes challenge and returns session without duplicate user (9 ms)
    √ allows safe retry when previous reservation expired without creating user (65 ms)
  Phase 4: Replica Set Transaction Strategy Tests
    √ executes in a single MongoDB transaction when replica set support is active (66 ms)
    √ rolls back transaction on user creation failure without consuming challenge (126 ms)
  Phase 8 & 9: Conditional Mandatory Registration Profile Validation Tests
    √ rejects CUSTOMER registration when fullName is missing with 400 INVALID_FULL_NAME (6 ms)
    √ rejects CUSTOMER registration when fullName is whitespace-only with 400 INVALID_FULL_NAME (7 ms)
    √ rejects SHOP_OWNER registration when shopName is missing or short with 400 INVALID_SHOP_NAME (7 ms)
    √ rejects SHOP_OWNER registration when shopCategory is missing with 400 INVALID_SHOP_CATEGORY (5 ms)
    √ rejects SHOP_OWNER registration with category Other when categoryDescription is missing with 400 INVALID_CATEGORY_DESCRIPTION (9 ms)
    √ rejects SHOP_OWNER registration when shopAddress is missing or invalid PIN with 400 INVALID_SHOP_ADDRESS (5 ms)
    √ creates primary Shop and links to User when SHOP_OWNER registration completes with valid details (68 ms)

Test Suites: 1 passed, 1 total
Tests:       24 passed, 24 total
Snapshots:   0 total
Time:        12.994 s
```

### 2. Monorepo TypeScript Typechecks
Verified all workspaces with strict TypeScript compilation:
- `@hisaab/contracts`: `npm run build` -> **0 errors**
- `@hisaab/ui`: `npm run typecheck` (`tsc --noEmit`) -> **0 errors**
- `apps/client` (Android): `npx tsc --noEmit` -> **0 errors**
- `FRONTEND` (Web): `npx tsc --noEmit` -> **0 errors**
- `BACKEND`: `npm run build` (`tsc`) -> **0 errors**

---

## 7. Modified Files Manifest

| Component | File Path | Description |
| :--- | :--- | :--- |
| **Contracts** | `packages/contracts/src/index.ts` | Added `STANDARD_SHOP_CATEGORIES`, `RegisterShopAddressPayload`, and updated `RegisterCompletePayload`. |
| **Backend Model** | `BACKEND/src/models/Shop.ts` | Added `area` to `IShopAddress` & `ShopAddressSchema`, expanded `name.maxlength` to 150. |
| **Backend API** | `BACKEND/src/routes/auth.ts` | Added profile validation, initial shop provisioning, `isOnboarded: true`, and atomic transaction/rollback handlers. |
| **Backend Tests** | `BACKEND/tests/phase4RegistrationComplete.test.ts` | Updated payloads with valid profile attributes and added 7 dedicated conditional validation tests. |
| **Shared UI** | `packages/ui/src/components/AuthView.tsx` | Replaced legacy account selection with the unified branded UI, conditional forms, dropdowns, and button state management. |

---

## 8. Conclusion

The duplicate Account Type screen defect is completely eliminated. Users now experience exactly **one** registration sequence with a unified, high-fidelity Account Type selection view that conditionally enforces mandatory fields based on the selected persona. New accounts are properly onboarded and merchant stores are automatically created on the backend, allowing users to proceed directly to their corresponding dashboards without interruption.
