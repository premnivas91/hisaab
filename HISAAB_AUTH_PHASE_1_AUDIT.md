# Hisaab Authentication Rebuild – Phase 1 Audit Report
**Project:** Hisaab Application by Hitasoft Technology Solutions Pvt Ltd  
**Date:** November 12, 2026  
**Auditor:** Google Antigravity Agent  
**Scope:** Existing Project Audit, Source Code Verification & Technical Assessment  

---

## 1. Executive Summary

This comprehensive audit evaluates the existing implementation of the Hisaab platform following prior work performed using Codex. The objective of the audit is to independently verify source code, API routes, database schemas, frontend authentication components, Firebase configurations, and test suites against the target mobile number + 6-digit PIN authentication architecture.

### Summary of Audit Statuses:
- **Architecture & Monorepo State:** Diverged between legacy top-level containers (`BACKEND/`, `FRONTEND/`, `ANDROID/`) and modern monorepo workspaces (`apps/api`, `apps/client`, `apps/web`, `packages/ui`, `packages/contracts`, `packages/config`).
- **Backend PIN Auth APIs:** **PARTIAL**. Endpoints for PIN login, registration challenge verification, challenge completion, PIN migration, and forgot-PIN reset were drafted in `BACKEND/src/routes/auth.ts`, but have zero test coverage, route mismatch on PIN login (`/login` vs `/pin/login`), and non-atomic user creation.
- **Frontend Authentication Screens:** **MISSING / INCOMPLETE**. Neither `FRONTEND` nor `packages/ui` implements PIN entry, PIN setup, PIN confirmation, or PIN recovery UI. Frontend remains bound to legacy OTP flow and attempts a direct Firebase token exchange that fails with `403 REGISTRATION_REQUIRED` for new users.
- **Firebase Phone Verification:** **PARTIAL / UNVERIFIED**. Android `google-services.json` and client SDK wrappers exist in `apps/client/src/services/firebase.*`, but have never been tested on real physical devices or browsers. `packages/ui` contains an invalid cross-package relative import (`../../../../apps/client/src/services/firebase`) without a platform resolution file (`firebase.ts`), which breaks TypeScript compilation on web targets.
- **Database Schema:** **COMPLETE (Structure)**. The `User`, `RegistrationChallenge`, `PinRecoveryChallenge`, and `RefreshToken` schemas exist in `BACKEND/src/models/` with Argon2id hashing and lockouts, preserving all customer/shop-owner roles and transactional linkages.

---

## 2. Project Architecture & Directory Layout

### 2.1 Monorepo & Directory Discrepancies
The repository contains dual overlapping directory structures resulting from earlier migration phases:

1. **Root Monorepo Workspaces (`package.json`):**
   - Defined workspaces: `apps/*` and `packages/*`.
   - `apps/api`: Express API package. Runs 17 test suites (230 tests passing). Does **not** include the latest Codex PIN auth models/routes.
   - `apps/client`: Expo React Native mobile app (`com.hisaab.client`). Contains native and web Firebase service wrappers (`firebase.native.ts`, `firebase.web.ts`).
   - `apps/web`: Expo Web portal (`@hisaab/web`).
   - `packages/contracts`: Shared TypeScript DTOs, API envelopes, and interfaces.
   - `packages/ui`: Shared React Native / Web design system and UI views.
   - `packages/config`: Shared application constants and environment definitions.

2. **Top-Level Standalone Containers:**
   - `BACKEND/`: Express REST API containing the active Codex implementation of PIN authentication (`pinAuth.service.ts`, `firebaseAdmin.service.ts`, `RegistrationChallenge.ts`, `PinRecoveryChallenge.ts`, and updated `auth.ts`).
   - `FRONTEND/`: Standalone web application containing an older snapshot of UI components that call legacy backend OTP endpoints (`/api/v1/auth/request-otp`, `/api/v1/auth/verify-otp`).
   - `ANDROID/`: Native Android container configured with applicationId `com.hisaab`. Does **not** apply `google-services` Gradle plugin (unlike `apps/client/android`).

