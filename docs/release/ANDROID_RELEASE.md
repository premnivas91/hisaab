# Hisaab Phase 10 — Android Production Release Runbook

## 1. Overview & Identification

- **Application Name**: Hisaab (حساب)
- **Package Name (Application ID)**: `com.hisaab.app`
- **Build Output**: Android App Bundle (`.aab`) required by Google Play Console.
- **Expo Framework**: Expo SDK 52 with React Native 0.76.

---

## 2. Release Signing & Keystore Management

### 2.1 Generate Release Keystore (Store Securely)
> [!CAUTION]
> Never commit `.keystore` or `.jks` files or their passwords to version control. Store backups in a secure password vault / cloud secrets manager.

```bash
keytool -genkeypair -v -keystore hisaab-release.keystore -alias hisaab-release-key -keyalg RSA -keysize 2048 -validity 10000 -storetype JKS
```
Record the following safely:
- Keystore file: `hisaab-release.keystore`
- Keystore password
- Key alias: `hisaab-release-key`
- Key password

### 2.2 Configure Expo Application Services (EAS Build)
In `apps/client/eas.json`:
```json
{
  "cli": {
    "version": ">= 12.0.0"
  },
  "build": {
    "production": {
      "android": {
        "buildType": "app-bundle"
      },
      "env": {
        "EXPO_PUBLIC_API_URL": "https://api.hisaab.com"
      }
    }
  },
  "submit": {
    "production": {
      "android": {
        "serviceAccountKeyPath": "./google-play-service-account.json",
        "track": "internal"
      }
    }
  }
}
```

---

## 3. Network Security & Permissions Audit

### 3.1 Network Security Configuration (Cleartext Traffic)
Verify that cleartext (HTTP) traffic is strictly disabled in Android builds:
- Target API level: Android 14 (API level 34).
- Production endpoints must exclusively use `https://api.hisaab.com`.
- No plain `http://` domain exceptions in `network_security_config.xml`.

### 3.2 Permissions Minimalist Audit
Inspect `app.json` Android permissions:
- `android.permission.INTERNET`: Required for API requests.
- `android.permission.ACCESS_NETWORK_STATE`: Required for online/offline synchronization detection.
- `android.permission.POST_NOTIFICATIONS`: Required for Android 13+ transaction alerts and invitation notifications.
- Ensure sensitive permissions (READ_CONTACTS, CAMERA, READ_EXTERNAL_STORAGE) are **NOT** declared unless explicitly backed by a live feature and justified in Google Play declarations.

---

## 4. Build Execution Steps

### Option A: Cloud Build via EAS (Recommended)
```bash
# 1. Login to Expo account
npx eas-cli login

# 2. Trigger Android App Bundle build
cd apps/client
npx eas-cli build --platform android --profile production
```

### Option B: Local Android Prebuild & Gradle Assembly
```bash
cd apps/client

# 1. Generate native android directory
npx expo prebuild --platform android --clean

# 2. Build release bundle
cd android
./gradlew bundleRelease

# Output bundle: android/app/build/outputs/bundle/release/app-release.aab
```

---

## 5. Google Play Console Release Flow

1. **Upload to Internal Testing Track**:
   - Navigate to Google Play Console > Testing > Internal testing.
   - Create new release and upload `app-release.aab`.
   - Distribute to internal QA test ring (devices running Android 10, 11, 12, 13, 14).
2. **Execute Smoke Tests**:
   - Verify OTP delivery and automatic SMS autofill or manual input.
   - Verify balance calculations on slow 3G / simulated flaky network.
   - Verify push notification receipt upon new transaction recording.
3. **Promote to Closed Testing / Production**:
   - Complete Google Play Data Safety form (State clearly: "Financial information collected is linked to user account for app functionality; no data shared with third parties").
