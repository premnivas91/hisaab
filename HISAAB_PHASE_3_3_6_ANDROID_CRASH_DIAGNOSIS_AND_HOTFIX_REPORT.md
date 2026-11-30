# Hisaab — Phase 3.3.6 Android crash diagnosis

**Date:** 2026-11-24  
**Crash fixed on the phone:** **No.** The corrected APK was not produced, so it was not installed.  
**Biometric testing:** Not started.

## 1. Device verification

**PASS**

| Check | Result |
|---|---|
| `adb devices -l` | Only `10BE8B22PZ000CS`, status `device` |
| Model | `I2305` |
| Android | `16` |
| Package | `com.hisaab` is installed |

No other phone was targeted.

## 2. Crash reproduction

**PASS** (same failure twice)

The log buffer was cleared. Application data was not cleared and the app was not uninstalled. `am force-stop` was used only so the next launch was a cold start.

Cold start of `com.hisaab/.MainActivity` dies immediately.

## 3. Sanitized crash log

```text
ReactNative: The packager does not seem to be running as we got an IOException requesting its status: Failed to connect to localhost/127.0.0.1:8081
BridgelessReact: Unable to load script.
Make sure you're running Metro or that your bundle 'index.android.bundle' is packaged correctly for release.
ReactNative: java.lang.RuntimeException: Unable to load script.
    at com.facebook.react.runtime.ReactInstance.loadJSBundleFromAssets
SoLoader: SoLoader initialized: 8
ExpoModulesCore: AppContext was initialized
```

No `UnsatisfiedLinkError`, `ClassNotFoundException`, or Firebase secret appeared in the failure. Environment variable names were loaded. Their values are not copied here.

## 4. Confirmed root cause

The installed debug APK does not contain the JavaScript bundle. React Native debug builds skip bundling and expect Metro on port 8081. Metro was not running, and the phone cannot use the computer’s localhost. The process then destroys the React host. This is a JavaScript-load failure, not a biometric, SecureStore, or Android 16 permission crash.

`expo-local-authentication` 58.0.3 and `expo-secure-store` 58.0.3 are both in the native module list. They are not the first failure.

## 5. Files changed

`FRONTEND/android/app/build.gradle`

## 6. Fix implemented

Inside the `react` block:

```gradle
debuggableVariants = []
```

An empty list tells the React Native Gradle plugin to embed `index.android.bundle` in the debug APK. PIN login, biometric rules, and server session checks were not changed. No secrets were hardcoded.

## 7. Android compatibility

**PASS** for the crash itself. Target SDK is 36, device SDK is 36. SoLoader initialized. The later rebuild did not show an Android 16 API break. Expo SDK 58 and React Native 0.88.0 were not upgraded.

## 8. TypeScript and tests

| Check | Status |
|---|---|
| TypeScript | **NOT RUN** this phase (no TypeScript file changed) |
| Expo doctor | **NOT RUN** |
| Frontend tests | **NOT RUN** (no test script) |
| ESLint | **NOT RUN** (no lint script) |

## 9. Debug APK build

**FAIL**

1. `assembleDebug` with the bundle enabled failed in `:app:processDebugResources` on missing Material color resources after an incremental merge.
2. `clean assembleDebug` then failed in `:app:mergeExtDexDebug` because a Kotlin transform directory under the sandbox Gradle cache did not exist.
3. A retry with the normal user Gradle home died because the Gradle daemon disappeared while native code was compiling.

## 10. Corrected APK

**Not created.** `FRONTEND/android/app/build/outputs/apk/debug/app-debug.apk` is absent. `clean` removed the previous 234 MB file. The copy already installed on the phone is still the old one that crashes.

## 11. Launch after the fix

**NOT RUN.** There is no corrected APK to install, and this phase stops before replacing the installed app.

## 12. Remaining blockers

The JS-bundle setting is in place, but Gradle did not finish a new debug APK. The phone still has the crashing build.

## 13. Installation command for later approval

Do not run this until a new APK exists and you approve it:

```text
adb -s 10BE8B22PZ000CS install -r FRONTEND\android\app\build\outputs\apk\debug\app-debug.apk
```

## Check summary

| Check | Status |
|---|---|
| Device identity | **PASS** |
| Crash reproduced | **PASS** |
| Root cause | **PASS** |
| Code fix written | **PASS** |
| Corrected APK | **FAIL** |
| Launch of corrected build | **NOT RUN** |
| Install | **NOT RUN** |
| Biometric test | **NOT RUN** |
