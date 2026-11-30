# Hisaab Authentication Rebuild – Phase 2: Architecture & Implementation Blueprint
**Project:** Hisaab Application by Hitasoft Technology Solutions Pvt Ltd  
**Date:** November 12, 2026  
**Auditor & Lead Architect:** Google Antigravity Agent  
**Status:** Approved for Blueprint & Design (Non-Implementation Phase)  

---

## 1. Verified Current Architecture & Baseline

### 1.1 Mandatory Recheck of Current Codebase
A comprehensive reinspection of the codebase was conducted following Phase 1 approval. The findings from `HISAAB_AUTH_PHASE_1_AUDIT.md` have been re-verified against the source files:

1. **Source Code State:**
   - No application code modifications were made during Phase 1.
   - `BACKEND/src/routes/auth.ts`, `BACKEND/src/models/User.ts`, `BACKEND/src/services/pinAuth.service.ts`, and `packages/ui/src/components/AuthView.tsx` remain in their initial audited state.
2. **MongoDB Deployment & Transaction Support (Critical Discovery):**
   - The active local MongoDB instance at `mongodb://127.0.0.1:27017` is running in **standalone mode** (`isreplicaset: false`).
   - Direct execution verification confirmed that multi-document writes inside `session.withTransaction(...)` throw:  
     `MongoServerError: Transaction numbers are only allowed on a replica set member or mongos`.
   - The production configuration (`.env.example` line 17) requires MongoDB Atlas / replica set clusters, which **do** support multi-document transactions.
   - This architectural discrepancy requires a dual-strategy design: a replica-set ACID transaction model for production/staging environments, paired with an application-level atomic reservation fallback for standalone local developer testing.
3. **Consumer Mapping:**
   - `packages/ui/src/api/client.ts` and `FRONTEND/src/services/client.ts` are currently the only consumers of the `/api/v1/auth/*` endpoints.
   - Frontend callers currently consume only `/auth/me`, `/auth/refresh`, `/auth/logout`, `/auth/firebase`, `/auth/select-account-type`, and `/auth/switch-mode`.
   - **Zero** frontend screens currently invoke `POST /login`, `POST /register/*`, `POST /forgot-pin/*`, or `POST /pin/migrate`.
4. **Build & Test Baseline:**
   - `apps/api` test suite: 17 suites, 230 tests passed.
   - `BACKEND` build: passed.
   - Contracts build: passed.
   - Monorepo typecheck: failed on `@hisaab/web` due to `packages/ui/src/components/AuthView.tsx` importing from missing `apps/client/src/services/firebase`.
   - Firebase Auth Jest test: failed due to mock factory syntax error in `BACKEND/tests/firebaseAuth.test.ts`.

---

## 2. Target Authentication Architecture

The Hisaab authentication system is redesigned around a **PIN-first, mobile-anchored identity model** with Firebase Phone Authentication exclusively providing zero-trust proof of mobile ownership during registration and recovery.

```mermaid
flowchart TD
    Start([User Opens App]) --> CheckSession{Valid JWT in Secure Storage?}
    CheckSession -- Yes --> ResumeApp[Direct Access to Merchant/Customer Dashboard]
    CheckSession -- No --> LoginScreen[Mobile Number + 6-Digit PIN Screen]
    
    LoginScreen --> SubmitPin{Submit Mobile & PIN}
    SubmitPin -- Correct PIN --> AuthSession[Authenticated Session Issued]
    SubmitPin -- Incorrect PIN --> LockoutCheck{>= 5 Failed Attempts?}
    LockoutCheck -- Yes --> TempLockout[Progressive Exponential Lockout 30s to 24h]
    LockoutCheck -- No --> ShowError[Generic Invalid Credentials Error]
    
    LoginScreen -- Click 'New User? Register' --> RegMobile[Enter Mobile Number]
    RegMobile --> FirebaseRegOTP[Firebase Client SDK Sends SMS OTP]
    FirebaseRegOTP --> VerifyRegOTP[Enter OTP & Obtain Firebase ID Token]
    VerifyRegOTP --> BackendRegChallenge[Backend Verifies ID Token & Issues Challenge]
    BackendRegChallenge --> CreatePin[Create 6-Digit PIN & Confirm PIN]
    CreatePin --> SelectRole[Select Account Type: Customer vs Shop Owner]
    SelectRole --> AtomicComplete[Backend Atomic User Creation]
    AtomicComplete --> AuthSession
    
    LoginScreen -- Click 'Forgot PIN?' --> RecoveryMobile[Enter Mobile Number]
    RecoveryMobile --> FirebaseRecOTP[Firebase Client SDK Sends SMS OTP]
    FirebaseRecOTP --> VerifyRecOTP[Enter OTP & Obtain Firebase ID Token]
    VerifyRecOTP --> BackendRecChallenge[Backend Verifies ID Token & Issues Recovery Challenge]
    BackendRecChallenge --> ResetPin[Enter New 6-Digit PIN & Confirm PIN]
    ResetPin --> AtomicReset[Backend Consumes Challenge, Updates Hash, Revokes Sessions]
    AtomicReset --> LoginScreen
```

