# Hisaab Phase 3.10 — Local signup and authentication validation

Date: 2026-11-26

Overall: **BLOCKED** for full customer/retailer signup. Local PIN registration APIs pass. Live Firebase OTP was not completed. Production Atlas was not contacted.

## 1. Executive summary

Ordinary production logins fail because those users are gone from Atlas, not because PIN login rejects non-admin roles. Locally, registration completion, Argon2id PIN hashing, PIN login, duplicate rejection, and customer vs shop-owner route guards pass against MongoDB on `127.0.0.1`.

The signup step that sends the SMS code is still blocked by Firebase app verification (`CAPTCHA_CHECK_FAILED`). No real SMS was sent. No emulator or Firebase test number is configured in this repo.

## 2. Environment isolation

Sanitized configuration after the local guard:

| Item | Value |
| --- | --- |
| Environment | development |
| Database mode | local |
| Database host | 127.0.0.1 |
| Database name | hisaab_local_test |
| Backend API | http://127.0.0.1:3000 |
| Frontend dev API | http://127.0.0.1:3000 |

`DB_MODE=local` now refuses any URI that is not localhost, and a non-atlas process refuses a `mongodb.net` / `mongodb+srv` URI. Production mode with `DB_MODE=atlas` is unchanged.

`FRONTEND/.env` still has the production API URL so a production web export does not switch to localhost. `FRONTEND/.env.development` overrides it only when Expo runs in development mode.

Local MongoDB port 27017 was open. `hisaab_local_test` had no documents before or after this run. Jest uses its own local databases (`hisaab_test_phase3`, `hisaab_test_phase4`, `hisaab_test_phase7`, `hisaab_test_phase9`). No production host was used.

## 3. Root cause of signup failure

Two layers:

1. **Account missing (production).** Only the Super Admin remains in Atlas. Local tests are the right place to create customers and retailers.
2. **OTP send (web).** `accounts:sendVerificationCode` returns HTTP 400 `CAPTCHA_CHECK_FAILED : Recaptcha verification failed - MALFORMED` when the reCAPTCHA token is missing or invalid. Registration completion never runs without a verified Firebase phone identity. That check was not bypassed.

## 4. Firebase CAPTCHA

| Check | Result |
| --- | --- |
| reCAPTCHA disabled | No |
| Fake OTP success added to production code | No |
| Real SMS | Not sent |
| Firebase Auth test phone numbers in repo | Not configured |
| Auth emulator | Not configured |
| Controlled invalid-token probe (previous phase) | HTTP 400 `CAPTCHA_CHECK_FAILED` / MALFORMED |
| Live browser OTP with a real number | **BLOCKED** |

The web client still builds an invisible `RecaptchaVerifier` and passes it to `signInWithPhoneNumber`. It does not render the widget before that call, because rendering first consumes the token and the next send fails with `auth/invalid-app-credential`. Enterprise fallback to v2 is the Firebase JS SDK, not a Hisaab bypass.

Android native phone auth is linked in the debug project. It was not exercised with a real SMS in this phase. iOS has no native project and no `GoogleService-Info.plist`.

## 5. Files modified

- `BACKEND/src/config/env.ts` — local default database `hisaab_local_test`; refuse Atlas unless `DB_MODE=atlas`.
- `BACKEND/.env` — local-only settings (gitignored). No secrets added.
- `FRONTEND/.env.development` — `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000` for Expo development mode only.

No production server file, Atlas document, or Super Admin role rule was changed.

## 6–9. Scenario results

These registration and login results are **local API tests** that insert a registration challenge and call `/register/complete`. They are not live Firebase OTP.

| Requirement | Result |
| --- | --- |
| New customer registration (API, local Mongo) | PASS |
| New retailer / shop-owner registration (API, local Mongo) | PASS |
| Duplicate mobile | PASS (`409 ACCOUNT_ALREADY_EXISTS`) |
| Invalid mobile on PIN login | PASS (`INVALID_INPUT` / `INVALID_CREDENTIALS`) |
| Invalid Firebase ID token | PASS (`firebaseAuth` suite) |
| Missing / unknown challenge | PASS |
| Expired challenge | PASS |
| Reused challenge | PASS |
| PIN hashed with Argon2id and not returned | PASS |
| Customer PIN login | PASS |
| Retailer PIN login | PASS |
| Incorrect PIN | PASS |
| Unknown mobile number | PASS |
| Customer blocked from shop-owner routes | PASS (`403`) |
| Shop owner keeps customer access and can switch mode | PASS |
| Customer cannot switch to shop-owner mode | PASS |
| Super Admin role assignment in registration | Unchanged; new users get `CUSTOMER` or `CUSTOMER`+`SHOP_OWNER` only |
| Live Firebase OTP send | BLOCKED |
| Invalid OTP on a real Firebase session | BLOCKED |
| Browser signup screens and reload persistence | BLOCKED (no frontend test runner; not driven in a browser this phase) |
| Android OTP | BLOCKED |
| iOS OTP | BLOCKED |

## 10. Backend tests

`npx tsc --noEmit`: PASS.

Jest: `phase3ChallengeEngine`, `phase4RegistrationComplete`, `phase7PinLogin`, `phase9RoleBasedAccess`, `firebaseAuth`.

**5 suites, 92 tests, all passed.** Exit 0. They connect only to `mongodb://127.0.0.1:27017/...`.

## 11. Frontend tests

`npx tsc --noEmit` in `FRONTEND`: PASS.

There is no frontend Jest/component suite, so signup-screen, OTP-button, and session-reload UI tests were not executed. **BLOCKED.**

Web export was not re-run. Development API override does not replace `FRONTEND/.env` for production export.

## 12. Web and Android Firebase

- Web: JS SDK and invisible reCAPTCHA remain. Captcha verification against Google is **BLOCKED** until an authorized domain, API key restriction, or reCAPTCHA key accepts the token. Do not disable captcha.
- Android: native Firebase packages and `google-services.json` are in the debug project from Phase 3.8. OTP start was not retested on device in this phase. **BLOCKED** for a successful code.
- iOS: **BLOCKED** (no native project, no `GoogleService-Info.plist`).

## 13. Production safety

- No SSH, Atlas URI, or production API write in this phase.
- Local guard throws if a non-atlas process is given an Atlas URI.
- `hisaab_local_test` on `127.0.0.1` stayed empty.
- Super Admin login code was not edited.

## 14. Remaining blockers

- Firebase Phone Auth cannot issue a real verification id until reCAPTCHA/app verification succeeds, or a Firebase **test phone number** is added in the console, or the Auth emulator is added for local only.
- No browser or device pass of the signup UI.
- iOS native Firebase is absent.

## 15. Recommended next phase

Stay off production. Either:

1. Add Firebase Auth **test phone numbers** (no real SMS) and run one customer and one retailer signup against the local API, or
2. Add the Firebase Auth emulator for local OTP only, still with `DB_MODE=local`.

Do not restore deleted production users and do not point local Expo development at `https://hisaab.hitasoft.com` while creating test accounts.
