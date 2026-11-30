# HISAAB PLATFORM – PRODUCTION READINESS CHECKLIST
**Document ID:** HISAAB-CHK-001  
**Target Launch Date:** Production Cutover  
**Approval Required By:** Engineering Lead & Security Officer  

---

## 1. Security & Authentication Checklist
- [x] **OTP Verification Preserved:** Existing OTP SMS provider workflows, request/verify contracts, and rate limiters unchanged.
- [x] **JWT Secrets Hardened:** `JWT_SECRET` and `JWT_REFRESH_SECRET` validated for minimum 32-character length.
- [x] **Refresh Token Rotation:** Token family tracking and reuse revocation verified.
- [x] **Self-Lockout Shield:** Administrators prevented from suspending or deactivating their own administrative accounts.
- [x] **Secret Scanning:** Repository verified clean with 0 hardcoded private keys or passwords (`npm run security:scan`).
- [x] **Gitignore Hardened:** Production secrets (`.env*`), private keys (`*.pem`, `*.key`), and uploads excluded from source control.

---

## 2. Infrastructure & Database Checklist
- [x] **MongoDB Access Restricted:** Port 27017 bound to VPC private subnet; no public IP access.
- [x] **Database Authentication:** SCRAM-SHA-256 enabled with least-privilege application user credentials.
- [x] **Indexes Enforced:** Unique compound index on `ShopCustomer (shopId, customerId)` and sparse index on `CreditEntry (idempotencyKey)`.
- [x] **Automated Backups:** Daily mongodump script configured with 30-day retention (`scripts/backup-db.sh`).
- [x] **Disaster Recovery Tested:** Restore script (`scripts/restore-db.sh`) verified against test dumps.

---

## 3. Backend API Checklist
- [x] **Correlation Tracking:** `X-Correlation-ID` generated or propagated on 100% of incoming requests and error payloads.
- [x] **Centralized Validation:** Strict schema allowlists enforced for mobile numbers, amounts, dates, and names (`BACKEND/src/validators`).
- [x] **Rate Limiting:** Tiered limiters active for general API, login, admin mutations, ledger mutations, and file uploads.
- [x] **Error Masking:** Stack traces suppressed in production mode; generic error code messages returned.
- [x] **Automated Tests:** 215 / 215 unit and integration tests passing (`npm test`).

---

## 4. Mobile Applications Checklist
- [x] **Android ADB Backup Disabled:** `android:allowBackup="false"` verified in `AndroidManifest.xml`.
- [x] **Android Network Security:** `network_security_config.xml` linked and prohibiting cleartext HTTP.
- [x] **Keystore Token Storage:** Android Keystore AES-256-GCM encryption verified via `expo-secure-store`.
- [x] **iOS Privacy Manifest:** `PrivacyInfo.xcprivacy` declaring data collection and UserDefaults reasons.
- [x] **iOS App Transport Security:** `NSAllowsArbitraryLoads = false` configured in `Info.plist`.

---

## 5. Frontend Web Checklist
- [x] **Responsive Layouts:** Desktop, tablet, and mobile views tested across Landing, Retailer, Customer, and Admin portals.
- [x] **23-Language Localization:** English plus 22 Eighth Schedule Indian languages verified in i18n dictionaries.
- [x] **Production Web Build:** Single Page Application cleanly compiled and exported (`npm run build:web`).
- [x] **Protected Web Routes:** Client guards prevent unauthorized URL access to `/admin` or `/retailer`.