### 2.1 Core Architectural Principles
1. **Normal Login Requires No OTP:** Daily logins by returning customers and merchants must never incur SMS delays, third-party provider costs, or network deliverability friction. Login is performed strictly via mobile number and 6-digit PIN verified with Argon2id on the backend.
2. **Zero-Trust Registration:** The backend never creates user records or database documents until the user has proven phone ownership via Firebase, created a PIN, confirmed the PIN, and selected an initial account type.
3. **Immutability of Historical Identity:** Existing users must retain their original MongoDB `_id`, historical credit/debit records, shop associations, and role mappings. Transitioning to PIN authentication occurs in-place via non-destructive migration.
4. **Unified Customer Backbone:** In accordance with Hisaab platform rules, every account is fundamentally a `CUSTOMER`. A Shop Owner is a Customer who also possesses the `SHOP_OWNER` role.

---

## 3. Registration Atomicity & Data Integrity Design

### 3.1 The Vulnerability in Existing Code
In the current implementation of `POST /register/complete` (`BACKEND/src/routes/auth.ts` lines 171–194):
```typescript
// Current problematic implementation:
const challenge = await RegistrationChallenge.findOneAndUpdate(
  { tokenHash: hashString(registrationChallenge), purpose: 'REGISTRATION', consumedAt: null, expiresAt: { $gt: now } },
  { $set: { consumedAt: now } }, 
  { new: true }
);
// Challenge is ALREADY consumed here!
if (await User.exists({ ... })) return 409;
const user = await User.create({ ... }); // If this throws, challenge is lost forever!
```

### 3.2 Target Transactional Architecture

```mermaid
sequenceDiagram
    autonumber
    actor Client as Mobile / Web Client
    participant API as Express Auth Router
    participant Session as MongoDB Session / TX
    participant ChallengeCol as RegistrationChallenge Collection
    participant UserCol as User Collection
    participant RefreshCol as RefreshToken Collection

    Client->>API: POST /register/complete { challenge, pin, confirmPin, accountType, name, shopName }
    API->>API: Validate 6-digit PIN match & hash challenge token (SHA-256)
    API->>Session: Start Client Session & withTransaction()
    
    Session->>ChallengeCol: findOneAndUpdate({ tokenHash, purpose: 'REGISTRATION', consumedAt: null, expiresAt: > now }, { $set: { consumedAt: now } })
    alt Challenge Invalid, Expired, or Already Consumed
        ChallengeCol-->>Session: null
        Session->>API: Abort Transaction
        API-->>Client: 401 REGISTRATION_CHALLENGE_INVALID
    else Challenge Valid & Claimed
        ChallengeCol-->>Session: challengeDocument
        Session->>UserCol: findOne({ $or: [{ mobile }, { firebaseUid }] })
        alt Account Already Exists
            UserCol-->>Session: existingUserDocument
            Session->>API: Abort Transaction (Challenge unconsumed)
            API-->>Client: 409 REGISTRATION_UNAVAILABLE
        else Clean Identity
            Session->>UserCol: insertOne(New User Document with Argon2id pinHash)
            UserCol-->>Session: userDocument
            Session->>RefreshCol: insertOne(Initial Refresh Token Document)
            RefreshCol-->>Session: tokenDocument
            Session->>Session: Commit Transaction
            API-->>Client: 201 Created { user, tokens }
        end
    end
```

### 3.3 MongoDB Deployment & Concurrency Handling Strategy

Because Hisaab operates in both distributed replica-set environments (production/staging) and standalone developer environments, the system will implement an **Environment-Aware Atomic Transaction Strategy**:

```typescript
// Architectural Design for Phase 4:
export async function executeAtomicRegistration(params: AtomicRegistrationParams): Promise<RegistrationResult> {
  const isReplicaSet = mongoose.connection.client.topology?.description?.type === 'ReplicaSetWithPrimary' 
    || (mongoose.connection.readyState === 1 && Boolean((mongoose.connection.db?.admin() as any)?.serverConfig?.isReplSet?.()));

  if (isReplicaSet) {
    // 1. Primary Strategy: Full MongoDB Multi-Document ACID Transaction
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(async () => {
        const challenge = await RegistrationChallenge.findOneAndUpdate(
          { tokenHash: params.tokenHash, purpose: 'REGISTRATION', consumedAt: null, expiresAt: { $gt: params.now } },
          { $set: { consumedAt: params.now } },
          { session, new: true }
        );
        if (!challenge) throw new AuthError('REGISTRATION_CHALLENGE_INVALID', 401);

        const duplicate = await User.findOne({ $or: [{ mobile: challenge.mobile }, { firebaseUid: challenge.firebaseUid }] }).session(session);
        if (duplicate) throw new AuthError('REGISTRATION_UNAVAILABLE', 409);

        const user = new User({ ...params.userData, mobile: challenge.mobile, firebaseUid: challenge.firebaseUid });
        await user.save({ session });
        return { user, challenge };
      });
    } finally {
      await session.endSession();
    }
  } else {
    // 2. Standalone Fallback Strategy: Two-Phase Optimistic Claim with Guaranteed Rollback
    // Warning: Standalone mode cannot guarantee ACID consistency across hard process crashes.
    const claimedChallenge = await RegistrationChallenge.findOneAndUpdate(
      { tokenHash: params.tokenHash, purpose: 'REGISTRATION', consumedAt: null, expiresAt: { $gt: params.now } },
      { $set: { consumedAt: params.now } },
      { new: true }
    );
    if (!claimedChallenge) throw new AuthError('REGISTRATION_CHALLENGE_INVALID', 401);

    try {
      const user = await User.create({
        ...params.userData,
        mobile: claimedChallenge.mobile,
        firebaseUid: claimedChallenge.firebaseUid,
      });
      return { user, challenge: claimedChallenge };
    } catch (createError) {
      // Automatic compensation: Roll back challenge consumption immediately
      await RegistrationChallenge.findByIdAndUpdate(claimedChallenge._id, { $unset: { consumedAt: 1 } });
      throw createError;
    }
  }
}
```

