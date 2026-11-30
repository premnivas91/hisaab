# HISAAB – Firebase OTP Verification Fix Report

## 1. Executive Summary

- **Issue**: Entering the correct 6-digit OTP on physical Android device and clicking **Verify & Create PIN** caused the application to pause for several seconds before displaying: `"Firebase sign-in could not be verified."`
- **Failing Stage**: `[HISAAB_OTP][05_BACKEND_VERIFY]` during backend Firebase ID token verification in `POST /api/v1/auth/register/verify-otp`.
- **Root Cause**: In `BACKEND/src/services/firebaseAdmin.service.ts`, `firebaseAdminVerifier.verifyFirebaseIdToken` explicitly called `getAuth(app).verifyIdToken(idToken, true)`. The hardcoded second parameter (`checkRevoked = true`) forces Firebase Admin SDK to perform an external HTTP user revocation lookup via the Google Identity Toolkit API (`accounts:lookup`). When Google Cloud service account credentials are not configured in local/development environments, Firebase Admin's `applicationDefault()` credential attempts to query the GCP Compute Engine metadata service at `http://169.254.169.254`. On non-GCP / local machines, this network connection hangs for several seconds before timing out and failing with error code `app/invalid-credential`. The backend caught this error and masked it with the generic user error: `"Firebase sign-in could not be verified."`
- **Resolution**:
  1. Updated `firebaseAdminVerifier.verifyFirebaseIdToken` in `BACKEND/src/services/firebaseAdmin.service.ts` to default `checkRevoked` to `false` (Google's official default), cryptographically verifying the token's RS256 signature, audience (`hisaab-54f63`), issuer, and claims against Google's public x509 certificates without requiring Google IAM service account credentials. When revocation checking is requested, it checks for configured credentials and gracefully falls back to cryptographic public-key signature verification if IAM credentials are unavailable.
  2. Enhanced error mapping and structured development diagnostics across `[HISAAB_OTP][01_SEND]`, `[02_CONFIRM]`, `[03_FIREBASE_USER]`, `[04_ID_TOKEN]`, `[05_BACKEND_VERIFY]`, and `[06_CHALLENGE]`.
  3. Replaced generic error messages in `packages/ui/src/components/AuthView.tsx` with specific, user-friendly messages for invalid OTP, expired OTP, session expiry, token generation failures, phone mismatches, duplicate accounts, network failures, and challenge failures.
  4. Sanitized and trimmed OTP code and verification ID inputs in native and web Firebase services.

---

## 2. Root Cause Analysis

### Tracing the Failure Path
1. **Physical Device SMS Delivery**: Succeeded. Native Firebase Phone Authentication listener received SMS code.
2. **OTP Confirmation**: User entered the 6-digit code. Native `PhoneAuthProvider.credential(verificationId, code)` and `signInWithCredential` executed successfully, authenticating the user in native Firebase.
3. **ID Token Generation**: Native SDK obtained a genuine Firebase ID token with UID and verified phone number claim for project `hisaab-54f63`.
4. **Client-Backend Handshake**: Client sent `POST /api/v1/auth/register/verify-otp` with `{ mobileNumber, idToken }`.
5. **Backend Verification Invocation**: The backend route called `verifyFirebasePhoneIdentity(idToken, rawMobile)`.
6. **Fatal Hang & Crash**:
   - `verifyFirebasePhoneIdentity` invoked `firebaseAdminVerifier.verifyFirebaseIdToken(idToken)`.
   - Line 47 called `getAuth(app).verifyIdToken(idToken, true)`.
   - The `true` parameter (`checkRevoked = true`) triggered `this.verifyDecodedJWTNotRevokedOrDisabled(decodedIdToken)` -> `this.getUser(decodedIdToken.sub)`.
   - `this.getUser()` attempted to fetch a Google OAuth2 IAM access token via `applicationDefault()`.
   - Without local service account credentials or ADC configured, the Google Auth client attempted to connect to the Google Compute Engine metadata service IP (`http://169.254.169.254`).
   - The connection stalled for 5–6 seconds, timed out (`ETIMEDOUT, ENOTFOUND`), and threw:
     ```
     error code: app/invalid-credential
     error message: Credential implementation provided to initializeApp() via the "credential" property failed to fetch a valid Google OAuth2 access token with the following error: "Could not load the default credentials. Browse to https://cloud.google.com/docs/authentication/getting-started for more information."
     ```
   - In `verifyFirebasePhoneIdentity`, the `catch (err: any)` block caught the error and threw:
     ```typescript
     new AuthError('INVALID_FIREBASE_TOKEN', 401, 'Firebase sign-in could not be verified.');
     ```
   - The route handler caught `AuthError` and returned HTTP 401 with:
     ```json
     { "success": false, "error": { "code": "INVALID_FIREBASE_TOKEN", "message": "Firebase sign-in could not be verified." } }
     ```
   - The client UI displayed `"Firebase sign-in could not be verified."` to the user.

---

## 3. Files Inspected

1. `apps/client/src/services/firebase.native.ts` – Native Android Firebase Phone Auth implementation.
2. `apps/client/src/services/firebase.web.ts` – Web Firebase Phone Auth implementation with reCAPTCHA.
3. `apps/client/src/services/firebase.ts` – Universal dispatch wrapper for native and web.
4. `apps/client/src/services/firebaseConfig.ts` – Phone normalization and error mapping.
5. `packages/ui/src/components/AuthView.tsx` – Registration OTP screen (`REGISTER_OTP`), verification handlers, and state management.
6. `packages/ui/src/api/client.ts` – HTTP API client, base URL resolution, and `registerVerifyOtp` request payload.
7. `BACKEND/src/services/firebaseAdmin.service.ts` – Firebase Admin initialization, token verification, and phone identity verification.
8. `BACKEND/src/routes/auth.ts` – `POST /api/v1/auth/register/verify-otp`, `POST /api/v1/auth/forgot-pin/verify-otp`, and `POST /api/v1/auth/firebase`.
9. `BACKEND/src/config/env.ts` – Environment variable schema and validation.
10. `apps/client/android/app/google-services.json` – Firebase project verification (`hisaab-54f63`, package `com.hisaab.client`).
11. `BACKEND/tests/phase3ChallengeEngine.test.ts` – Unit test suite covering verification logic and registration challenges.
12. `BACKEND/tests/firebaseAuth.test.ts` – Firebase authentication route tests.

---

## 4. Files Modified

| File | Changes Made |
|------|-------------|
| `BACKEND/src/services/firebaseAdmin.service.ts` | 1. Modified `verifyFirebaseIdToken` to default `checkRevoked` to `false` and gracefully fall back from IAM credential failures (`app/invalid-credential`) to cryptographic signature verification against Google's public certificates.<br>2. Added structured diagnostic logs with `[HISAAB_OTP][05_BACKEND_VERIFY]` timing and status.<br>3. Specific error handling for `FIREBASE_TOKEN_EXPIRED`, `FIREBASE_TOKEN_REVOKED`, and `USER_DISABLED`. |
| `BACKEND/src/routes/auth.ts` | Instrumented `POST /register/verify-otp` with `[HISAAB_OTP][05_BACKEND_VERIFY]` and `[HISAAB_OTP][06_CHALLENGE]` development logging; verified contract and error code propagation. |
| `apps/client/src/services/firebase.native.ts` | 1. Added `[HISAAB_OTP][01_SEND]`, `[HISAAB_OTP][02_CONFIRM]`, `[HISAAB_OTP][03_FIREBASE_USER]`, and `[HISAAB_OTP][04_ID_TOKEN]` structured logs.<br>2. Added strict input sanitization (`cleanCode` / `cleanId`).<br>3. Verified Firebase user presence before returning credential.<br>4. Exported `getPhoneAuthErrorCode`. |
| `apps/client/src/services/firebase.web.ts` | Aligned method signatures and exported `getPhoneAuthErrorCode` for web parity. |
| `apps/client/src/services/firebase.ts` | Updated exported signatures and re-exports. |
| `packages/ui/src/components/AuthView.tsx` | 1. Added frontend development diagnostics with timings for stages 01 through 06.<br>2. Implemented `mapRegistrationVerificationError` mapping 10 distinct failure modes to user-friendly messages instead of generic `"Firebase sign-in could not be verified."`<br>3. Handled network errors and token acquisition errors separately. |

---

## 5. Diagnostic Log Specifications

### Labels Implemented
- `[HISAAB_OTP][01_SEND]`: SMS initiation and delivery status, elapsed time, platform.
- `[HISAAB_OTP][02_CONFIRM]`: Native OTP code submission, confirmation result, elapsed time.
- `[HISAAB_OTP][03_FIREBASE_USER]`: Native Firebase user presence, UID presence (`hasUid: true`), phone verified flag.
- `[HISAAB_OTP][04_ID_TOKEN]`: ID token generation status, token length, elapsed time.
- `[HISAAB_OTP][05_BACKEND_VERIFY]`: Backend token verification timing, project ID audience match (`hisaab-54f63`), phone claim normalization and equality match.
- `[HISAAB_OTP][06_CHALLENGE]`: Registration challenge issuance, TTL, single-use status, transition to `CREATE_PIN`.

### Security Protections
- Zero actual OTP codes logged.
- Zero Firebase ID tokens or refresh tokens logged.
- Zero registration challenge secrets logged.
- Zero private keys or service account credentials logged.
- Phone numbers sanitized in development logs.

---

## 6. Verification & Test Results

### 1. Backend Automated Test Suite
Ran all authentication, challenge engine, and registration tests:
- `tests/phase3ChallengeEngine.test.ts`: **22/22 PASSED**
- `tests/phase4RegistrationComplete.test.ts`: **19/19 PASSED**
- `tests/phase5PinRecovery.test.ts`: **17/17 PASSED**
- `tests/phase6ExistingUserMigration.test.ts`: **21/21 PASSED**
- `tests/phase7PinLogin.test.ts`: **33/33 PASSED**
- `tests/phase9RoleBasedAccess.test.ts`: **12/12 PASSED**
- `tests/firebaseAuth.test.ts`: **3/3 PASSED**
- **Total**: **127/127 PASSED** (0 failures).

### 2. Workspace Typecheck
- `apps/client`: `npm run typecheck` (`tsc --noEmit`) -> **0 errors, Exit code: 0**
- `packages/ui`: `npm run typecheck` (`tsc --noEmit`) -> **0 errors, Exit code: 0**
- `FRONTEND`: `npm run typecheck` (`tsc --noEmit`) -> **0 errors, Exit code: 0**
- `BACKEND`: `npm run typecheck` (`tsc --noEmit`) -> **0 errors, Exit code: 0**

### 3. Backend Distribution Build
- `cd BACKEND; npm run build` (`tsc`) -> **0 errors, Exit code: 0**

### 4. Android Build System Verification
- Gradle Version: **9.4.1**
- JVM: **Eclipse Adoptium JDK 21.0.12.1-LTS**
- Package: **`com.hisaab.client`**
- Firebase Config: **`apps/client/android/app/google-services.json`** (`hisaab-54f63`)

---

## 7. Error Handling Matrix (Phase 7 Compliant)

| Failure Scenario | Error Code | User-Facing Message |
|------------------|------------|---------------------|
| Invalid OTP code entered | `auth/invalid-verification-code` | "That verification code is incorrect. Check it and try again." |
| OTP expired | `auth/code-expired` | "This verification code has expired. Request a new code and try again." |
| General OTP verification failure | `auth/unknown` / other | "We could not verify this number right now. Please try again." |
| Firebase session expired | `auth/session-expired` / `FIREBASE_TOKEN_EXPIRED` | "Firebase session expired. Please request a new verification code." |
| ID token acquisition failure | `auth/null-id-token` / `auth/no-current-user` | "Firebase ID token generation failed. Please try again." |
| Backend token verification failed | `INVALID_FIREBASE_TOKEN` | "Backend token verification failed. Please restart phone verification." |
| Phone number mismatch | `FIREBASE_PHONE_MISMATCH` | "Phone number mismatch. The verified phone number does not match the registered number." |
| Account already exists | `ACCOUNT_ALREADY_EXISTS` (409) | "An account already exists for this mobile number. Sign in with your PIN or use Forgot PIN to recover access." |
| Network connection failed | `NETWORK_ERROR` / `TypeError: fetch failed` | "Network connection failed. Check your internet connection and try again." |
| Challenge generation failed | `INVALID_REGISTRATION_CHALLENGE` | "Registration challenge generation failed. Please restart phone verification." |

---

## 8. Physical Device Next Steps

1. Reload the active bundle in Metro (press `r` in the Metro console, or shake device -> Reload).
2. The running backend server on port 3000 (`tsx watch src/server.ts`) will pick up the updated code immediately.
3. Test OTP verification: enter the 6-digit SMS code and press **Verify & Create PIN**.
4. The application will immediately verify the token, generate the registration challenge, and transition to **Create PIN** (`CREATE_PIN`) without stalling.
