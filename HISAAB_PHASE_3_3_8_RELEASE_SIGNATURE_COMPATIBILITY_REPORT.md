# HISAAB — PHASE 3.3.8
## Release APK Signature & Installation Compatibility Audit

**Date:** 2026-11-25  
**Target Device:** vivo I2305 (Android 16, Serial: `10BE8B22PZ000CS`)  
**APK Audited:** `FRONTEND/android/app/build/outputs/apk/release/app-release.apk`  

---

### 1. Release APK Signature Verification (`apksigner`)
- **Command:** `apksigner.bat verify --verbose --print-certs "FRONTEND/android/app/build/outputs/apk/release/app-release.apk"`
- **Result:** **PASS** (`Verifies`)
- **Schemes:**
  - APK Signature Scheme v1 (JAR): `false`
  - APK Signature Scheme v2: `true`
  - APK Signature Scheme v3 / v3.1 / v3.2 / v4: `false`
  - Number of signers: `1`

### 2. Signing Certificate SHA-256 Fingerprint & Key Type
- **Certificate DN:** `CN=Android Debug, OU=Android, O=Unknown, L=Unknown, ST=Unknown, C=US`
- **SHA-256 Digest:** `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`
- **SHA-1 Digest:** `5e8f16062ea3cd2c4a0d547876baa6f38cabf625`
- **Key Algorithm:** `RSA (2048 bits)`
- **Key Classification:** **Temporary Debug Key** (`FRONTEND/android/app/debug.keystore`, configured via `signingConfigs.debug` in `FRONTEND/android/app/build.gradle`), **not** a production release key.

### 3. Installed `com.hisaab` Inspection on Device `10BE8B22PZ000CS`
- **Command:** `adb -s 10BE8B22PZ000CS shell dumpsys package com.hisaab`
- **Package:** `com.hisaab`
- **Installed Version:** `versionCode=1`, `versionName=1.0.0`
- **SDK:** `minSdk=24`, `targetSdk=36`
- **Flags:** `flags=[ DEBUGGABLE HAS_CODE ALLOW_CLEAR_USER_DATA ALLOW_BACKUP ]`
- **Signing:** `apkSigningVersion=2`, `Signing KeySets: 337`, `signatures:[51ed3f60]`
- **User 0 Status:** `installed=true`, `dataDir=/data/user/0/com.hisaab`

### 4. Package ID, Version & Update Compatibility
- **Package ID Match:** `com.hisaab` == `com.hisaab` (**PASS**)
- **Version Compatibility:** Installed `versionCode=1` (`1.0.0`), new APK `versionCode=1` (`1.0.0`). `adb install -r` supports same-version replacement when signatures match (**PASS**).
- **Signature Compatibility:** Both the installed debug APK and `app-release.apk` are signed with `CN=Android Debug` (`debug.keystore`) using APK Signature Scheme v2 (**PASS**).

### 5. Recommendation
**UPDATE EXISTING INSTALLATION**

The new standalone `app-release.apk` can be installed directly over the existing `com.hisaab` installation on `10BE8B22PZ000CS` using `adb install -r` without uninstalling or clearing app data.

*(Note: For future Play Store or production distribution, a dedicated production release keystore will be required, which will require a fresh install if replacing a debug-signed build.)*

### 6. Command Ready for Approval
```powershell
adb -s 10BE8B22PZ000CS install -r "FRONTEND/android/app/build/outputs/apk/release/app-release.apk"
```
*(Stopped here without installing, awaiting your approval.)*