### 3.4 Concurrency & Duplicate Prevention
- **Unique Indexes:** `UserSchema` enforces `mobile: { unique: true }` and `firebaseUid: { unique: true, sparse: true }`.
- **E11000 Catching:** Even if concurrent requests bypass pre-read checks, the MongoDB unique index guarantees only one document can ever be inserted. The failed thread catches `MongoServerError` code `11000` and cleanly aborts without leaving orphan records.
- **Challenge Single-Use Invariant:** Querying `{ consumedAt: null }` and setting `{ consumedAt: now }` inside the transaction or atomic write ensures that even identical simultaneous requests with the same challenge string cannot both succeed.

---

## 4. Account Roles & State Transition Rules

### 4.1 Role Hierarchy & Rules
1. **Customer Account (`CUSTOMER`):**
   - Granted to every user upon registration.
   - User has `roles: ['CUSTOMER']`, `accountType: 'CUSTOMER'`, `activeMode: 'CUSTOMER'`.
   - Access: Customer Passbook, personal debts across shops, payment receipts.
2. **Shop Owner Account (`CUSTOMER` + `SHOP_OWNER`):**
   - Created when selecting Shop Owner during registration or upgrading an existing account.
   - User has `roles: ['CUSTOMER', 'SHOP_OWNER']`, `accountType: 'SHOP_OWNER'`, `activeMode: 'SHOP_OWNER'`.
   - Invariant: A Shop Owner **must always retain** the `CUSTOMER` role.
   - Access: Store management, customer ledgers, credit transactions, staff invitations, plus personal customer passbook.
3. **Role Upgrades:**
   - A Customer upgrading to a Shop Owner invokes `POST /api/v1/auth/upgrade-to-shop-owner`.
   - Updates the existing user document: pushes `'SHOP_OWNER'` into `roles`, sets `accountType = 'SHOP_OWNER'`, creates `primaryShopId`.
   - **Never creates a new user document.**
   - All historical credits, customer links, and passbooks remain untouched.

### 4.2 Role & Mode State Diagram

```mermaid
stateDiagram-v2
    [*] --> NewUser: Phone Verification
    NewUser --> CustomerMode: Register as Customer
    NewUser --> ShopOwnerMerchantMode: Register as Shop Owner

    CustomerMode --> ShopOwnerMerchantMode: Upgrade Account (POST /upgrade-to-shop-owner)
    
    state ShopOwnerUser {
        ShopOwnerMerchantMode --> ShopOwnerCustomerMode: Switch Mode (POST /switch-mode to CUSTOMER)
        ShopOwnerCustomerMode --> ShopOwnerMerchantMode: Switch Mode (POST /switch-mode to SHOP_OWNER)
    }

    note right of ShopOwnerUser
        User document maintains roles: ['CUSTOMER', 'SHOP_OWNER'].
        Active mode toggle does not alter underlying roles or revoke access.
    end note
```

---

## 5. Existing Firebase Endpoint (`POST /api/v1/auth/firebase`) Compatibility

### 5.1 Route Behavior Matrix
`POST /api/v1/auth/firebase` will be maintained for backward compatibility and migration with the following authoritative matrix:

| User Scenario | Condition | Behavior / Response | Next Action |
| :--- | :--- | :--- | :--- |
| **Existing User WITH PIN** | `mobile` exists, `firebaseUid` matches, `pinHash` set | Returns `200 OK` with session tokens + user profile (`authMigrationStatus: 'PIN_ENABLED'`). | Seamless login; UI stores session. |
| **Existing User WITHOUT PIN** | `mobile` exists, `firebaseUid` matches, `pinHash` missing | Returns `200 OK` with session tokens + user profile (`authMigrationStatus: 'UNMIGRATED'`). | UI detects unmigrated status and displays `PinMigrationModal`. |
| **New User (No Account)** | `mobile` does NOT exist in MongoDB | Returns `403 Forbidden` (`code: 'REGISTRATION_REQUIRED'`). Never creates a user record. | UI catches 403 and automatically proceeds to `POST /register/verify-otp`. |
| **Existing User Attempting Registration** | `mobile` exists, client calls `/register/verify-otp` | Returns `409 Conflict` (`code: 'REGISTRATION_UNAVAILABLE'`). | UI alerts: "Account exists. Please sign in with your PIN or reset it." |
| **Firebase UID Mismatch** | `mobile` exists, but linked to different UID | Returns `409 Conflict` (`code: 'IDENTITY_LINK_CONFLICT'`). | Requires administrative support or identity recovery. |
| **Unlinked Existing User** | `mobile` exists, but has no `firebaseUid` | Links the verified `firebaseUid` to the existing user and returns `200 OK`. | Preserves all existing store and ledger data. |

