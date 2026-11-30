# Hisaab Phase 3.9 — Production authentication

Date: 2026-11-26

No application code was changed. No Atlas document was created or modified. PREMNIVAS P's account was not read beyond aggregate counts and was not updated.

## 1. Root cause of ordinary-user login failure

Production Atlas database `hisaab` currently contains **one user**. That user is ACTIVE, `PIN_ENABLED`, has a PIN hash, and carries the roles `CUSTOMER`, `SHOP_OWNER`, and `ADMIN`, with `adminRole` `SUPER_ADMIN`.

That is the retained Super Admin from the approved Phase 2 cleanup. Every other retailer and customer document was deleted in that cleanup. PIN login looks up the mobile number and, when no document exists, returns `401 INVALID_CREDENTIALS`. There is no Super Admin-only gate on `POST /api/v1/auth/pin/login`.

A login for a number that is not that account, sent to `https://hisaab.hitasoft.com/api/v1/auth/pin/login`, returned:

`401` / `INVALID_CREDENTIALS`

The API process is healthy (`GET /api/v1/health` → Hisaab healthy). PM2 `hisaab-api` showed the same `400` for the earlier malformed number and no role-rejection error.

Restoring deleted accounts would mean writing production user records from the pre-delete backup. That was not done.

## 2. PIN login and Firebase OTP are not the same failure

| Flow | Stage that fails | Why |
| --- | --- | --- |
| PREMNIVAS P | Succeeds, as reported | The only remaining ACTIVE user with a PIN |
| Existing retailer | User lookup | No other user documents remain |
| Existing customer | User lookup | No other user documents remain |
| New customer / shop owner | Firebase `accounts:sendVerificationCode` | Phone OTP never gets a verification id, so registration never reaches `/register/complete` |

Argon2 verification, JWT issuance, refresh-token storage, and role routing are not reached for accounts that are no longer in the database.

## 3. Firebase HTTP 400

A controlled call to `identitytoolkit.googleapis.com/v1/accounts:sendVerificationCode`, using the API key already published in the live web bundle and an invalid reCAPTCHA token, returned:

**HTTP 400 — `CAPTCHA_CHECK_FAILED : Recaptcha verification failed - MALFORMED`**

No SMS was sent. A real phone number was not submitted from the browser, because a successful captcha would text that number.

The live site loads the Firebase JS SDK from the deployed bundle `entry-1dd1e29a9afabc783d88233962267b9a.js` (project id present in that bundle; key not recorded here). The console sequence “reCAPTCHA Enterprise failed, falling back to v2” is the SDK’s fallback when Enterprise is not configured for this key. The request still fails if the v2 token is missing or rejected. reCAPTCHA was not disabled.

`/retailer` on the live site renders the existing PIN form (mobile, Security PIN, Forgot PIN, Create an account). OTP is only started from Create an account / Forgot PIN.

## 4. Backend endpoint

`POST /api/v1/auth/pin/login` and legacy `POST /api/v1/auth/login` share one handler:

- Normalizes the mobile number.
- Requires a 6-digit PIN.
- Finds the user by mobile. Missing user → `INVALID_CREDENTIALS`.
- `UNMIGRATED` or `FIREBASE_ONLY` → `403 AUTH_MIGRATION_REQUIRED`.
- No PIN hash → `403 PIN_NOT_SET`.
- Lockout → `423 ACCOUNT_LOCKED`.
- Argon2id verify, then session cookies plus access and refresh tokens.
- Inactive status after a successful PIN check is returned as `INVALID_CREDENTIALS`.

No role check rejects customers or shop owners. New users are not assigned `SUPER_ADMIN`.

## 5. Atlas

Read-only aggregate on production `hisaab.users`:

- total: 1
- status ACTIVE: 1
- `authMigrationStatus` PIN_ENABLED: 1
- PIN hash present: 1
- `adminRole` SUPER_ADMIN: 1
- roles present on that one user: CUSTOMER, SHOP_OWNER, ADMIN

No names, mobiles, PINs, or tokens were printed.

## 6. Frontend session

The live site and the app use `EXPO_PUBLIC_API_URL=https://hisaab.hitasoft.com`. `pinLogin` stores `data.tokens.accessToken` and `data.tokens.refreshToken` when the response includes them. `AuthProvider` restores the profile from those tokens. This path works for the remaining Super Admin account. It cannot restore retailer or customer sessions whose users were deleted; their refresh tokens no longer match a user.

The deployed website bundle is still `entry-1dd1e29…`, not the later local export. That does not change PIN login for missing users.

## 7. Role routing

`AppEntry` sends a signed-in shop owner to the merchant dashboard and a customer-only user to the customer dashboard. Admin tools stay behind the `ADMIN` role. With only the Super Admin left, other dashboards have no account to open. Ordinary registration must not grant `SUPER_ADMIN`. The registration code still assigns `CUSTOMER` or `CUSTOMER` + `SHOP_OWNER` only.

## 8. Files changed

None in the application. Temporary count and Firebase probe scripts were removed. No server file was edited.

## 9. Tests

Production checks above are the verification for this phase. Local Jest from Phase 3.8 was not re-run and is not treated as production PASS.

Not run, because they need a real second account or a real SMS:

- Valid customer PIN login
- Valid retailer PIN login
- Invalid PIN on an existing non-admin account
- Inactive account
- Expired access token and refresh
- Invalid OTP, successful OTP, registration, then PIN login

## 10. Web

`https://hisaab.hitasoft.com/retailer` shows the shop-owner PIN screen. API health is OK. Unknown-number PIN login returns `INVALID_CREDENTIALS`. Signup OTP is blocked at Firebase app verification (`CAPTCHA_CHECK_FAILED` on a token-less probe).

## 11. Android

The debug build on the Samsung phone uses the same production API and the same PIN endpoint. Phone OTP can start only after React Native Firebase and Play Integrity / reCAPTCHA accept the app. A live OTP was not sent. PIN login for any account other than the remaining user fails at user lookup, same as web.

## 12. iOS

No `FRONTEND/ios` project and no `GoogleService-Info.plist`. iOS phone authentication is not claimed to work.

## 13. Required console or server changes

Do these only with approval. They were not applied.

1. **Restore or recreate retailer and customer users.** The pre-delete backup is the source. Creating new production accounts was not approved, so none were created.
2. **Firebase Phone Auth for the web app.** In Firebase Console for this project, confirm Phone sign-in is enabled, `hisaab.hitasoft.com` is an authorized domain, and the Identity Toolkit API key allows that domain. The HTTP 400 above is a captcha rejection, not a Hisaab role check. If the Enterprise warning should go away, configure reCAPTCHA Enterprise for this web key or leave the SDK on the v2 fallback without disabling verification.
3. **iOS.** Add `GoogleService-Info.plist` and generate the native iOS project before any iOS OTP test.

No Play Store upload and no PM2 restart were performed.
