# Hisaab Phase 10 — iOS Production Release Runbook

## 1. Overview & Identification

- **Application Name**: Hisaab (حساب)
- **Bundle Identifier**: `com.hisaab.app`
- **Minimum iOS Version**: iOS 15.1
- **Build Output**: Xcode Archive / Signed `.ipa` package for App Store Connect.

---

## 2. Apple Developer Account & Provisioning

Ensure the following assets exist in developer.apple.com:
- **App ID**: `com.hisaab.app` with Associated Domains and Push Notifications capabilities enabled.
- **Apple Distribution Certificate**: Active certificate managed via EAS or Apple Developer Portal.
- **App Store Provisioning Profile**: Matching `com.hisaab.app`.
- **App Store Connect App Record**: Created with SKU `hisaab-ios-v1`.

---

## 3. iOS Privacy Manifest & Info.plist Audit

Under Apple's strict review guidelines, apps collecting telemetry or handling user accounts must provide explicit usage strings:

### 3.1 Privacy Manifest (`PrivacyInfo.xcprivacy`)
Declare required reason APIs used by React Native / Expo:
- `NSPrivacyAccessedAPITypeUserDefaults`: For persisting theme and onboarding flags.
- `NSPrivacyAccessedAPITypeDiskSpace`: For disk cache management.
- `NSPrivacyAccessedAPITypeSystemBootTime`: Used internally by React Native animations.

### 3.2 Info.plist Declarations
Ensure that if camera or photo library is accessed for receipts:
```xml
<key>NSCameraUsageDescription</key>
<string>Hisaab requires camera access to attach purchase bills and receipts to transactions.</string>
<key>NSPhotoLibraryUsageDescription</key>
<string>Hisaab requires photo access to attach bill photos from your gallery.</string>
```

---

## 4. Build Execution Steps

### Option A: Cloud Build via EAS (Recommended)
```bash
# 1. Trigger production iOS build
cd apps/client
npx eas-cli build --platform ios --profile production
```
EAS automatically handles certificate signing and generates an IPA ready for TestFlight.

### Option B: Local Fastlane / Xcode Build (macOS host required)
```bash
cd apps/client

# 1. Run Expo prebuild for iOS
npx expo prebuild --platform ios --clean

# 2. Open Xcode workspace
cd ios
open Hisaab.xcworkspace

# 3. Product > Archive > Distribute App > App Store Connect
```

---

## 5. TestFlight & App Store Submission

1. **TestFlight Distribution**:
   - Deliver build to TestFlight Internal Testers.
   - Test on physical devices (iPhone 13, iPhone 14, iPhone 15 Pro, iPhone SE 3rd gen).
2. **Review Apple Reviewer Guidelines**:
   - Provide active Demo Credentials for Apple App Reviewers:
     - Phone: `+919999999999`
     - Test OTP code: provided in Reviewer Notes if SMS gateway bypass is enabled in staging.
   - Provide explanation of Financial features (ledger accounting tool for merchants and customers).
3. **App Privacy Answers (App Store Connect)**:
   - Data Linked to You: Contact Info (Phone Number), Financial Info (Payment & Credit Transactions).
   - Data Used to Track You: None (Hisaab does not track users across third-party apps).