---

## 6. Complete API Specifications

All endpoints are scoped under the canonical namespace `/api/v1/auth`.

### 6.1 Route Discrepancy Resolution: Canonical PIN Login
- **Issue:** Codebase currently defines `POST /api/v1/auth/login`, whereas earlier planning referenced `POST /api/v1/auth/pin/login`.
- **Architectural Decision:** 
  1. Designate **`POST /api/v1/auth/pin/login`** as the explicit canonical route.
  2. Implement **`POST /api/v1/auth/login`** as an immediate alias route pointing to the identical controller.
  3. No clients or test suites will break regardless of which convention they call.

---

### 6.2 Endpoint Contracts

#### 1. Canonical PIN Login
- **Route:** `POST /api/v1/auth/pin/login` (Alias: `POST /api/v1/auth/login`)
- **Auth:** Public
- **Rate Limit:** 10 requests per 15 minutes per IP (`pinLoginRateLimit`)
- **Request Body:**
  ```json
  {
    "mobile": "+919876543210",
    "pin": "123456"
  }
  ```
- **Validation:** `mobile` normalized E.164 string; `pin` exactly 6 numeric digits `/^\d{6}$/`.
- **Success Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "user": {
        "id": "6732dcab8e748fc001234567",
        "mobile": "+919876543210",
        "name": "Ramesh Kumar",
        "roles": ["CUSTOMER", "SHOP_OWNER"],
        "accountType": "SHOP_OWNER",
        "activeMode": "SHOP_OWNER",
        "isOnboarded": true,
        "status": "ACTIVE",
        "primaryShopId": "6732dcab8e748fc001234568",
        "createdAt": "2026-11-12T10:00:00.000Z",
        "updatedAt": "2026-11-12T10:00:00.000Z"
      },
      "tokens": {
        "accessToken": "eyJhbGciOi...",
        "refreshToken": "eyJhbGciOi...",
        "expiresIn": 900
      }
    },
    "message": "Signed in successfully."
  }
  ```
- **Error Responses:**
  - `400 Bad Request`: `INVALID_INPUT` ("Enter a valid mobile number and six-digit PIN.")
  - `401 Unauthorized`: `INVALID_CREDENTIALS` ("Mobile number or PIN is incorrect, or sign-in is temporarily unavailable.")
  - `423 Locked`: `ACCOUNT_LOCKED` ("Too many incorrect attempts. Please try again in 120 seconds.")
- **Cookies:** Sets HttpOnly, Secure `accessToken` (15m) and `refreshToken` (7d) for web clients.

---

#### 2. Registration: Verify Firebase OTP & Issue Challenge
- **Route:** `POST /api/v1/auth/register/verify-otp`
- **Auth:** Public
- **Rate Limit:** 5 requests per 15 minutes per IP (`registrationRateLimit`)
- **Request Body:**
  ```json
  {
    "mobileNumber": "+919876543210",
    "idToken": "eyJhbGciOi...<Firebase ID Token>"
  }
  ```
- **Validation:** Valid Firebase ID token; token contains verified `phone_number` matching `mobileNumber`.
- **Success Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "registrationChallenge": "k8X_mP9...32-byte-base64url-token...",
      "expiresInSeconds": 600
    },
    "message": "Phone verified. Complete registration."
  }
  ```
- **Error Responses:**
  - `401 Unauthorized`: `REGISTRATION_VERIFICATION_FAILED` ("Could not verify registration. Restart phone verification.")
  - `409 Conflict`: `REGISTRATION_UNAVAILABLE` ("This number is already registered. Sign in or use account recovery.")
- **Database Write:** Creates document in `RegistrationChallenge` with hashed token, 10-minute TTL.

---

#### 3. Registration: Complete Account Creation
- **Route:** `POST /api/v1/auth/register/complete`
- **Auth:** Public (Challenge-bound)
- **Rate Limit:** 5 requests per 15 minutes per IP (`registrationRateLimit`)
- **Request Body:**
  ```json
  {
    "registrationChallenge": "k8X_mP9...32-byte-base64url-token...",
    "pin": "123456",
    "confirmPin": "123456",
    "accountType": "SHOP_OWNER",
    "name": "Ramesh Kumar",
    "shopName": "Ramesh Kirana Store"
  }
  ```
