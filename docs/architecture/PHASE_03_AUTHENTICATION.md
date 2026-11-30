# Phase 03: Mobile OTP Authentication & Role-Based Access Control

## 1. Overview & Architecture

Phase 03 establishes a verified mobile-number OTP authentication engine and role-based access control (RBAC) across the Hisaab platform:
- **Universal Contract**: Web, Android, and iOS all consume the identical `/api/v1/auth/*` API endpoints.
- **Short-Lived Access Tokens**: Signed JWTs with 15-minute expiration containing `userId`, normalized `mobile`, `roles`, and `tokenVersion`.
- **Rotated Refresh Tokens**: Cryptographically random 40-byte refresh tokens stored exclusively as SHA-256 hashes in MongoDB with family tracking. When token reuse is detected, the entire compromised family is revoked.
- **Immediate Server-Side Session Revocation**: Supported via `tokenVersion` increments upon `POST /api/v1/auth/logout-all`, ensuring that access tokens cannot continue to be used if an account is compromised.
- **Platform-Appropriate Secure Storage**:
  - Native Mobile (Android & iOS): Hardware-backed Keystore / Keychain via `expo-secure-store`.
  - Web: In-memory token state with `HttpOnly`, `SameSite`, and `Secure` cookies.

---

## 2. API Specifications & Request/Response Contracts

### `POST /api/v1/auth/request-otp`
- **Request**:
  ```json
  { "mobile": "9876543210" }
  ```
- **Response** (`200 OK`):
  ```json
  {
    "success": true,
    "data": {
      "mobile": "+919876543210",
      "cooldownSeconds": 60,
      "expiresInSeconds": 300,
      "_devOtp": "123456"
    },
    "message": "Verification code sent successfully."
  }
  ```
- **Error Codes**: `INVALID_MOBILE` (`400`), `OTP_REQUEST_FAILED` (`400`).

---

### `POST /api/v1/auth/verify-otp`
- **Request**:
  ```json
  { "mobile": "9876543210", "otp": "123456" }
  ```
- **Response** (`200 OK`):
  ```json
  {
    "success": true,
    "data": {
      "user": {
        "id": "6717a...",
        "mobile": "+919876543210",
        "name": null,
        "roles": ["CUSTOMER"],
        "status": "ACTIVE",
        "createdAt": "2026-10-22T...",
        "updatedAt": "2026-10-22T..."
      },
      "tokens": {
        "accessToken": "eyJhbGciOi...",
        "refreshToken": "48f17...",
        "expiresIn": 900
      },
      "isNewUser": true
    },
    "message": "Signed in successfully."
  }
  ```
- **Error Codes**: `INVALID_INPUT` (`400`), `VERIFICATION_FAILED` (`400`).

---

### `POST /api/v1/auth/refresh`
- **Request**:
  ```json
  { "refreshToken": "48f17..." }
  ```
  *(Also accepts `refreshToken` via HTTP-only cookie on web).*
- **Response** (`200 OK`): Returns fresh `accessToken`, rotated `refreshToken`, and updated `expiresIn`.
- **Error Codes**: `MISSING_TOKEN` (`400`), `REFRESH_FAILED` (`401`).

---

### `POST /api/v1/auth/logout` & `POST /api/v1/auth/logout-all`
- `logout`: Revokes the submitted refresh token and clears web cookies.
- `logout-all`: Protected route (`authenticate`). Increments `tokenVersion` on user document, immediately invalidating all active JWTs, and revokes all refresh token documents.

---

### `GET /api/v1/auth/me`
- Protected route (`authenticate`).
- Returns the authenticated user's current profile and role assignments.

---

## 3. Database Models

1. **`User`** ([`apps/api/src/models/User.ts`](file:///c:/Users/premn/Downloads/Hisaab/apps/api/src/models/User.ts)):
   - `mobile`: String, unique index, normalized to E.164 (`+91XXXXXXXXXX`).
   - `roles`: `['CUSTOMER']` default; can be assigned `['SHOP_OWNER']` or `['ADMIN']`.
   - `status`: `ACTIVE`, `SUSPENDED`, `INACTIVE`.
   - `tokenVersion`: Number, incremented on global logout.
2. **`OtpChallenge`** ([`apps/api/src/models/OtpChallenge.ts`](file:///c:/Users/premn/Downloads/Hisaab/apps/api/src/models/OtpChallenge.ts)):
   - `mobile`: String, index.
   - `otpHash`: SHA-256 hash (never plaintext).
   - `attempts`: Number (invalidated after 5 failed attempts).
   - `consumed`: Boolean (prevents replay).
   - `expiresAt`: TTL index auto-deleted by MongoDB after 5 minutes.
   - `cooldownUntil`: Date (enforces 60-second resend limit).
3. **`RefreshToken`** ([`apps/api/src/models/RefreshToken.ts`](file:///c:/Users/premn/Downloads/Hisaab/apps/api/src/models/RefreshToken.ts)):
   - `userId`: ObjectId reference to `User`.
   - `tokenHash`: SHA-256 unique index.
   - `familyId`: String, UUID tracking rotation families.
   - `isRevoked`: Boolean.
   - `expiresAt`: TTL index auto-deleted after 7 days.

---

## 4. SMS Provider Configuration

The service uses an abstracted provider interface ([`apps/api/src/services/sms.service.ts`](file:///c:/Users/premn/Downloads/Hisaab/apps/api/src/services/sms.service.ts)):
- **`mock` (Default)**: Used in development and test suites. Logs OTP to console without charging SMS gateways.
- **`fast2sms`**: Configurable via `.env`:
  ```bash
  SMS_PROVIDER=fast2sms
  SMS_API_KEY=your_fast2sms_api_key
  ```
- **Twilio / AWS SNS**: Ready for drop-in implementation by extending `ISmsProvider`.

---

## 5. Automated Test Results

A full test suite ([`apps/api/__tests__/auth.test.ts`](file:///c:/Users/premn/Downloads/Hisaab/apps/api/__tests__/auth.test.ts)) with 12 focused security test cases was executed:
- Phone number validation and normalization.
- OTP request and dev challenge provision.
- 60-second resend cooldown enforcement.
- Incorrect OTP rejection & attempt tracking.
- User creation and atomic dual-role compatibility.
- One-time consumption and replay prevention.
- Refresh token rotation and token reuse detection.
- RBAC role denial (`403 FORBIDDEN`) and role grant.
- Suspended account immediate lockout.
- Global session revocation (`logout-all`).

**All 18 automated tests across both suites passed cleanly:**
```
PASS __tests__/infrastructure.test.ts (6 tests)
PASS __tests__/auth.test.ts (12 tests)
Test Suites: 2 passed, 2 total
Tests:       18 passed, 18 total
```
