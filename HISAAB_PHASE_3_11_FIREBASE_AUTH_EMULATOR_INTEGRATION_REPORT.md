# Hisaab Phase 3.11 — Firebase Auth Emulator

Date: 2026-11-26

Overall: **PASS** for local emulator signup and PIN login. Browser reload and Android/iOS device OTP are **BLOCKED**. Production Atlas and the production server were not changed.

## 1. Initial audit

Web phone auth lives in `apps/client/src/services/firebase.web.ts`. It creates one Auth instance and, in production mode, an invisible `RecaptchaVerifier` before `signInWithPhoneNumber`. The backend verifies that ID token in `verifyFirebasePhoneIdentity`: signature, project id, `phone_number` claim, and a match to the requested mobile. Emulator tokens are unsigned. Firebase Admin accepts them only when `FIREBASE_AUTH_EMULATOR_HOST` is set and the Admin app project id is the emulator project. That host is not set in production.

## 2. Emulator setup

From the repo root, with Java installed:

```text
npx firebase-tools emulators:start --only auth --project hisaab-local
```

Or from `BACKEND`: `npm run emulators:auth`.

- Project id: `hisaab-local` (`.firebaserc`, not the production project)
- Auth: `127.0.0.1:9099`
- Emulator UI: `127.0.0.1:4000`
- No real SMS. The emulator records the verification code. `GET http://127.0.0.1:9099/emulator/v1/projects/hisaab-local/verificationCodes` returns it for local tests. A wrong code returns HTTP 400.

The emulator was started and reported ready during this phase.

## 3. Files modified

- `firebase.json`, `.firebaserc` — local Auth emulator only
- `BACKEND/src/config/env.ts` — fail closed on unsafe emulator combinations
- `BACKEND/src/services/firebaseAdmin.service.ts` — emulator Admin app uses project `hisaab-local` and no production certificate
- `BACKEND/package.json` — `emulators:auth`
- `BACKEND/tests/emulatorEnv.test.ts`
- `BACKEND/scripts/emulator-signup-e2e.ts` — local end-to-end script
- `apps/client/src/services/firebaseConfig.ts` — emulator flag
- `apps/client/src/services/firebase.web.ts` — connect only when the flag is on; skip production reCAPTCHA in that mode
- `FRONTEND/.env.development` — local API, emulator flag, host, and project id

`FRONTEND/.env` (production API URL and production Firebase web config) was not changed. No server, Apache, or PM2 file was edited.

## 4. Frontend

`shouldUseFirebaseAuthEmulator()` is true only when `__DEV__` is true and `EXPO_PUBLIC_USE_FIREBASE_AUTH_EMULATOR=true`. The host must be a loopback `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST`. The local project id must be `hisaab-local`. Production bundles have `__DEV__` false, so they keep reCAPTCHA and do not call `connectAuthEmulator`.

## 5. Backend

`USE_FIREBASE_AUTH_EMULATOR=true` is accepted only when all of these hold: not production, `DB_MODE=local`, host `127.0.0.1:9099`, `FIREBASE_PROJECT_ID=hisaab-local`. Otherwise startup throws. `verifyFirebasePhoneIdentity` still checks the token, the phone claim, and the requested number. There is no path that marks a phone verified without that check.

## 6. Environment isolation

End-to-end process env: `DB_MODE=local`, Mongo `127.0.0.1`, database `hisaab_local_emulator`, Firebase project `hisaab-local`, emulator host `127.0.0.1:9099`. The run created 2 users in that local database and then disconnected. Production Atlas was not used.

## 7. Customer end to end

Real emulator ID token, not a mock.

| Step | Result |
| --- | --- |
| Send code and sign in on the emulator | PASS |
| Token for a different mobile | PASS `401 FIREBASE_PHONE_MISMATCH` |
| `POST /register/verify-otp` | PASS `200` |
| `POST /register/complete` customer + PIN | PASS `201` |
| Same challenge again | PASS rejected `409` |
| PIN login | PASS `200` with access token |
| Wrong PIN | PASS `401` |
| `GET /api/v1/shops` as customer | PASS `403` |
| Browser reload session | BLOCKED (API tokens were issued; the browser was not reloaded) |

## 8. Retailer end to end

Separate emulator phone number.

| Step | Result |
| --- | --- |
| Verify + complete shop owner with shop details | PASS `201` |
| Roles | `SHOP_OWNER` present, `ADMIN` absent |
| PIN login | PASS `200` |
| Duplicate customer phone | PASS `409` |

## 9. Negative security tests

| Case | Result |
| --- | --- |
| Wrong emulator OTP | PASS HTTP 400 from the emulator |
| Phone mismatch | PASS `401` |
| Reused challenge / existing account | PASS `409` |
| `NODE_ENV=production` plus emulator flag | PASS startup throws |
| Emulator plus `DB_MODE=atlas` | PASS startup throws |
| Emulator plus production project id `hisaab-54f63` | PASS startup throws |
| Jest `tests/emulatorEnv.test.ts` | PASS |

## 10. Existing tests

`emulatorEnv`, `phase4RegistrationComplete`, `firebaseAuth`: **3 suites, 34 tests, passed.** Registration tests still use local `127.0.0.1` databases and were not weakened.

Backend `tsc --noEmit`: PASS. Frontend `tsc --noEmit`: PASS.

## 11. Web, Android, iOS

- Web API flow against the emulator: PASS.
- Expo web export: PASS. The production bundle contains no `9099` and no emulator host. The string `hisaab-local` appears once inside the dev-only guard. The production API URL in `FRONTEND/.env` was left in place for production export.
- Expo web dev server was not left running, so the on-screen OTP form was not clicked. **BLOCKED** for browser UI.
- Android: a device must use the computer's LAN address, not `127.0.0.1`, for the emulator host (`10.0.2.2` only inside the Android emulator). Not tested. **BLOCKED.**
- iOS: no native project and no `GoogleService-Info.plist`. **BLOCKED.**

## 12. Production preservation

Production Firebase reCAPTCHA and Admin certificate path are unchanged when the emulator flag is off. Production startup refuses the emulator host. No production deploy.

## 13. Remaining blockers

- Click-through web UI and session restore after reload.
- Android and iOS against the emulator.
- Production phone auth still returns `CAPTCHA_CHECK_FAILED` until the Firebase console accepts the site's reCAPTCHA. This phase does not change that.

## 14. Next phase

Use the local emulator and `hisaab_local_emulator` to click through the web signup screens, then point a physical Android device at the computer's LAN emulator host. Do not create production users and do not turn the emulator flag on in production.