- **Validation:** `registrationChallenge` length >= 32; `pin === confirmPin`; `pin` matching `/^\d{6}$/`; `accountType` in `['CUSTOMER', 'SHOP_OWNER']`.
- **Success Response (201 Created):**
  ```json
  {
    "success": true,
    "data": {
      "user": {
        "id": "6732dcab8e748fc001234567",
        "mobile": "+919876543210",
        "name": "Ramesh Kumar",
        "roles": ["CUSTOMER", "SHOP_OWNER"],
        "accountType": "SHOP_OWNER",
        "activeMode": "SHOP_OWNER",
        "isOnboarded": true,
        "status": "ACTIVE",
        "primaryShopId": "6732dcab8e748fc001234568"
      },
      "tokens": {
        "accessToken": "eyJhbGciOi...",
        "refreshToken": "eyJhbGciOi...",
        "expiresIn": 900
      }
    },
    "message": "Registration completed successfully."
  }
  ```
- **Error Responses:**
  - `400 Bad Request`: `INVALID_REGISTRATION` ("Registration details are invalid.")
  - `401 Unauthorized`: `REGISTRATION_CHALLENGE_INVALID` ("Registration session expired. Verify your phone again.")
  - `409 Conflict`: `REGISTRATION_UNAVAILABLE` ("This number cannot be registered. Sign in or use account recovery.")

---

#### 4. Forgot PIN: Verify OTP & Issue Recovery Challenge
- **Route:** `POST /api/v1/auth/forgot-pin/verify-otp`
- **Auth:** Public
- **Rate Limit:** 5 requests per 15 minutes per IP (`recoveryRateLimit`)
- **Request Body:**
  ```json
  {
    "mobileNumber": "+919876543210",
    "idToken": "eyJhbGciOi...<Firebase ID Token>"
  }
  ```
- **Validation:** Firebase ID token verified; phone matches; user must exist, be ACTIVE, and have `isMobileVerified: true`.
- **Success Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "recoveryChallenge": "y3B_qW1...32-byte-base64url-token...",
      "expiresInSeconds": 600
    },
    "message": "Phone verified. Continue PIN recovery."
  }
  ```
- **Error Response:**
  - `401 Unauthorized`: `RECOVERY_UNAVAILABLE` ("Recovery could not be verified. Start again or contact support.")

---

#### 5. Forgot PIN: Reset PIN & Invalidate Old Sessions
- **Route:** `POST /api/v1/auth/forgot-pin/reset`
- **Auth:** Public (Challenge-bound)
- **Rate Limit:** 5 requests per 15 minutes per IP (`recoveryRateLimit`)
- **Request Body:**
  ```json
  {
    "recoveryChallenge": "y3B_qW1...32-byte-base64url-token...",
    "newPin": "654321",
    "confirmPin": "654321"
  }
  ```
- **Success Response (200 OK):**
  ```json
  {
    "success": true,
    "data": { "loginRequired": true },
    "message": "PIN reset successfully. Please sign in with your new PIN."
  }
  ```
- **Database Changes:** Atomically consumes challenge, hashes new PIN with Argon2id, resets `pinFailedAttempts = 0`, clears `pinLockedUntil`, increments `tokenVersion += 1`, revokes all `RefreshToken` records.

---

#### 6. PIN Migration for Authenticated Users
- **Route:** `POST /api/v1/auth/pin/migrate`
- **Auth:** Authenticated (`Bearer <accessToken>`)
- **Rate Limit:** 10 requests per 15 minutes per user (`pinLoginRateLimit`)
- **Request Body:**
  ```json
  {
    "pin": "123456",
    "confirmPin": "123456"
  }
  ```
- **Success Response (200 OK):**
  ```json
  {
    "success": true,
    "data": { "authMigrationStatus": "PIN_ENABLED" },
    "message": "PIN authentication is now enabled for your account."
  }
  ```
- **Error Responses:**
  - `400 Bad Request`: `INVALID_PIN` ("Enter matching six-digit PINs.")
  - `409 Conflict`: `PIN_ALREADY_SET` ("A PIN is already enabled for this account.")
  - `403 Forbidden`: `MIGRATION_NOT_AVAILABLE` ("PIN migration is not available for this account.")

---

#### 7. Session Invalidation & Rotation Endpoints
- **`POST /api/v1/auth/refresh`:** Rotates refresh token, detects token family reuse, returns fresh dual tokens.
- **`POST /api/v1/auth/logout`:** Revokes current refresh token document and clears client cookies.
- **`POST /api/v1/auth/logout-all`:** Authenticated. Revokes all refresh tokens for user and increments `tokenVersion` to invalidate all active JWTs immediately.
- **`GET /api/v1/auth/me`:** Returns authoritative sanitized `UserProfile`.

---

## 7. Firebase Integration Architecture

### 7.1 Configuration & Identifier Verification
- **Firebase Project ID:** `hisaab-54f63` (Production and Dev).
- **Android Client Application ID:** `com.hisaab.client`.
- **Google Services File:** `google-services.json` must be copied to `apps/client/android/app/google-services.json` and `ANDROID/app/google-services.json`.

### 7.2 Platform Breakdown

```mermaid
flowchart LR
    subgraph ClientLayer [Client Platforms]
        AndroidApp[Android Client - com.hisaab.client]
        WebApp[Web Portal - hisaab.hitasoft.com]
    end

    subgraph FirebaseCloud [Firebase Authentication Cloud]
        PhoneAuthAPI[Firebase Phone Auth Service]
    end

    subgraph BackendAPI [Hisaab Node.js API]
        AdminSDK[Firebase Admin SDK - hisaab-admin]
    end

    AndroidApp -- 1. verifyPhoneNumber() --> PhoneAuthAPI
    WebApp -- 1. signInWithPhoneNumber() + reCAPTCHA --> PhoneAuthAPI
    PhoneAuthAPI -- 2. SMS Delivery (Carrier Network) --> AndroidApp
    PhoneAuthAPI -- 2. SMS Delivery (Carrier Network) --> WebApp
    AndroidApp -- 3. confirmVerificationCode() --> PhoneAuthAPI
    WebApp -- 3. confirm() --> PhoneAuthAPI
    PhoneAuthAPI -- 4. Issue Firebase ID Token --> AndroidApp
    PhoneAuthAPI -- 4. Issue Firebase ID Token --> WebApp

    AndroidApp -- 5. POST /register/verify-otp { idToken } --> AdminSDK
    WebApp -- 5. POST /register/verify-otp { idToken } --> AdminSDK
    AdminSDK -- 6. verifyIdToken(idToken, true) --> AdminSDK
