# Hisaab iOS Application (Native Foundation)

**Bundle Identifier:** `com.hisaab.app`  
**Minimum Target:** iOS 15.1  
**Architecture:** React Native 0.88 / Expo 58 with Hermes Engine  
**Implementation Status:** Foundation Scaffold & Prebuild Configuration Configured  

---

## 1. Implementation Status & Audit Notes

In accordance with the production audit rules:
- Prior to restructuring, the repository contained the complete cross-platform React Native / Expo client codebase (`apps/client`) and native Android Gradle project, but no pre-generated native Xcode workspace existed in the root.
- An independent `iOS/` directory foundation has been scaffolded here, providing the Apple Privacy Manifest (`PrivacyInfo.xcprivacy`), `Info.plist`, `Podfile`, and Xcode project foundation.
- Building native iOS binaries requires a macOS runner with Xcode 15+ and CocoaPods installed.
- **Security Validation Status:** In compliance with audit guidelines, iOS native binary security validation cannot be claimed without a native macOS build agent. The configuration has been hardened to require App Transport Security (`NSAllowsArbitraryLoads: false`), secure Keychain token storage via `expo-secure-store`, and explicit Privacy Manifest declarations.

---

## 2. Security Configurations
1. **App Transport Security (ATS):**
   - Cleartext HTTP traffic is disabled (`NSAllowsArbitraryLoads = false`).
   - All network connections require TLS 1.3 or 1.2 with secure cipher suites.
2. **Apple Privacy Manifest (`PrivacyInfo.xcprivacy`):**
   - Strictly conforms to Apple's May 2024 privacy mandate.
   - Declares access reasons for `UserDefaults` (`CA92.1`).
   - Declares phone number collection for core ledger and user identity functionality without cross-app ad tracking (`NSPrivacyTracking: false`).
3. **Keychain-Backed Secure Storage:**
   - User credentials, session tokens, and refresh tokens are stored in the iOS Keychain via `expo-secure-store` with `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`.

---

## 3. macOS Build Instructions

### Option A: Cloud Build via EAS (Recommended for non-macOS workstations)
```bash
# From workspace root
cd apps/client
npx eas-cli build --platform ios --profile production
```

### Option B: Local Fastlane / Xcode Build (macOS Host Required)
```bash
# 1. Install CocoaPods dependencies
cd iOS
pod install

# 2. Open Xcode Workspace
open Hisaab.xcworkspace

# 3. Archive and distribute to App Store Connect / TestFlight
xcodebuild -workspace Hisaab.xcworkspace -scheme Hisaab -configuration Release archive -archivePath build/Hisaab.xcarchive
```