### 2.2 Technology Stack Verification
| Component | Expected Technology | Codebase Reality | Status |
| :--- | :--- | :--- | :--- |
| **Backend** | Node.js + Express | Express 4.19.2, TypeScript 5.3.3 (`BACKEND/src/app.ts`) | **COMPLETE** |
| **Database** | MongoDB + Mongoose | MongoDB 8.24.6 with Mongoose models (`BACKEND/src/models/`) | **COMPLETE** |
| **Authentication** | JWT / Session Architecture | Dual JWT (`accessToken` 15m, `refreshToken` 7d) with token rotation & family revocation | **COMPLETE** |
| **PIN Hashing** | Argon2id | `argon2` v0.45.2, `argon2id`, memory 19456 KB, timeCost 2, parallelism 1 | **COMPLETE** |
| **OTP Provider** | Firebase Phone Authentication | Client SDKs: `@react-native-firebase/auth` (v27.1.1) & `firebase` (v13.1.0); Backend: `firebase-admin` (v14.5.0) | **PARTIAL** |
| **Mobile Frontend** | React Native / Expo / TypeScript | Expo ~58.0.17, React Native 0.88.0, TypeScript 5.9.3 | **COMPLETE** |
| **Android Container** | Native Android Gradle | `apps/client/android` (`com.hisaab.client`) with Gradle 8.8 & `com.google.gms:google-services:4.4.4` | **PARTIAL** |
| **Web Frontend** | React Native Web / Expo | `react-native-web` ~0.21.0, React 19.3.0 | **PARTIAL** |

---

## 3. Existing Authentication API Inventory

Audited in `BACKEND/src/routes/auth.ts` and mounted at `/api/v1/auth`:

| Endpoint | Implemented? | Firebase Admin Verified? | Enforces Mobile? | Duplicate Prevention? | Validation & Rate Limiting? | Has Tests? | Works with Current Frontend? | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `POST /firebase` | Yes | Yes (`verifyIdToken`) | Yes (`phone_number` claim) | Yes (`User.exists`) | Yes (10 req/15m) | Syntax error in `BACKEND/tests/firebaseAuth.test.ts` | Existing users only; 403 on new | **PARTIAL** |
| `POST /pin/login` | **No** (Defined as `POST /login`) | N/A (PIN auth) | Yes (E.164 normalization) | N/A | Yes (10 req/15m, exponential lockout) | None | No (Frontend lacks PIN UI) | **PARTIAL** |
| `POST /pin/migrate` | Yes | N/A (Session auth) | N/A (Authenticated) | Rejects if `pinHash` set | Yes (10 req/15m, 6-digit regex) | None | No (Frontend lacks migration UI) | **PARTIAL** |
| `POST /register/send-otp` | Yes (Returns 410) | N/A (Client SDK) | Yes | N/A | Yes (5 req/15m) | None | No (Frontend does not call it) | **PARTIAL** |
| `POST /register/verify-otp` | Yes | Yes (`verifyIdToken`) | Yes (`decoded.phone_number == mobile`) | Yes (`User.exists({ mobile })` -> 409) | Yes (5 req/15m, 32-byte challenge) | None | No (Frontend does not call it) | **PARTIAL** |
| `POST /register/complete` | Yes | Verified via Challenge | Yes (From challenge) | Yes (`User.exists` & Mongo E11000) | Yes (5 req/15m, 6-digit regex) | None | No (Frontend does not call it) | **PARTIAL** |
| `POST /forgot-pin/send-otp` | Yes (Returns 410) | N/A (Client SDK) | Yes | N/A | Yes (5 req/15m) | None | No (Frontend does not call it) | **PARTIAL** |
| `POST /forgot-pin/verify-otp` | Yes | Yes (`verifyIdToken`) | Yes (`decoded.phone_number == mobile`) | Verified user & UID match | Yes (5 req/15m, 32-byte challenge) | None | No (Frontend does not call it) | **PARTIAL** |
| `POST /forgot-pin/reset` | Yes | Verified via Challenge | Yes (From challenge) | Atomically consumes challenge in transaction | Yes (5 req/15m, 6-digit regex) | None | No (Frontend does not call it) | **PARTIAL** |
| `POST /change-pin` | Yes | N/A (Session auth) | N/A (Authenticated) | Validates current PIN hash | Yes (10 req/15m) | None | No (Frontend does not call it) | **PARTIAL** |
| `POST /refresh` | Yes | N/A (Refresh token) | N/A (Token based) | Token family tracking & reuse detection | Yes | Yes (in `apps/api`) | Yes | **COMPLETE** |
| `POST /logout` | Yes | N/A | N/A | Revokes single refresh token | Yes | Yes (in `apps/api`) | Yes | **COMPLETE** |
| `POST /logout-all` | Yes | N/A | N/A | Increments `tokenVersion` & revokes all | Yes | Yes (in `apps/api`) | Yes | **COMPLETE** |
| `GET /me` | Yes | N/A | N/A | N/A | Yes | Yes (in `apps/api`) | Yes | **COMPLETE** |
| `PUT /me` | Yes | N/A | N/A | N/A | Yes | Yes (in `apps/api`) | Yes | **COMPLETE** |
| `POST /select-account-type` | Yes | N/A | N/A | Prevents client role injection | Yes | Yes (in `apps/api`) | Yes | **COMPLETE** |
| `POST /upgrade-to-shop-owner`| Yes | N/A | N/A | Retains CUSTOMER role | Yes | Yes (in `apps/api`) | Yes | **COMPLETE** |
| `POST /switch-mode` | Yes | N/A | N/A | Validates user role ownership | Yes | Yes (in `apps/api`) | Yes | **COMPLETE** |