```

### 7.3 Android Native Implementation
- Uses `@react-native-firebase/app` and `@react-native-firebase/auth`.
- SMS Auto-retrieval configured with 60-second timeout.
- Handled via `apps/client/src/services/firebase.native.ts`.
- `forceResend` flag supported for manual retries after cooldown.

### 7.4 Web Implementation
- Uses modular Firebase Web SDK v10/v13 (`firebase/auth`).
- Implements invisible reCAPTCHA verifier tied to `<div id="hisaab-firebase-recaptcha" />`.
- Handled via `apps/client/src/services/firebase.web.ts`.
- Manages verifier lifecycle and resets verifier on expiration or invalid code submission.

### 7.5 Backend Verification Integrity
- `BACKEND/src/services/firebaseAdmin.service.ts` initializes Firebase Admin as `'hisaab-admin'`.
- Calls `getAuth(app).verifyIdToken(idToken, true)` ensuring revoked tokens are rejected.
- Validates that `decodedToken.aud === 'hisaab-54f63'`.
- Enforces presence of `phone_number` in decoded claims.
- Never prints ID tokens, private keys, or SMS codes in server log output.

---

## 8. PIN & Security Architecture

### 8.1 Argon2id Parameters & Hashing Invariants
PIN hashing must strictly comply with OWASP password storage recommendations for low-entropy secrets:
- **Algorithm:** Argon2id (`argon2.argon2id`).
- **Memory Cost (`m`):** `19456` KiB (19 MiB).
- **Time Cost (`t`):** `2` iterations.
- **Parallelism (`p`):** `1` thread.
- **PIN Constraints:** Exactly 6 numeric digits (`/^\d{6}$/`).
- **Storage Field:** `pinHash` on `User` schema marked `{ select: false }`.
- **Log Sanitation:** Plaintext PIN is never logged; log sanitizers redact all `pin`, `newPin`, and `currentPin` fields from HTTP request logs.

### 8.2 Account Lockout & Brute-Force Throttling
To protect 6-digit PINs from online guessing attacks:
- **Max Consecutive Failures:** 5 attempts before lockout.
- **Exponential Lockout Calculation:**  
  $$\text{Lockout Duration} = \min(30000 \times 2^{(\text{attempts} - 5)}, 86400000)\text{ ms}$$
  - 5th failure: 30 seconds.
  - 6th failure: 60 seconds.
  - 7th failure: 120 seconds.
  - 8th failure: 240 seconds.
  - Capped at 24 hours.
- **Lockout Storage:** `pinFailedAttempts: Number`, `pinLockedUntil: Date` (`select: false`).
- **Reset On Success:** Valid PIN entry resets `pinFailedAttempts = 0` and clears `pinLockedUntil`.

### 8.3 Rate Limiting Hierarchy
- `pinLoginRateLimit`: 10 requests / 15 minutes per IP.
- `registrationRateLimit`: 5 requests / 15 minutes per IP.
- `recoveryRateLimit`: 5 requests / 15 minutes per IP.
- `firebaseExchangeRateLimit`: 10 requests / 15 minutes per IP.

### 8.4 Client-Side Secure Storage
- **Native (Android / iOS):** `expo-secure-store` encrypts refresh tokens inside Android Keystore / iOS Keychain.
- **Web Browser:** Dual strategy: in-memory state for `accessToken`, secure HttpOnly, SameSite=Lax (None in prod cross-origin) cookie for `refreshToken`.
- **Strict Rule:** **The PIN is NEVER stored on device storage, AsyncStorage, or localStorage.** The user must provide the PIN to authenticate.

---

## 9. Frontend Screen Flow & UI State Machine

```mermaid
stateDiagram-v2
    [*] --> Screen_Login: Open Application
    
    state Screen_Login {
        [*] --> EnterMobilePin
        EnterMobilePin --> LoggingIn: Submit PIN
        LoggingIn --> EnterMobilePin: Error / Invalid PIN
    }

    Screen_Login --> Screen_Registration: Click 'New User? Register'
    Screen_Login --> Screen_ForgotPin: Click 'Forgot PIN?'
    LoggingIn --> MainApp: Login Successful

    state Screen_Registration {
        Reg_EnterPhone --> Reg_FirebaseOTP: Submit Mobile
        Reg_FirebaseOTP --> Reg_CreatePin: Verify OTP Code
        Reg_CreatePin --> Reg_ConfirmPin: Enter 6 Digits
        Reg_ConfirmPin --> Reg_SelectAccountType: PIN Matches
        Reg_SelectAccountType --> Reg_Submitting: Confirm Customer or Shop Owner
        Reg_Submitting --> Reg_Success: Account Created Atomically
    }

    Reg_Success --> MainApp: Enter Dashboard

    state Screen_ForgotPin {
        Forgot_EnterPhone --> Forgot_FirebaseOTP: Submit Mobile
        Forgot_FirebaseOTP --> Forgot_NewPin: Verify OTP Code
        Forgot_NewPin --> Forgot_ConfirmPin: Enter 6 Digits
        Forgot_ConfirmPin --> Forgot_Submitting: PIN Matches
        Forgot_Submitting --> Forgot_Success: Reset Complete
    }

    Forgot_Success --> Screen_Login: Return to Login Screen

    state MainApp {
        Dashboard --> Screen_ChangePin: More > Security > Change PIN
        Dashboard --> Screen_PinMigration: Existing User Without PIN Detected
    }

    Screen_ChangePin --> Dashboard: PIN Changed (Re-auth)
    Screen_PinMigration --> Dashboard: PIN Migration Complete
