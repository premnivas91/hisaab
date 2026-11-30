# HISAAB — PHASE 3.4.1
## Release APK Physical Device Crash Investigation Report

**Date:** 2026-11-25  
**Target Device:** vivo I2305 (Android 16, Serial: `10BE8B22PZ000CS`)  
**Application:** `com.hisaab` (Version `1.0.0`, `versionCode=1`, Expo SDK `~58.0.17`, React Native `0.88.0`)  

---

### 1. Device Verification
- **Command:** `adb devices -l`
- **Output:** `10BE8B22PZ000CS        device product:I2305i model:I2305 device:I2305 transport_id:1`
- **Status:** **PASS**

### 2. Complete Crash Diagnosis
- Cleared logcat (`adb -s 10BE8B22PZ000CS logcat -c`) and launched `com.hisaab` via `monkey`.
- The app initialized `SoLoader`, `ExpoModulesCore` (`AppContext was initialized`), and `ReactNativeJS` (`Running "main"`).
- Immediately after `Running "main"`, `BridgelessReact` threw a fatal `JavascriptException` on `mqt_v_native`:
  `Error: Native module NativeRNFBTurboApp is not registered.`
- **Status:** **PASS** (Crash reproduced and captured)

### 3. Sanitized Log Evidence
```text
11-25 12:14:49.760 I/ExpoModulesCore( 6630): ✅ AppContext was initialized
11-25 12:14:49.898 I/ReactNativeJS( 6630): Running "main"
11-25 12:14:49.910 E/ReactNativeJS( 6630): [Error: Native module NativeRNFBTurboApp is not registered.]
11-25 12:14:49.917 W/unknown:BridgelessReact( 6630): ReactHost{0}.handleHostException(message = "Error: Native module NativeRNFBTurboApp is not registered., stack:
11-25 12:14:49.917 E/AndroidRuntime( 6630): FATAL EXCEPTION: mqt_v_native
11-25 12:14:49.917 E/AndroidRuntime( 6630): Process: com.hisaab, PID: 6630
11-25 12:14:49.917 E/AndroidRuntime( 6630): com.facebook.react.common.JavascriptException: Error: Native module NativeRNFBTurboApp is not registered., stack:
11-25 12:14:49.917 E/AndroidRuntime( 6630): getReactNativeModule@1:1261093
```

### 4. Confirmed Root Cause
- `FRONTEND/package.json` uses the JS `firebase` SDK (`^13.4.0`) and does **not** depend on `@react-native-firebase/app`, so `@react-native-firebase/app` is not autolinked into `FRONTEND/android`.
- However, `@react-native-firebase/app` exists in the monorepo root `node_modules/` (`node_modules/@react-native-firebase/app`), which is included in `FRONTEND/metro.config.js` via `nodeModulesPaths`.
- `FRONTEND/metro.config.js` only stubbed `@react-native-firebase/*` with `{ type: 'empty' }` when `platform === 'web'`, allowing Metro to bundle `@react-native-firebase/*` into the Android `index.android.bundle` without its native TurboModule (`NativeRNFBTurboApp`) being registered in the APK.

### 5. Files Modified
- `FRONTEND/metro.config.js`

### 6. Exact Fix
Updated `FRONTEND/metro.config.js` (lines 55–60) to return `{ type: 'empty' }` for `@react-native-firebase` and `@react-native-firebase/*` on all platforms (removing the `platform === 'web' &&` restriction):
```javascript
  // Prevent unlinked @react-native-firebase modules from breaking bundling
  if (moduleName.startsWith('@react-native-firebase/') || moduleName === '@react-native-firebase') {
    return {
      type: 'empty',
    };
  }
```

### 7. TypeScript and Test Results
| Check | Status | Notes |
| --- | --- | --- |
| `cd FRONTEND; npm run typecheck` | **PASS** | `tsc --noEmit` exited with code `0` |
| `aapt2 dump badging` | **PASS** | `package: name='com.hisaab' versionCode='1' versionName='1.0.0'` |
| `apksigner verify` | **PASS** | Valid v2 signature |
| `assets/index.android.bundle` in APK | **PASS** | `3,092,616` bytes |
| Physical device launch of new APK | **NOT RUN** | Stopped before install, awaiting approval |

### 8. Release APK Build Result
- **Command:** `cd FRONTEND/android; .\gradlew.bat assembleRelease`
- **Result:** **PASS** (`BUILD SUCCESSFUL in 2m 18s`)

### 9. APK Path and Size
- **Path:** `FRONTEND/android/app/build/outputs/apk/release/app-release.apk`
- **Size:** `95,026,881` bytes (~90.62 MB)

### 10. Remaining Issues
- Corrected release APK has not yet been installed or launched on the vivo I2305 (`10BE8B22PZ000CS`).

### 11. Installation Command Requiring Approval
```powershell
adb -s 10BE8B22PZ000CS install -r "FRONTEND/android/app/build/outputs/apk/release/app-release.apk"
```
*(Stopped here without installing, awaiting your approval.)*
