# Hisaab Authentication Rebuild – Phase 7 Report
## Canonical PIN Login, Lockout Protection & Session Security

**Document Reference:** `HISAAB_AUTH_PHASE_7_REPORT.md`  
**Date:** 2026-11-12  
**Author:** Google Antigravity Engineering  
**Project:** Hisaab Application (Hitasoft Technology Solutions Pvt Ltd)  
**Status:** COMPLETE AND VERIFIED  
**Previous References:**
- [HISAAB_AUTH_PHASE_1_AUDIT.md](file:///C:/Users/premn/Downloads/Hisaab/HISAAB_AUTH_PHASE_1_AUDIT.md)
- [HISAAB_AUTH_PHASE_2_ARCHITECTURE.md](file:///C:/Users/premn/Downloads/Hisaab/HISAAB_AUTH_PHASE_2_ARCHITECTURE.md)
- [HISAAB_AUTH_PHASE_3_REPORT.md](file:///C:/Users/premn/Downloads/Hisaab/HISAAB_AUTH_PHASE_3_REPORT.md)
- [HISAAB_AUTH_PHASE_4_REPORT.md](file:///C:/Users/premn/Downloads/Hisaab/HISAAB_AUTH_PHASE_4_REPORT.md)
- [HISAAB_AUTH_PHASE_5_REPORT.md](file:///C:/Users/premn/Downloads/Hisaab/HISAAB_AUTH_PHASE_5_REPORT.md)
- [HISAAB_AUTH_PHASE_6_REPORT.md](file:///C:/Users/premn/Downloads/Hisaab/HISAAB_AUTH_PHASE_6_REPORT.md)

---

## 1. Pre-Implementation Recheck

Before implementing Phase 7 changes, an inspection was conducted across login routes, PIN services, session management, and models.

| Component | Status | Findings / Evidence |
|---|---|---|
| Canonical `POST /api/v1/auth/pin/login` | **MISSING** | The canonical endpoint did not exist; only legacy `/api/v1/auth/login` was mounted. |
| Legacy `POST /api/v1/auth/login` | **PARTIAL** | Only accepted `req.body.mobile` (missing `mobileNumber` support); returned generic 401 for locked accounts without retry-after or error codes; did not check `authMigrationStatus` or handle `AUTH_MIGRATION_REQUIRED`. |
| `PinAuthService.verifyLogin` | **PARTIAL** | Included Argon2id verification and basic counter logic, but lacked atomic `$inc` protection against concurrent race conditions, and did not check `authMigrationStatus` (`UNMIGRATED` / `FIREBASE_ONLY`). |
| `User` model PIN fields | **COMPLETE** | `pinHash` (`select: false`), `pinFailedAttempts` (`select: false`), `pinLockedUntil` (`select: false`), and `tokenVersion` present in schema; removed in `toJSON`. |
| RefreshToken model | **COMPLETE** | `tokenHash` (SHA-256), `familyId` (UUID v4), `isRevoked`, `expiresAt` (TTL index). |
| Refresh token rotation (`auth.service.ts`) | **PARTIAL** | Implemented non-atomic `findOne` + `save`, susceptible to race conditions under simultaneous refresh requests from the same client session. |
| Authentication middleware (`auth.ts`) | **COMPLETE** | Validates Bearer/cookie JWT, enforces `user.status === 'ACTIVE'`, and validates `tokenVersion` against the database to instantly reject revoked sessions (`401 SESSION_REVOKED`). |
| Logout endpoints (`/logout`, `/logout-all`) | **COMPLETE** | `/logout` revokes a single refresh token; `/logout-all` increments `tokenVersion` and revokes all refresh token families for the user. |
| Shared contracts (`@hisaab/contracts`) | **PARTIAL** | Missing typed `PinLoginRequest` and `PinLoginResponse` interfaces. |

---

## 2. Files Inspected

- `packages/contracts/src/index.ts`: Contracts and DTOs.
- `BACKEND/src/models/User.ts`: User schema, security projection (`select: false`), `toJSON` transforms, role pre-save hooks.
- `BACKEND/src/models/RefreshToken.ts`: Refresh token schema with family tracking and TTL indexes.
- `BACKEND/src/services/pinAuth.service.ts`: PIN verification, Argon2id hashing, lockout calculations, PIN migration.
- `BACKEND/src/services/auth.service.ts`: Session creation, JWT signing, refresh token rotation with reuse detection, logout handlers.
- `BACKEND/src/validators/pinAuth.validator.ts`: PIN and mobile format validators.
- `BACKEND/src/middleware/auth.ts`: Access token verification and `tokenVersion` revocation enforcement.
- `BACKEND/src/middleware/rateLimit.ts`: In-memory IP/route rate-limiting middleware.
- `BACKEND/src/routes/auth.ts`: Auth router definitions.

---

## 3. Files Changed

1. **`packages/contracts/src/index.ts`**
   - Added and exported `PinLoginRequest` and `PinLoginResponse` interfaces.
   - Built contracts via `npm --prefix packages/contracts run build` (exit 0).

2. **`BACKEND/src/validators/pinAuth.validator.ts`**
   - Updated `validatePinLoginInput` to support both `mobileNumber` and `mobile` request fields.

3. **`BACKEND/src/services/pinAuth.service.ts`**
   - Updated `PinAuthResult` union type to include `{ status: 'AUTH_MIGRATION_REQUIRED'; migrationStatus: 'UNMIGRATED' | 'FIREBASE_ONLY' }`.
   - Refactored `verifyLogin`:
     - Checks `user.authMigrationStatus`: rejects `UNMIGRATED` and `FIREBASE_ONLY` with `AUTH_MIGRATION_REQUIRED`.
     - Checks `!user.pinHash`: rejects with `PIN_NOT_SET`.
     - Bypasses Argon2 computation if `pinLockedUntil > now` (returns `LOCKED` with `retryAfterSeconds` immediately, mitigating CPU-exhaustion DoS).
     - Uses atomic `User.findOneAndUpdate` with `$inc: { pinFailedAttempts: 1 }` to eliminate race conditions under concurrent invalid attempts.
     - Automatically resets `pinFailedAttempts: 0` and clears `pinLockedUntil` upon successful PIN verification.

4. **`BACKEND/src/services/auth.service.ts`**
   - Refactored `rotateRefreshToken`:
     - Replaced non-atomic lookup with atomic `RefreshToken.findOneAndUpdate({ tokenHash, isRevoked: false, expiresAt: { $gt: now } }, { $set: { isRevoked: true } })`.
     - Concurrency guarantee: Exactly one concurrent request can successfully claim and rotate the token.
     - Secondary lookup detects reuse/replay attacks and revokes the entire `familyId` with standardized error code `REFRESH_TOKEN_REUSED`.
     - Standardized error codes: `REFRESH_TOKEN_INVALID`, `REFRESH_TOKEN_EXPIRED`, `REFRESH_TOKEN_REUSED`, `ACCOUNT_SUSPENDED`.

5. **`BACKEND/src/routes/auth.ts`**
   - Extracted shared `handlePinLogin` controller used by both:
     - Canonical route: `POST /api/v1/auth/pin/login`
     - Legacy route: `POST /api/v1/auth/login`
   - Standardized input validation:
     - Missing mobile → `400 INVALID_INPUT`
     - Invalid mobile → `400 INVALID_INPUT`
     - Missing PIN → `400 INVALID_INPUT`
     - Invalid PIN format → `400 INVALID_PIN`
   - Account enumeration defense: Unknown mobile numbers and incorrect PINs return identical `401 INVALID_CREDENTIALS` responses with identical latency characteristics.
   - Standardized status codes:
     - Locked account → `423 ACCOUNT_LOCKED` with `retryAfterSeconds`.
     - Migration required → `403 AUTH_MIGRATION_REQUIRED` with `migrationStatus`.
     - Missing PIN → `403 PIN_NOT_SET`.
     - Inactive user → `401 INVALID_CREDENTIALS`.
     - Success → `200 OK` with user profile and session tokens.
   - Updated `POST /api/v1/auth/refresh` catch block to return HTTP 403 on `REFRESH_TOKEN_REUSED` and 401 on other refresh failures.

6. **`BACKEND/tests/phase7PinLogin.test.ts`**
   - Created comprehensive test suite with 28 tests across 5 test suites.

---

## 4. Canonical PIN Login Behavior

The canonical endpoint `POST /api/v1/auth/pin/login` operates as follows:

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant RL as RateLimiter (15m window)
    participant API as /api/v1/auth/pin/login
    participant DB as MongoDB (User)
    participant Argon as Argon2id Engine
    participant Session as AuthService

    Client->>API: POST /pin/login { mobileNumber, pin }
    API->>RL: Check rate limit
    alt Rate limit exceeded (> 10 req / 15m)
        RL-->>Client: 429 RATE_LIMIT_EXCEEDED
    end
    API->>API: Validate input & normalize to E.164
    API->>DB: findOne({ mobile }).select('+pinHash +pinFailedAttempts +pinLockedUntil')
    alt User not found
        API-->>Client: 401 INVALID_CREDENTIALS (timing safe)
    else authMigrationStatus === 'UNMIGRATED' | 'FIREBASE_ONLY'
        API-->>Client: 403 AUTH_MIGRATION_REQUIRED
    else Account Locked (pinLockedUntil > now)
        API-->>Client: 423 ACCOUNT_LOCKED { retryAfterSeconds }
    else PIN Verification
        API->>Argon: verify(pinHash, pin)
        alt PIN Invalid
            API->>DB: findOneAndUpdate({ _id }, { $inc: { pinFailedAttempts: 1 } })
            alt failedAttempts >= 5
                API->>DB: update({ pinLockedUntil: now + backoff })
                API-->>Client: 423 ACCOUNT_LOCKED { retryAfterSeconds }
            else
                API-->>Client: 401 INVALID_CREDENTIALS
            end
        else PIN Valid
            API->>DB: update({ pinFailedAttempts: 0, pinLockedUntil: null, lastLoginAt: now })
            API->>Session: createSessionForUser(user)
            Session-->>API: { user, tokens }
            API-->>Client: 200 OK { success: true, data: session }
        end
    end
```

---

## 5. Legacy Route Compatibility

- The legacy endpoint `POST /api/v1/auth/login` is preserved and delegates to the exact same `handlePinLogin` controller as `POST /api/v1/auth/pin/login`.
- Both endpoints:
  - Are protected by `pinLoginRateLimit` (10 attempts / 15 minutes).
  - Accept both `mobileNumber` and `mobile` payload parameters.
  - Apply identical Argon2id verification, lockout thresholds, and session generation.
  - Return identical response schemas and HTTP status codes.

---

## 6. Authentication Migration-Status Rules

| Status | Meaning & Lifecycle | PIN Login Permitted? | Firebase Auth Behavior |
|---|---|---|---|
| `PIN_ENABLED` | Normal migrated or newly registered user with configured 6-digit PIN. | **YES** | Permits Firebase session exchange; `migrationRequired: false`. |
| `UNMIGRATED` | Legacy user account with verified mobile number and/or Firebase UID, but no 6-digit PIN. | **NO** (`403 AUTH_MIGRATION_REQUIRED`) | Permits Firebase auth; returns temporary session and `migrationRequired: true`, prompting client to call `POST /api/v1/auth/pin/migrate`. |
| `FIREBASE_ONLY` | Legacy user account linked exclusively via Firebase without an Argon2id PIN configured. | **NO** (`403 AUTH_MIGRATION_REQUIRED`) | Permits Firebase auth; returns temporary session and `migrationRequired: true`. |

---

## 7. PIN Verification Implementation

- **Algorithm:** Argon2id (`argon2.argon2id`).
- **Cryptographic Parameters:**
  - Memory Cost: `19,456 KiB` (~19 MiB, RFC 9106 recommended).
  - Time Cost: `2` iterations.
  - Parallelism: `1` thread.
- **Constant-Time Verification:** Handled natively by the Argon2id C-binding (`argon2.verify`).
- **Format Pre-Validation:** Rejects any input not matching `/^\d{6}$/` prior to Argon2 execution.
- **Zero Exposure:** `pinHash` is configured with `select: false` in the Mongoose schema and is explicitly removed in `toJSON`.

---

## 8. Failed-Attempt & Lockout Policy

- **Threshold:** 5 consecutive failed PIN attempts triggers account lockout.
- **Lockout Durations (Exponential Backoff):**
  - Attempt 5: `30 seconds` (Base: `30,000 ms`)
  - Attempt 6: `60 seconds`
  - Attempt 7: `120 seconds` (2 minutes)
  - Attempt 8: `240 seconds` (4 minutes)
  - Attempt 9: `480 seconds` (8 minutes)
  - Maximum Cap: `24 hours` (`86,400,000 ms`)
- **Auto-Reset:** A successful PIN login immediately clears `pinFailedAttempts` to `0` and removes `pinLockedUntil`.
- **Lockout Expiry:** Once `pinLockedUntil <= now`, the account automatically allows login attempts without manual administrative intervention.
- **Concurrency Safe:** Atomic MongoDB `$inc: { pinFailedAttempts: 1 }` prevents concurrent requests from bypassing the threshold.

---

## 9. Rate-Limiting Policy

- **Route:** `POST /api/v1/auth/pin/login` & `POST /api/v1/auth/login`.
- **Window:** 15 minutes (`15 * 60 * 1000 ms`).
- **Max Requests:** 10 attempts per IP / route key.
- **Rejection Response:** HTTP 429 (`RATE_LIMIT_EXCEEDED`) with `retryAfterSeconds` header and body property.

---

## 10. Session Issuance

Upon successful PIN authentication, the backend issues:
1. **Access Token (JWT):**
   - Expiration: `15 minutes` (`900 seconds`).
   - Payload: `{ userId, mobile, roles, accountType, activeMode, tokenVersion }`.
2. **Refresh Token (Opaque Hex):**
   - Expiration: `7 days`.
   - Stored in MongoDB: Cryptographic SHA-256 hash (`tokenHash`).
   - Family Tracking: UUID v4 `familyId`.
3. **Cookies & Headers:**
   - Both tokens set in HTTP-only, secure, `SameSite: strict` cookies and returned in JSON response body.

---

## 11. Refresh-Token Rotation & Replay Protection

Refresh token rotation is implemented using atomic MongoDB operations:

```mermaid
sequenceDiagram
    autonumber
    actor Client1 as Client (Req 1)
    actor Client2 as Attacker / Replay (Req 2)
    participant API as /api/v1/auth/refresh
    participant DB as MongoDB (RefreshToken)
    participant JWT as AuthService

    Note over Client1,Client2: Both submit same rawRefreshToken simultaneously
    Client1->>API: POST /refresh { refreshToken }
    Client2->>API: POST /refresh { refreshToken }
    API->>DB: findOneAndUpdate({ tokenHash, isRevoked: false, expiresAt: > now }, { isRevoked: true })
    Note over DB: Client 1 wins atomic race
    DB-->>API: Rotated Token (Client 1)
    API->>JWT: issueTokens(user, familyId)
    API-->>Client1: 200 OK { accessToken, newRefreshToken }

    API->>DB: findOneAndUpdate({ tokenHash, isRevoked: false, expiresAt: > now }, { isRevoked: true })
    Note over DB: Client 2 receives null (already revoked)
    API->>DB: findOne({ tokenHash })
    DB-->>API: Token (isRevoked === true)
    Note over API: Replay detected!
    API->>DB: updateMany({ familyId }, { isRevoked: true })
    API-->>Client2: 403 Forbidden { code: 'REFRESH_TOKEN_REUSED' }
```

---

## 12. Multi-Device Behavior

- **Independent Device Sessions:** Logging in from a second device creates a separate refresh token in a new `familyId`. Active sessions on other devices are not invalidated.
- **Single Session Logout (`POST /api/v1/auth/logout`):** Revokes only the refresh token presented in the request. Other device sessions remain valid.
- **Logout All (`POST /api/v1/auth/logout-all`):**
  - Increments `User.tokenVersion` by 1.
  - Revokes all refresh tokens belonging to the user (`{ $set: { isRevoked: true } }`).
  - Active access tokens on all devices fail on their next request with `401 SESSION_REVOKED`.
  - Unrelated users' sessions are completely unaffected.

---

## 13. Role Preservation

- **Customer Invariant:** Handled by Mongoose pre-save hook and auth mapping. Every account retains `CUSTOMER` role.
- **Shop Owner Accounts:** Retain `['CUSTOMER', 'SHOP_OWNER']` and their `primaryShopId` association.
- **Authorization Enforcement:** PIN login never grants elevated roles or modifies `accountType`.

---

## 14. Automated Test Results

### Phase 7 Suite Breakdown (`tests/phase7PinLogin.test.ts`): 28/28 PASSED
- **Suite 1: Canonical & Legacy PIN Login (10 tests)**
  - Valid Customer login via `/pin/login` (200 OK, full session, sensitive fields excluded)
  - Valid Shop Owner login via `/pin/login` (200 OK, roles preserved)
  - Legacy `/login` works identically to `/pin/login`
  - Mobile normalization (10-digit `9876543210` → `+919876543210`)
  - Accepts both `mobileNumber` and `mobile` parameters
  - Rejects missing mobile number (`400 INVALID_INPUT`)
  - Rejects missing PIN (`400 INVALID_INPUT`)
  - Rejects malformed PINs (`400 INVALID_PIN`)
  - Account enumeration defense: Unknown mobile returns indistinguishable `401 INVALID_CREDENTIALS`
  - Incorrect PIN returns `401 INVALID_CREDENTIALS`
- **Suite 2: Migration Status Rules (4 tests)**
  - `UNMIGRATED` user rejected with `403 AUTH_MIGRATION_REQUIRED`
  - `FIREBASE_ONLY` user rejected with `403 AUTH_MIGRATION_REQUIRED`
  - Missing `pinHash` rejected with `403 PIN_NOT_SET`
  - Zero modifications to unmigrated documents during rejected PIN login
- **Suite 3: Failed Attempts & Lockout Protection (5 tests)**
  - Atomic increment of `pinFailedAttempts` on invalid PIN
  - Lockout activates at threshold of 5 failed attempts (`423 ACCOUNT_LOCKED`, 30s base backoff)
  - Active lockout skips Argon2 verification (protects against CPU exhaustion DoS)
  - Lockout expires after duration and successful login clears failed attempts to 0
  - Route rate-limiting returns `429 RATE_LIMIT_EXCEEDED`
- **Suite 4: Session Issuance & Token Security (2 tests)**
  - Issues 15m access token and 7d refresh token (stored as SHA-256 hash)
  - No session created on failed PIN verification
- **Suite 5: Refresh-Token Security, Rotation & Replay Protection (7 tests)**
  - Atomic refresh token rotation in same token family
  - Replay attack detection revokes entire token family (`403 REFRESH_TOKEN_REUSED`)
  - Rejection of expired refresh tokens (`401 REFRESH_TOKEN_EXPIRED`)
  - Rejection of unknown refresh tokens (`401 REFRESH_TOKEN_INVALID`)
  - `tokenVersion` mismatch rejection (`401 SESSION_REVOKED`)
  - Single logout revokes only target session
  - Logout-all increments `tokenVersion` and revokes all user sessions

### Full Authentication Regression Suite
```
Test Suites: 6 passed, 6 total
Tests:       115 passed, 115 total
Snapshots:   0 total
Time:        53.657 s
```
- `phase7PinLogin.test.ts`: **28 passed**
- `phase6ExistingUserMigration.test.ts`: **22 passed**
- `phase5PinRecovery.test.ts`: **20 passed**
- `phase4RegistrationComplete.test.ts`: **17 passed**
- `phase3ChallengeEngine.test.ts`: **22 passed**
- `firebaseAuth.test.ts`: **6 passed**

---

## 15. Build and Typecheck Results

1. **Contracts Package Build:**
   ```bash
   npm --prefix packages/contracts run build
   ```
   **Result:** Exit 0 (Clean compilation, declarations generated).

2. **Backend API Build:**
   ```bash
   npm --prefix BACKEND run build
   ```
   **Result:** Exit 0 (Clean `tsc` compilation).

3. **Monorepo-Wide Typecheck:**
   ```bash
   npm run typecheck --workspaces --if-present
   ```
   **Result:** Exit 0 across all 6 workspaces:
   - `@hisaab/api@1.0.0`: clean
   - `@hisaab/client@1.0.0`: clean
   - `@hisaab/web@1.0.0`: clean
   - `@hisaab/config@1.0.0`: clean
   - `@hisaab/contracts@1.0.0`: clean
   - `@hisaab/ui@1.0.0`: clean

---

## 16. Remaining Issues

There are no blocking defects, unhandled errors, or security vulnerabilities in the Phase 7 backend implementation.

**Forward Guidance for Phase 8 Frontend Integration:**
- Mobile and Web login screens should target the canonical endpoint `POST /api/v1/auth/pin/login`.
- If the endpoint returns `423 ACCOUNT_LOCKED`, the client UI should display a countdown timer using `error.retryAfterSeconds`.
- If the endpoint returns `403 AUTH_MIGRATION_REQUIRED`, the client UI should redirect the user to Firebase OTP PIN setup (`POST /api/v1/auth/pin/migrate`).

---

## 17. Data Integrity Confirmation

It is explicitly confirmed that throughout Phase 7:
- **Zero MongoDB databases or collections were dropped, deleted, or reset.**
- **Zero user records were deleted or modified outside normal login timestamps.**
- **Zero existing PIN hashes were reset or overwritten.**
- **Zero account roles were modified or stripped.**
- **No ledger records, financial transactions, shop profiles, or customer relationships were touched.**

---
*End of Phase 7 Report.*