```

### 9.1 The 10 Target Screen Blueprints
1. **`LoginScreen`:**
   - Hisaab header + branding.
   - Mobile number input (10-digit Indian normalization with +91 badge).
   - 6-digit PIN masked input with show/hide toggle.
   - "Sign In" primary button.
   - Links: "Forgot PIN?", "New to Hisaab? Create Account".
2. **`RegistrationPhoneScreen`:**
   - Explanatory header: "Register with your mobile number".
   - Phone input + Firebase reCAPTCHA container (Web).
   - "Send OTP" button.
3. **`RegistrationOtpScreen`:**
   - "Verify your phone" header with target number display and "Edit Number" button.
   - 6-box segmented OTP input with auto-focus.
   - Resend timer countdown (60s).
4. **`CreatePinScreen`:**
   - "Create a 6-digit security PIN".
   - Segmented 6-digit input.
   - Helper text: "This PIN will be used to log in securely without OTP."
5. **`ConfirmPinScreen`:**
   - "Confirm your 6-digit PIN".
   - Segmented 6-digit input with immediate match validation.
6. **`AccountTypeSelectionScreen`:**
   - Reuses tested components from `packages/ui/src/components/AccountTypeSelectionView.tsx`.
   - Cards: "Customer (ग्राहक)" vs "Shop Owner (दुकानदार)".
   - If Shop Owner: reveals Store Name input.
7. **`RegistrationSuccessScreen`:**
   - Animated checkmark + welcome message.
   - "Go to Dashboard" CTA.
8. **`ForgotPinOtpScreen`:**
   - Same segmented OTP interface as registration, bound to `POST /forgot-pin/verify-otp`.
9. **`ResetPinScreen`:**
   - New PIN + Confirm New PIN inputs.
   - Submits to `POST /forgot-pin/reset`.
10. **`PinMigrationModal`:**
    - Appears immediately upon login for existing users where `authMigrationStatus === 'UNMIGRATED'`.
    - Prompts to set a 6-digit PIN; invokes `POST /pin/migrate`.

---

## 10. Technical Failures Remediation Plan

### 10.1 Issue A: TypeScript `TS2307` in `packages/ui`
- **Root Cause:** `packages/ui/src/components/AuthView.tsx` line 19 imports from `../../../../apps/client/src/services/firebase`. There is no `firebase.ts` file (only `.native.ts` and `.web.ts`), causing standard `tsc --noEmit` to fail on `@hisaab/web` and `FRONTEND`.
- **Architectural Solution:**
  1. Define a shared interface contract in `packages/contracts` or `packages/ui/src/services/firebase/types.ts`:
     ```typescript
     export interface PhoneAuthService {
       sendPhoneVerificationCode(phone: string, forceResend?: boolean): Promise<string>;
       confirmPhoneVerificationCode(verificationId: string, code: string): Promise<void>;
       getFirebaseIdToken(): Promise<string>;
     }
     ```
  2. Implement a unified platform resolution module in `packages/ui/src/services/firebase/` with:
     - `index.ts` (exporting interfaces and types).
     - `index.native.ts` (wrapping React Native Firebase).
     - `index.web.ts` (wrapping Firebase Web JS SDK).
  3. Update `packages/ui/src/components/AuthView.tsx` to import cleanly from `../services/firebase`.
  4. Fix implicit `any` type on line 77: `onVerificationError: (error: unknown) => void`.

### 10.2 Issue B: Jest Syntax Error in `BACKEND/tests/firebaseAuth.test.ts`
- **Root Cause:** Line 21 contains `normalizePhoneNumber: (phone: string) => phone,` within an inline `jest.mock` factory function. When Babel hoists the call before TypeScript compilation, it encounters a parse error.
- **Architectural Solution:**
  1. Remove TypeScript parameter typing inside the mock factory:
     ```typescript
     jest.mock('../src/utils/security', () => ({
       signAccessToken: jest.fn().mockReturnValue('mock-access-token'),
       generateRefreshTokenString: jest.fn().mockReturnValue('mock-refresh-token'),
       hashString: jest.fn().mockReturnValue('mock-refresh-hash'),
       normalizePhoneNumber: (phone: any) => phone,
     }));
     ```
  2. Update `BACKEND/jest.config.js`:
     ```javascript
     module.exports = {
       preset: 'ts-jest',
       testEnvironment: 'node',
       testMatch: ['**/tests/**/*.test.ts', '**/__tests__/**/*.test.ts'],
       transform: {
         '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
       },
     };
     ```
  3. Include `tests/**/*` in `BACKEND/tsconfig.json` test configurations.

---

## 11. Implementation Phase Sequencing & Dependencies

```mermaid
flowchart TD
    Phase1[Phase 1: Project Audit - COMPLETED] --> Phase2[Phase 2: Architecture & Contracts - CURRENT]
    Phase2 --> Phase3[Phase 3: Firebase OTP Verification & Backend Challenge Engine]
    Phase3 --> Phase4[Phase 4: Atomic Registration & Account Creation]
    Phase3 --> Phase5[Phase 5: Forgot PIN & Account Recovery]
    Phase4 --> Phase6[Phase 6: Existing User Migration & Firebase Compatibility]
    Phase4 --> Phase7[Phase 7: Canonical PIN Login & Lockout Protection]
    Phase5 --> Phase7
    Phase6 --> Phase7
    Phase7 --> Phase8[Phase 8: Universal React Native / Web Authentication UI]
    Phase8 --> Phase9[Phase 9: Role-Based Routing & Multi-Store Integration]
    Phase9 --> Phase10[Phase 10: Security Hardening & Production Gate Verification]