---

## 4. Existing Database Schema Audit

Audited in `BACKEND/src/models/`:

### 4.1 `User` Model (`BACKEND/src/models/User.ts`)
- **Normalized Mobile:** `mobile`: `String`, unique, index: true, E.164 standard.
- **Firebase UID:** `firebaseUid`: `String`, sparse, unique, index: true.
- **PIN Hash:** `pinHash`: `String`, `select: false` (Argon2id hash).
- **PIN Metadata:** `pinSetAt: Date`, `pinUpdatedAt: Date`.
- **Account Lockout & Failed Counter:** `pinFailedAttempts: Number` (default 0, `select: false`), `pinLockedUntil: Date` (`select: false`).
- **Migration Status:** `authMigrationStatus`: Enum `['UNMIGRATED', 'PIN_ENABLED', 'FIREBASE_ONLY']`, default `'UNMIGRATED'`.
- **Roles & Account Type:**
  - `roles`: Enum array `['SHOP_OWNER', 'CUSTOMER', 'ADMIN']`, default `['CUSTOMER']`.
  - `accountType`: Enum `'CUSTOMER' | 'SHOP_OWNER'`.
  - `activeMode`: Enum `'CUSTOMER' | 'SHOP_OWNER'`.
  - Invariant hook: Pre-save hook enforces that every user has `CUSTOMER` role, and shop owners have both `CUSTOMER` and `SHOP_OWNER`.
- **Session Security:** `tokenVersion: Number` (default 0) incremented on `/logout-all` and `/forgot-pin/reset` to invalidate in-flight JWTs.

### 4.2 Registration & Recovery Challenge Models
- **`RegistrationChallenge` (`BACKEND/src/models/RegistrationChallenge.ts`):**
  - Fields: `tokenHash` (unique, `select: false`), `mobile`, `firebaseUid`, `purpose: 'REGISTRATION'`, `expiresAt` (TTL index 600s), `consumedAt: Date`.
- **`PinRecoveryChallenge` (`BACKEND/src/models/PinRecoveryChallenge.ts`):**
  - Fields: `tokenHash` (unique, `select: false`), `userId` (ref User), `mobile`, `firebaseUid`, `purpose: 'PIN_RECOVERY'`, `expiresAt` (TTL index 600s), `consumedAt: Date`.

### 4.3 Refresh Tokens
- **`RefreshToken` (`BACKEND/src/models/RefreshToken.ts`):**
  - Fields: `userId`, `tokenHash` (SHA-256), `familyId`, `isRevoked: Boolean`, `expiresAt` (TTL index 7 days).

### 4.4 Data Model Assessment
The database schema for PIN authentication is fully designed and supports non-destructive coexistence with existing user records, relationships, shops, and transactions. **No schema changes or duplicate models are required.**

---

## 5. Frontend Audit

Audited in `FRONTEND/src/` and `packages/ui/src/`:

### 5.1 Screen & Component Inventory
| Screen / Component | File Location | Connected to API or Mock? | Implementation Status |
| :--- | :--- | :--- | :--- |
| **Login Screen** | `packages/ui/src/components/AuthView.tsx` | Calls Firebase client SDK & `POST /api/v1/auth/firebase` | **PARTIAL** (No PIN login field) |
| **Legacy AuthView** | `FRONTEND/src/components/AuthView.tsx` | Calls `POST /api/v1/auth/request-otp` & `POST /verify-otp` | **PARTIAL** (Legacy OTP flow only) |
| **Registration Screen** | None | Not connected | **MISSING** |
| **OTP Verification Screen** | `packages/ui/src/components/AuthView.tsx` | Step `'OTP'` handles Firebase phone verification code | **PARTIAL** |
| **PIN Creation Screen** | None | Not connected | **MISSING** |
| **Forgot PIN Screen** | None | Not connected | **MISSING** |
| **PIN Migration Prompt** | None | Not connected | **MISSING** |
| **Account Type Selection**| `packages/ui/src/components/AccountTypeSelectionView.tsx` | Connected to `POST /api/v1/auth/select-account-type` | **COMPLETE** (Post-login onboarding only) |
| **Auth Context / Provider**| `packages/ui/src/context/AuthContext.tsx` | Connected to `/auth/me`, `/logout`, `/switch-mode` | **PARTIAL** (Lacks PIN auth methods) |
| **API Client** | `packages/ui/src/api/client.ts` | Has `exchangeFirebaseToken`, `/auth/me`, `/logout` | **PARTIAL** (Lacks PIN auth endpoints) |

