# Hisaab — Phase 3.3.2 Android validation and build

**Date:** 2026-11-24  
**Production status:** **NOT PRODUCTION READY**  
**Deployed:** No. Atlas was not changed. Google Play was not used. Other websites were not touched.

---

## 1. Biometric code audit

The Expo app loads UI from `@hisaab/ui` (`packages/ui`), not from the duplicate files under `FRONTEND/src`. The audit and the fix are in `packages/ui/src/security`.

| Check | Result |
|---|---|
| `expo-local-authentication` | Used in `deviceAuth.ts` for fingerprint, face, and device PIN/pattern/password. |
| `expo-secure-store` | Used in `appLockStorage.ts`. It stores lock preferences and a refresh token. It does not store a PIN. |
| Enable / disable | First launch can offer biometric unlock. Logout and “Use PIN login” delete the protected refresh token. |
| New server session | Unlock does not call PIN login or registration. It cannot create an account session by itself. |
| Server check before the ledger is shown | **Fixed in this pass.** After the phone accepts fingerprint, face, or device PIN, the app calls the existing profile refresh. If the server session is gone, the lock ends and the person must use the PIN. While the lock is up, the dashboard is not mounted. |
| Cancelled or failed biometrics | The lock stays up. Failure does not open the account. |
| Logout | This device and logout-all both delete the protected refresh token for that user. |
| Web | Biometrics stay off. PIN login is unchanged. |

`expo-secure-store` on this project is `14.0.1`. Expo SDK 58 expects `~58.0.3`. That package was not upgraded in this pass, because a major SecureStore jump needs a separate compatibility check. The `requireAuthentication` option used here exists on the installed 14.x package.

---

## 2. Android build result

**FAILED.** No APK was produced.

| Item | Value |
|---|---|
| Expo SDK | 58 (`expo` 58.0.23; doctor expects 58.0.26) |
| React Native | 0.88.0 (doctor expects 0.88.1) |
| Package id | `com.hisaab` |
| Version | `1.0.0` (versionCode 1) |
| EAS | `apps/client/eas.json` exists. It was not used. No Play upload. |
| Native project | `npx expo prebuild --platform android` created `FRONTEND/android`. |
| Gradle | `assembleDebug` could not download Gradle 9.4.1. The connection timed out after 10 seconds. |
| Java | OpenJDK 21 |
| Android SDK | Present at the local Android SDK path |

---

## 3. APK location

No APK file. The expected path after a successful debug build would be:

`FRONTEND/android/app/build/outputs/apk/debug/app-debug.apk`

---

## 4. Installation instructions

A phone is connected by USB. `adb devices` shows `10BE8B22PZ000CS` as `device`. The APK was **not** installed. No on-device test was run.

When a debug APK exists, install it from the `FRONTEND/android` folder with:

```text
adb -s 10BE8B22PZ000CS install -r app\app\build\outputs\apk\debug\app-debug.apk
```

On the phone, allow install from this computer if Android asks. This build is for internal testing only. Do not upload it to Google Play.

---

## 5. TypeScript results

**FAILED** (existing monorepo layout).

`npx tsc --project tsconfig.json` in `FRONTEND` follows `@hisaab/ui` into `packages/ui`. That package does not have its own `node_modules`, so TypeScript reports missing `react`, `react-native`, and `@hisaab/contracts` from that folder. Dependencies were not force-installed and Expo was not upgraded.

---

## 6. Frontend test results

**NOT TESTED.**

`FRONTEND/package.json` has no test script and no ESLint script. `packages/ui/src/security/appLockPolicy.test.ts` exists, and this pass did not execute it.

---

## 7. Production web build results

**NOT TESTED** this pass. Time was spent on the Android prebuild and the failed Gradle download.

---

## 8. Android permissions

`app.json` now lists `USE_BIOMETRIC` and `USE_FINGERPRINT` for `com.hisaab`. The local-authentication config plugin also adds those Android permissions and the iOS Face ID message. The generated native project was created. The APK that would contain them was not built.

---

## 9. Device testing checklist

Mark each row only after a person does it on the phone. This report does **not** mark any row passed.

| # | Step | Result |
|---|---|---|
| 1 | Fresh install of the debug APK | Not run |
| 2 | Register with a mobile number | Not run |
| 3 | Sign in with PIN | Not run |
| 4 | Turn on fingerprint unlock | Not run |
| 5 | Close the app | Not run |
| 6 | Open the app | Not run |
| 7 | Unlock with a correct fingerprint | Not run |
| 8 | Cancel the fingerprint prompt | Not run |
| 9 | Use an unrecognized fingerprint | Not run |
| 10 | Choose PIN login instead | Not run |
| 11 | Open the app after the server session has expired | Not run |
| 12 | Log out | Not run |
| 13 | Open the app after logout | Not run |
| 14 | Turn biometric unlock off | Not run |

Template for the tester:

```text
Step:
What you did:
What you saw:
Pass or fail:
```

---

## 10. Outstanding bugs

1. No APK, because Gradle could not be downloaded.
2. TypeScript check fails until `packages/ui` can see the same React and React Native versions the Expo app uses.
3. `expo-secure-store` 14.0.1 does not match the SDK 58 expected line. Not upgraded here.
4. Expo doctor also reported a Metro `disableHierarchicalLookup` override and a missing `.gitignore` entry for `.expo/`.
5. Real fingerprint, face, cancel, wrong finger, expiry, and logout were not executed on the connected phone.
6. `FRONTEND/src` still contains an earlier biometric copy. The running app uses `packages/ui`.

---

## 11. Production readiness

**NOT PRODUCTION READY.**

Backend deployment, Atlas changes, and Play Store publishing remain out of scope. Phase 3.4 stays blocked.
