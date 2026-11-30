# Hisaab Phase 3.8 — Signup audit and fix

Date: 2026-11-26

## 1. Actual failure and root cause

New-user signup depends on Firebase Phone Authentication before `POST /api/v1/auth/register/verify-otp` and `POST /api/v1/auth/register/complete`.

The Expo Android app (`FRONTEND`, package `com.hisaab`) did not include that native stack:

- `FRONTEND/android` had no `google-services.json`.
- The Google Services Gradle plugin was not applied.
- `@react-native-firebase/app` and `@react-native-firebase/auth` were not dependencies of `@hisaab/web`, so they were not autolinked into this APK.
- The project Kotlin compiler was 2.2.0. The Firebase Auth library used by React Native Firebase 27 requires Kotlin metadata 2.4.0.

Phone OTP therefore could not start on the installed Hisaab app. The backend registration route itself was not the failure: local tests still create a customer, hash the PIN with Argon2, assign `CUSTOMER` (shop owners also get `SHOP_OWNER`), and issue a session. New users are not given `SUPER_ADMIN`.

A second bug: Android SMS auto-retrieval called the verify API with `registeredPhone` from React state before that state had updated, so the number sent to the backend could be empty.

Web already uses the Firebase JS SDK and reCAPTCHA. iOS has no `FRONTEND/ios` project and no `GoogleService-Info.plist` in the repo.

## 2. Files changed

- `FRONTEND/package.json` — added `@react-native-firebase/app` and `@react-native-firebase/auth` `^27.1.1`.
- `FRONTEND/app.json` — registered those Expo plugins.
- `FRONTEND/android/build.gradle` — Google Services classpath `4.4.4`.
- `FRONTEND/android/app/build.gradle` — apply `com.google.gms.google-services`.
- `FRONTEND/android/gradle.properties` — `android.kotlinVersion=2.4.0`.
- `FRONTEND/google-services.json` and `FRONTEND/android/app/google-services.json` — copy of the existing client config (project `hisaab-54f63`, includes package `com.hisaab`). No credentials were edited.
- `packages/ui/src/components/AuthView.tsx` — pass the normalized number into auto-verified registration, forgot-PIN, and migration handlers.

No backend, Firebase Admin, PIN hashing, or database code was changed. No production user was created or modified.

## 3. Frontend fixes

Native Android can now initialize React Native Firebase with the existing `com.hisaab` client entry. Auto-verified OTP uses the number from the send request instead of a stale state value. Manual OTP entry is unchanged. After `registerComplete` succeeds, the existing client stores the returned access and refresh tokens, sets the user, and `AppEntry` opens the role dashboard. Native `/` still redirects to `/app`, so a new user is not sent to the marketing page.

## 4. Backend fixes

None. Validation, Firebase ID-token checks, phone matching, challenge expiry, single use, duplicate mobile rejection, Argon2id PIN hashing, and role assignment were already implemented and covered by tests.

## 5. Firebase OTP

- Invalid and missing ID tokens are rejected by existing tests (`tests/firebaseAuth.test.ts`).
- A live OTP send, invalid OTP, expired OTP, and a real Firebase ID token were not exercised. That would create or attempt a production phone identity. Stopped before any live account was created.
- iOS phone auth cannot run here: no Apple project and no `GoogleService-Info.plist`.

## 6. Registration challenge

`tests/phase3ChallengeEngine.test.ts` and `tests/phase4RegistrationComplete.test.ts` passed against local MongoDB `127.0.0.1`, not Atlas. Covered cases include a missing challenge, an invalid PIN, a PIN mismatch, an unknown challenge, a duplicate mobile, challenge reuse, and a successful customer and shop-owner completion that returns a session. One local transaction logged a write-concern timeout and returned `REGISTRATION_COMPLETION_FAILED`; the suite still passed (80 tests across the four files below).

## 7. Database persistence

Successful registration tests created users only in the local test database. PIN values are stored as Argon2 hashes. Production Atlas was not written.

## 8. New-user login

`tests/phase7PinLogin.test.ts` passed on the local test database, including login after PIN setup in that suite. A login with a newly registered production mobile number was not performed.

## 9. Web, Android, and iOS validation

- Frontend `tsc --noEmit`: pass.
- Backend `tsc --noEmit`: pass.
- Jest: `firebaseAuth`, `phase3ChallengeEngine`, `phase4RegistrationComplete`, `phase7PinLogin` — 4 suites, 80 tests, all passed.
- `npx expo export --platform web`: completed (static routes including `/`).
- Android `assembleDebug`: **BUILD SUCCESSFUL** in 15m 26s after the Kotlin 2.4 bump. The first attempt failed on Kotlin metadata 2.4.0 vs compiler 2.2.0.
- APK: `FRONTEND/android/app/build/outputs/apk/debug/app-debug.apk`, 84,389,095 bytes, 26 Nov 2026 5:23 PM.
- Installed with `adb install -r` on Samsung `SM-M127G` (`RZ8R31P5SGD`): Success. Fresh launch shows the login screen (Welcome Back, Security PIN, Forgot PIN, Create an account). No fatal exception. Signup was not submitted on the device.
- iOS build: not available on this Windows machine.

## 10. Remaining blockers

- A complete signup plus PIN login on web, Android, and iOS with a real Firebase SMS code has not been verified. Do that with a test number in the Firebase console, or accept creating one production user, before calling signup fixed end to end.
- iOS still needs `GoogleService-Info.plist` and a native `ios` project before phone auth can run.
- Web phone auth still depends on the Firebase authorized domain and Phone provider already being enabled for `https://hisaab.hitasoft.com`. That console setting was not changed.