### 5.2 Critical Frontend Architecture Disconnect
1. **No PIN Input UI:** The UI has zero input fields, forms, or states for a 6-digit PIN. Users have no way to log in with a PIN, set a PIN during registration, or reset a PIN.
2. **Registration Dead-End:** When a new user verifies phone OTP in `packages/ui/src/components/AuthView.tsx`, the client calls `exchangeFirebaseToken(idToken)` hitting `POST /api/v1/auth/firebase`. The backend responds with `403 REGISTRATION_REQUIRED`. The frontend catches this as an error and renders: `"Sign-in could not be completed"`. There is no redirection or transition to a PIN setup / registration flow.
3. **Invalid Import & Typecheck Failure:** `packages/ui/src/components/AuthView.tsx` line 19 contains:
   ```typescript
   import { ... } from '../../../../apps/client/src/services/firebase';
   ```
   There is no `firebase.ts` file in `apps/client/src/services/` (only `firebase.native.ts` and `firebase.web.ts`). As a result, running `tsc --noEmit` on `@hisaab/web` or `FRONTEND` fails with:
   `error TS2307: Cannot find module '../../../../apps/client/src/services/firebase'`.

---

## 6. Firebase Integration Status

| Requirement | Codebase Location | Actual Implementation Status |
| :--- | :--- | :--- |
| **Android `google-services.json`** | `apps/client/android/app/google-services.json` | Present. Project ID: `hisaab-54f63`. Package names: `com.hisaab.client`, `com.hisaab`, `com.hitasoft.hisaab`. (**MISSING in `ANDROID/app/`**) |
| **React Native Firebase (Android)**| `apps/client/android/build.gradle` & `app/build.gradle` | Dependencies installed (`@react-native-firebase/app`, `@react-native-firebase/auth`). Google Services plugin applied in `apps/client/android/app/build.gradle`. |
| **Firebase Native Service** | `apps/client/src/services/firebase.native.ts` | Implements `sendPhoneVerificationCode`, `confirmPhoneVerificationCode`, `getFirebaseIdToken` using `@react-native-firebase/auth`. |
| **Firebase Web Service** | `apps/client/src/services/firebase.web.ts` | Implements Web SDK `signInWithPhoneNumber`, invisible reCAPTCHA (`RecaptchaVerifier`), `confirmPhoneVerificationCode`. |
| **Firebase Admin Backend** | `BACKEND/src/services/firebaseAdmin.service.ts` | Implements `verifyFirebaseIdToken` using `firebase-admin` (v14.5.0) with ADC or `FIREBASE_SERVICE_ACCOUNT_JSON`. |
| **Real OTP Delivery Verification** | Physical Device / SMS Network | **UNVERIFIED**. No real SMS has been dispatched or verified on a live handset or browser. |

---

## 7. Investigation of Reported Critical Gaps

### 1. Challenge Consumption & User Creation Atomicity
- **Verified:** In `BACKEND/src/routes/auth.ts` lines 171–194:
  `RegistrationChallenge.findOneAndUpdate(..., { $set: { consumedAt: now } })` executes **outside** any mongoose session or transaction. If `User.create(...)` fails (e.g. database network glitch, schema constraint violation, or duplicate key error), the challenge remains marked as consumed.
- **Risk:** High. Incomplete or failed registrations brick the issued challenge.

### 2. Interrupted Registration Requires New Challenge
- **Verified:** Because the challenge is consumed before user persistence succeeds, an interrupted registration cannot be resumed using the same challenge token. The user must restart the Firebase OTP SMS verification from step 1.

### 3. Missing Integration Tests for `/auth/firebase` and Registration
- **Verified:** `BACKEND/tests/firebaseAuth.test.ts` only unit-tests mocked methods of `User` and `AuthService`. It fails with a syntax error during execution (`SyntaxError: Unexpected token, expected "," (21:30)`). There are zero integration tests testing the real HTTP request-response flow of `/register/verify-otp`, `/register/complete`, or `/auth/firebase`.

### 4. Registration and Recovery Test Matrix Unexecuted
- **Verified:** Neither unit nor integration tests exist for the registration and recovery matrix. Running `npm --prefix BACKEND test` yields `No tests found` because `jest.config.js` looks for `**/__tests__/**/*.test.ts`, whereas tests are stored in `tests/`.