```

### Dependency Breakdown:
- **Phase 3 (Prerequisite for 4 & 5):** Backend challenge issuance models (`RegistrationChallenge`, `PinRecoveryChallenge`) and Firebase ID token verifiers must be verified and fully unit-tested before registration or reset endpoints can consume them.
- **Phase 4 & 5 (Prerequisites for 7):** Registration and recovery challenge consumption must be implemented and verified before PIN login can be established as the exclusive entry gateway.
- **Phase 6 (Prerequisite for 7):** Existing users without PINs must be tested with backward-compatible Firebase token exchange and migration before OTP login is deprecated.
- **Phase 7 (Prerequisite for 8):** Backend PIN verification endpoints, lockout rules, and session tokens must be finalized before frontend UI screens are wired up.
- **Phase 8 (Prerequisite for 9):** UI screens (Login, Register, Forgot PIN, Migration Modal) must be built and validated across Android and Web.
- **Phase 9:** Integrate active mode switching, role upgrades (`CUSTOMER` -> `SHOP_OWNER`), and multi-store ledger passbooks.
- **Phase 10:** Physical device SMS delivery test, automated security scans, and final production sign-off.

---

## 12. Unresolved Questions & Known Environmental Constraints

1. **Local MongoDB Replica Set Initiation:**
   - Standalone MongoDB does not support transactions. To run integration tests with real ACID transactions locally, the local MongoDB service must either be initiated as a single-node replica set (`mongod --replSet rs0` + `rs.initiate()`) or tests must run against the two-phase compensation fallback.
2. **Physical SMS Testing Gate:**
   - Real Firebase Phone Auth SMS delivery cannot be automated in unit tests. It requires manual verification with a live SIM card / mobile handset in Phase 10 before production deployment.
3. **Android Keystore Signing:**
   - Release builds require valid keystore credentials (`HISAAB_UPLOAD_STORE_FILE`) configured in the environment.

---

## 13. Phase 2 Completion Gate

- [x] Architecture verified against actual source code and directory structures.
- [x] API contracts comprehensively specified with request, response, error codes, and validation rules.
- [x] MongoDB transaction limitation (standalone mode) identified and dual-strategy solution designed.
- [x] Backward compatibility for existing users and stores guaranteed.
- [x] Implementation sequence mapped with clear dependencies.
- [x] No application source code, models, or production data modified during Phase 2.
- [x] Blueprint report saved as [`HISAAB_AUTH_PHASE_2_ARCHITECTURE.md`](file:///c:/Users/premn/Downloads/Hisaab/HISAAB_AUTH_PHASE_2_ARCHITECTURE.md).

**Phase 2 is complete. Antigravity will now stop and await user approval before proceeding to Phase 3.**
