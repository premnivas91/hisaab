# HISAAB — PHASE 3.3.7
## Standalone Android Bundle Fix & Release APK Verification Report

**Date:** 2026-11-25  
**Target Device:** vivo I2305 (Android 16, Serial: `10BE8B22PZ000CS`)  
**Application:** `com.hisaab` (Version `1.0.0`, Expo SDK `~58.0.17`, React Native `0.88.0`)  

---

### 1. Confirmed Root Cause
- **Status:** PASS (Root cause identified)
- The previously installed APK on the vivo I2305 was a Metro-dependent debug build (or built prior to `debuggableVariants = []` being set in `FRONTEND/android/app/build.gradle`) without `assets/index.android.bundle` packaged inside the APK.
- Inspection of `FRONTEND/android/app/build.gradle` showed `debuggableVariants = []` is already configured, and `release` buildType is configured with `signingConfig signingConfigs.debug` (for local QA/internal signing). No `app-release.apk` existed in `FRONTEND/android/app/build/outputs/` prior to this run.

### 2. Why the Previous APK Required Metro
- In React Native / Expo Android builds, `debuggableVariants` defaults to `['debug']`, which skips JS bundle generation (`export:embed`) and sets `BuildConfig.DEBUG = true`, causing the app to attempt connecting to a Metro bundler (`localhost:8081`) on startup.
- When `index.android.bundle` is missing from `assets/` in the APK and no Metro server is reachable, React Native throws:
  `"Unable to load script. Make sure you're running Metro or that your bundle index.android.bundle is packaged correctly for release."`

### 3. Files Changed
- **None.** Existing configuration in `FRONTEND/android/app/build.gradle`, `FRONTEND/android/gradle.properties`, `FRONTEND/app.json`, `FRONTEND/package.json`, and `FRONTEND/metro.config.js` already had `debuggableVariants = []`, `bundleCommand = "export:embed"`, `applicationId 'com.hisaab'`, `versionName "1.0.0"`, and `hermesEnabled=true`.

### 4. Build Configuration Changes
- **None required.** Verified that:
  - `FRONTEND/android/app/build.gradle` has `debuggableVariants = []`, `cliFile` pointing to `@expo/cli`, `bundleCommand = "export:embed"`, and `release` signing configured with `signingConfigs.debug` (no production keystore exposed or created).
  - `FRONTEND/package.json` has `"main": "expo-router/entry"`.
  - `FRONTEND/app.json` has `"package": "com.hisaab"` and `"version": "1.0.0"`.

### 5. APK Build Command and Result
- **Command:** `cd FRONTEND/android; .\gradlew.bat assembleRelease`
- **Result:** **PASS** (`BUILD SUCCESSFUL in 45m 21s`, 598 actionable tasks: 542 executed, 56 up-to-date).

### 6. APK Path and Size
- **Path:** `FRONTEND/android/app/build/outputs/apk/release/app-release.apk`
- **Size:** `95,145,493` bytes (~90.74 MB)
- **Status:** **PASS**

### 7. Verification of `index.android.bundle`
- Inspected `app-release.apk` archive entries directly:
  - `assets/index.android.bundle` — **3,211,228 bytes** (present inside APK).
- **Status:** **PASS**

### 8. Asset Verification
- Inspected `assets/` entries inside `app-release.apk`:
  - `assets/index.android.bundle` (3,211,228 bytes)
  - `assets/app.config` (688 bytes)
  - `assets/dexopt/baseline.prof` (2,334 bytes)
  - `assets/dexopt/baseline.profm` (349 bytes)
- **Status:** **PASS**

### 9. Package ID and Version Verification
- Verified via `aapt2 dump badging`:
  - `package: name='com.hisaab' versionCode='1' versionName='1.0.0' platformBuildVersionName='17' platformBuildVersionCode='37' compileSdkVersion='37' compileSdkVersionCodename='17'`
- **Status:** **PASS**

### 10. Tests Performed
| Check | Status | Notes |
| --- | --- | --- |
| Release APK build (`assembleRelease`) | **PASS** | Built cleanly with Gradle |
| APK existence & non-zero size | **PASS** | 95,145,493 bytes |
| `assets/index.android.bundle` in APK | **PASS** | 3,211,228 bytes |
| `assets/app.config` & dexopt assets | **PASS** | Present in APK |
| Package ID & version (`aapt2`) | **PASS** | `com.hisaab`, `1.0.0` |
| Emulator / device launch test | **NOT RUN** | Per instructions, did not install on vivo I2305 |

### 11. Remaining Issues
- **Release Signing:** `FRONTEND/android/app/build.gradle` currently signs `release` builds with `signingConfigs.debug`. This is suitable for internal QA / sideloading on the vivo I2305, but a production release keystore will be required before any Play Store distribution.
- **Physical Device Launch:** Not yet tested on the vivo I2305 (`10BE8B22PZ000CS`), awaiting user approval to install.

### 12. Exact Installation Command for vivo I2305 (For Approval)
```powershell
adb -s 10BE8B22PZ000CS install -r "FRONTEND/android/app/build/outputs/apk/release/app-release.apk"
```
*(Stopped here as requested. Ready to install upon your approval.)*