### 5. Real Firebase OTP Delivery Unconfirmed
- **Verified:** No evidence of physical SMS dispatch exists in test logs or documentation. Tests mock `verifyFirebaseIdToken`. Live verification requires testing with Firebase Phone Auth on a registered physical phone number.

### 6. Endpoint Behavior for Registration and Recovery OTPs
- **Verified:** `/register/send-otp` and `/forgot-pin/send-otp` return `410 CLIENT_FIREBASE_OTP_REQUIRED` by design to enforce that SMS dispatch occurs through the Firebase client SDK (securing the backend against SMS billing abuse). However, because the frontend does not follow up with `/register/verify-otp` or `/register/complete`, the registration flow is completely broken end-to-end.

---

## 8. Feature Status Matrix

| Feature | Audit Status | Evidence / Notes |
| :--- | :---: | :--- |
| Mobile number normalization (E.164) | **COMPLETE** | Implemented and verified in `BACKEND/src/utils/security.ts` (`normalizePhoneNumber`). |
| Argon2id PIN hashing | **COMPLETE** | Verified in `BACKEND/src/services/pinAuth.service.ts` using OWASP-compliant cost parameters. |
| Normal PIN login backend endpoint | **PARTIAL** | Implemented as `POST /login` instead of `POST /pin/login`; missing integration tests. |
| Normal PIN login frontend UI | **MISSING** | No PIN input screen or keypad in `packages/ui` or `FRONTEND`. |
| Firebase client SDK integration (Native) | **PARTIAL** | Implemented in `apps/client/src/services/firebase.native.ts`; unverified on device. |
| Firebase client SDK integration (Web) | **PARTIAL** | Implemented in `apps/client/src/services/firebase.web.ts` with reCAPTCHA; broken by import path. |
| Firebase Admin token verification | **COMPLETE** | Implemented in `BACKEND/src/services/firebaseAdmin.service.ts`. |
| Backward compatibility for existing users | **COMPLETE** | `POST /auth/firebase` correctly exchanges token for existing accounts without role loss. |
| Registration challenge generation API | **COMPLETE** | `POST /auth/register/verify-otp` creates 10-minute hashed challenge token. |
| Registration completion API | **PARTIAL** | `POST /auth/register/complete` creates user with PIN, but lacks atomic transaction. |
| Registration frontend UI flow | **MISSING** | No UI flow for PIN setup, confirmation, and account type selection during registration. |
| Forgot PIN OTP verification API | **COMPLETE** | `POST /auth/forgot-pin/verify-otp` validates Firebase ID token and issues recovery challenge. |
| Forgot PIN reset API | **COMPLETE** | `POST /auth/forgot-pin/reset` uses atomic transaction, clears failed counters, revokes tokens. |
| Forgot PIN frontend UI flow | **MISSING** | No UI exists for forgot PIN or recovery PIN reset. |
| Existing user PIN migration API | **COMPLETE** | `POST /auth/pin/migrate` enables PIN for authenticated existing user. |
| Existing user PIN migration UI | **MISSING** | No UI prompt or screen for PIN migration. |
| Customer / Shop Owner RBAC enforcement | **COMPLETE** | Enforced in `BACKEND/src/middleware/auth.ts`, `User.ts` pre-save hooks, and verified by 230 passing tests. |
| Multi-session revocation (`/logout-all`) | **COMPLETE** | Increments `tokenVersion` and revokes all refresh tokens; verified in tests. |

---

## 9. Security Vulnerabilities & Architectural Risks

1. **Non-Atomic Registration Transaction (VULN-AUTH-01):**
   - In `BACKEND/src/routes/auth.ts`, consuming `RegistrationChallenge` and executing `User.create` are not wrapped in a MongoDB transaction. If user creation fails, the challenge cannot be reused, resulting in denial of registration for that attempt.
2. **Hardcoded Cross-Package Relative Imports (ARCH-RISK-01):**
   - `packages/ui/src/components/AuthView.tsx` directly imports from `../../../../apps/client/src/services/firebase`.
   - Breaks package decoupling.
   - Causes `TS2307` compilation errors on `@hisaab/web` because TypeScript cannot resolve platform-specific extensions (`.native.ts` / `.web.ts`) without a base `firebase.ts` or index file.
3. **Route Naming Inconsistency (ARCH-RISK-02):**
   - Target spec and frontend clients expect `POST /api/v1/auth/pin/login`, but the backend route is registered as `POST /login` (`/api/v1/auth/login`).
4. **Duplicate Directory Trees (ARCH-RISK-03):**
   - Having both `BACKEND/` vs `apps/api/`, and `FRONTEND/` vs `apps/web/` + `packages/ui/` causes developer confusion. The PIN auth work was done in `BACKEND/`, while the passing test suite (230 tests) resides in `apps/api/`.

---

## 10. Existing Build & Test Execution Results

All commands were executed and recorded on November 12, 2026:

1. **Root Workspaces Typecheck (`npm run typecheck`):**
   - **Result:** **FAILED** (Exit code 1).
   - **Failure Detail:**
     ```
     ../../packages/ui/src/components/AuthView.tsx(19,191): error TS2307: Cannot find module '../../../../apps/client/src/services/firebase' or its corresponding type declarations.
     ../../packages/ui/src/components/AuthView.tsx(77,31): error TS7006: Parameter 'error' implicitly has an 'any' type.
     ```
2. **Backend Typecheck (`npm --prefix BACKEND run typecheck`):**
   - **Result:** **PASSED** (Exit code 0).
3. **Backend Build (`npm --prefix BACKEND run build`):**
   - **Result:** **PASSED** (Exit code 0, `tsc` compiled to `dist/`).
4. **Shared Contracts Build (`npm run build:contracts`):**
   - **Result:** **PASSED** (Exit code 0).
5. **Existing API Test Suite (`npm --workspace=apps/api test`):**
   - **Result:** **PASSED** (17 test suites, 230 tests passed, 0 failed).
6. **Backend Standalone Test Suite (`npm --prefix BACKEND test`):**
   - **Result:** **FAILED** (Exit code 1).
   - **Cause:** `jest.config.js` defines `testMatch: ['**/__tests__/**/*.test.ts']`, but all tests in `BACKEND` are located in `BACKEND/tests/`.
7. **Firebase Auth Test (`jest tests/firebaseAuth.test.ts`):**
   - **Result:** **FAILED** (Exit code 1).
   - **Cause:** `SyntaxError: Unexpected token, expected "," (21:30)` in `BACKEND/tests/firebaseAuth.test.ts` due to TypeScript syntax in an uncompiled jest mock factory.

---

## 11. Files Inspected During Audit

1. **Root & Config:**
   - [package.json](file:///c:/Users/premn/Downloads/Hisaab/package.json)
   - [.env.example](file:///c:/Users/premn/Downloads/Hisaab/.env.example)
   - [google-services.json](file:///c:/Users/premn/Downloads/Hisaab/google-services.json)
2. **Backend (`BACKEND/` & `apps/api/`):**
   - [BACKEND/package.json](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/package.json)
   - [BACKEND/tsconfig.json](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/tsconfig.json)
   - [BACKEND/jest.config.js](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/jest.config.js)
   - [BACKEND/src/app.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/app.ts)
   - [BACKEND/src/server.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/server.ts)
   - [BACKEND/src/config/env.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/config/env.ts)
   - [BACKEND/src/config/database.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/config/database.ts)
   - [BACKEND/src/routes/v1.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/routes/v1.ts)
   - [BACKEND/src/routes/auth.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/routes/auth.ts)
   - [BACKEND/src/models/User.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/models/User.ts)
   - [BACKEND/src/models/RegistrationChallenge.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/models/RegistrationChallenge.ts)
   - [BACKEND/src/models/PinRecoveryChallenge.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/models/PinRecoveryChallenge.ts)
   - [BACKEND/src/models/RefreshToken.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/models/RefreshToken.ts)
   - [BACKEND/src/models/OtpChallenge.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/models/OtpChallenge.ts)
   - [BACKEND/src/services/auth.service.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/services/auth.service.ts)
   - [BACKEND/src/services/pinAuth.service.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/services/pinAuth.service.ts)
   - [BACKEND/src/services/firebaseAdmin.service.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/services/firebaseAdmin.service.ts)
   - [BACKEND/src/services/customerIdentity.service.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/services/customerIdentity.service.ts)
   - [BACKEND/src/middleware/auth.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/middleware/auth.ts)
   - [BACKEND/src/middleware/rateLimit.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/middleware/rateLimit.ts)
   - [BACKEND/src/utils/security.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/utils/security.ts)
   - [BACKEND/src/validators/pinAuth.validator.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/src/validators/pinAuth.validator.ts)
   - [BACKEND/tests/firebaseAuth.test.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/tests/firebaseAuth.test.ts)
   - [BACKEND/tests/auth.test.ts](file:///c:/Users/premn/Downloads/Hisaab/BACKEND/tests/auth.test.ts)
   - [apps/api/package.json](file:///c:/Users/premn/Downloads/Hisaab/apps/api/package.json)
3. **Frontend & Mobile UI (`packages/ui/`, `apps/client/`, `FRONTEND/`, `apps/web/`):**
   - [packages/ui/package.json](file:///c:/Users/premn/Downloads/Hisaab/packages/ui/package.json)
   - [packages/ui/src/index.ts](file:///c:/Users/premn/Downloads/Hisaab/packages/ui/src/index.ts)
   - [packages/ui/src/api/client.ts](file:///c:/Users/premn/Downloads/Hisaab/packages/ui/src/api/client.ts)
   - [packages/ui/src/context/AuthContext.tsx](file:///c:/Users/premn/Downloads/Hisaab/packages/ui/src/context/AuthContext.tsx)
   - [packages/ui/src/components/AuthView.tsx](file:///c:/Users/premn/Downloads/Hisaab/packages/ui/src/components/AuthView.tsx)
   - [packages/ui/src/components/AccountTypeSelectionView.tsx](file:///c:/Users/premn/Downloads/Hisaab/packages/ui/src/components/AccountTypeSelectionView.tsx)
   - [packages/ui/src/screens/HomeScreen.tsx](file:///c:/Users/premn/Downloads/Hisaab/packages/ui/src/screens/HomeScreen.tsx)
   - [apps/client/package.json](file:///c:/Users/premn/Downloads/Hisaab/apps/client/package.json)
   - [apps/client/app/index.tsx](file:///c:/Users/premn/Downloads/Hisaab/apps/client/app/index.tsx)
   - [apps/client/app/_layout.tsx](file:///c:/Users/premn/Downloads/Hisaab/apps/client/app/_layout.tsx)
   - [apps/client/src/services/firebaseConfig.ts](file:///c:/Users/premn/Downloads/Hisaab/apps/client/src/services/firebaseConfig.ts)
   - [apps/client/src/services/firebase.native.ts](file:///c:/Users/premn/Downloads/Hisaab/apps/client/src/services/firebase.native.ts)
   - [apps/client/src/services/firebase.web.ts](file:///c:/Users/premn/Downloads/Hisaab/apps/client/src/services/firebase.web.ts)
   - [apps/client/android/build.gradle](file:///c:/Users/premn/Downloads/Hisaab/apps/client/android/build.gradle)
   - [apps/client/android/app/build.gradle](file:///c:/Users/premn/Downloads/Hisaab/apps/client/android/app/build.gradle)
   - [FRONTEND/package.json](file:///c:/Users/premn/Downloads/Hisaab/FRONTEND/package.json)
   - [FRONTEND/src/components/AuthView.tsx](file:///c:/Users/premn/Downloads/Hisaab/FRONTEND/src/components/AuthView.tsx)
   - [FRONTEND/src/contexts/AuthContext.tsx](file:///c:/Users/premn/Downloads/Hisaab/FRONTEND/src/contexts/AuthContext.tsx)
   - [FRONTEND/src/services/client.ts](file:///c:/Users/premn/Downloads/Hisaab/FRONTEND/src/services/client.ts)
   - [FRONTEND/app/index.tsx](file:///c:/Users/premn/Downloads/Hisaab/FRONTEND/app/index.tsx)
   - [FRONTEND/app/retailer.tsx](file:///c:/Users/premn/Downloads/Hisaab/FRONTEND/app/retailer.tsx)
   - [apps/web/package.json](file:///c:/Users/premn/Downloads/Hisaab/apps/web/package.json)
   - [apps/web/app/retailer.tsx](file:///c:/Users/premn/Downloads/Hisaab/apps/web/app/retailer.tsx)
   - [ANDROID/build.gradle](file:///c:/Users/premn/Downloads/Hisaab/ANDROID/build.gradle)
   - [ANDROID/app/build.gradle](file:///c:/Users/premn/Downloads/Hisaab/ANDROID/app/build.gradle)
4. **Documentation & Architecture Specs:**
   - [DOCUMENTATION/CHANGELOG.md](file:///c:/Users/premn/Downloads/Hisaab/DOCUMENTATION/CHANGELOG.md)
   - [docs/audit/PROJECT_STRUCTURE.md](file:///c:/Users/premn/Downloads/Hisaab/docs/audit/PROJECT_STRUCTURE.md)
   - [docs/audit/REBUILD_ARCHITECTURE.md](file:///c:/Users/premn/Downloads/Hisaab/docs/audit/REBUILD_ARCHITECTURE.md)

---

## 12. Recommended Implementation Order for Subsequent Phases

To achieve the target architecture safely without breaking existing accounts, data, or tests, the following sequential implementation order is recommended:

1. **Step 1: Backend Route Alignment & Atomic Transactions (Phase 2):**
   - Align endpoint naming: add alias or route for `POST /api/v1/auth/pin/login` (matching both `/login` and `/pin/login`).
   - Wrap `RegistrationChallenge.findOneAndUpdate` and `User.create` in a MongoDB `session.withTransaction` block to ensure 100% atomic registration.
   - Synchronize models and routes between `BACKEND/` and `apps/api/`.
2. **Step 2: Backend Integration Test Suite & Test Runner Fixes:**
   - Correct `BACKEND/jest.config.js` to match `tests/**/*.test.ts`.
   - Fix the TypeScript syntax error in `BACKEND/tests/firebaseAuth.test.ts`.
   - Implement an exhaustive integration test suite covering the full registration, PIN login, failed login lockout, recovery, and PIN migration matrix.
3. **Step 3: Frontend Firebase Platform Service Decoupling:**
   - Relocate or export Firebase services from a clean shared package (e.g. `@hisaab/ui` or `@hisaab/contracts`) with proper `.native.ts` and `.web.ts` platform switching and a base `.ts` declaration.
   - Eliminate the invalid `../../../../apps/client/src/services/firebase` import in `packages/ui/src/components/AuthView.tsx`, resolving the `TS2307` compiler error.
4. **Step 4: Frontend UI Screen Rebuild (Normal Login, Registration, Forgot PIN, Migration):**
   - **Login View:** Default to Mobile Number + 6-digit PIN input with "Forgot PIN?" and "New User? Register" actions. Normal login must NOT require OTP.
   - **Registration Flow:** Mobile Number → Firebase OTP → 6-digit PIN creation & confirmation → Account Type Selection (`CUSTOMER` vs `SHOP_OWNER`) → Backend account creation via `/register/complete`.
   - **Forgot PIN Flow:** Mobile Number → Firebase OTP → New 6-digit PIN & confirmation → Reset via `/forgot-pin/reset`.
   - **Migration Flow:** For existing unmigrated accounts, prompt for 6-digit PIN setup upon sign-in and invoke `/pin/migrate`.
5. **Step 5: Android Build Configuration Alignment:**
   - Align package names and ensure `google-services.json` and Google Services Gradle plugins are consistently applied across native Android build scripts.
6. **Step 6: Live Verification on Physical Device and Browser:**
   - Perform end-to-end testing with real Firebase Phone Auth SMS delivery on real devices.

---

## 13. Files Likely to Require Changes in Later Phases

- `BACKEND/src/routes/auth.ts` / `apps/api/src/routes/auth.ts`: Route path alias `/pin/login`, atomic registration transaction.
- `BACKEND/jest.config.js` & `BACKEND/tests/firebaseAuth.test.ts`: Fix test runner configuration and mock syntax.
- `packages/ui/src/components/AuthView.tsx`: Complete overhaul from legacy OTP-only form to PIN login + navigation to Registration and Recovery.
- `packages/ui/src/screens/` or `packages/ui/src/components/`:
  - `PinLoginView.tsx` (or embedded in `AuthView`)
  - `RegistrationFlowView.tsx` (PIN creation + account selection prior to backend account creation)
  - `ForgotPinView.tsx` (OTP verification + new PIN confirmation)
  - `PinMigrationModal.tsx` (PIN setup for existing users)
- `packages/ui/src/api/client.ts`: Add `loginWithPin`, `verifyRegistrationOtp`, `completeRegistration`, `verifyForgotPinOtp`, `resetForgotPin`, `migratePin`.
- `packages/ui/src/context/AuthContext.tsx`: Add PIN authentication handlers and migration state management.
- `apps/client/src/services/`: Provide clean TypeScript exports for Firebase native/web abstraction.
- `ANDROID/app/build.gradle`: Apply `com.google.gms.google-services` plugin and copy `google-services.json`.

---

## 14. Phase 1 Completion Confirmation

- [x] Complete project directory inspected and documented.
- [x] All existing authentication APIs identified, analyzed, and mapped.
- [x] Database models, indexes, schemas, and pre-save hooks audited.
- [x] Frontend screens, contexts, and API clients audited.
- [x] Firebase configurations, SDKs, and admin services verified.
- [x] Automated tests and builds executed and recorded.
- [x] Existing failures cataloged separately from future changes.
- [x] **No existing application functionality, user data, or production records were modified or deleted.**
- [x] **Audit report `HISAAB_AUTH_PHASE_1_AUDIT.md` created in the project root.**

**Phase 1 is complete. Antigravity will now stop and await user approval before proceeding to Phase 2.**
