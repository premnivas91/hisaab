# HISAAB PLATFORM – CHANGELOG & MIGRATION HISTORY
All notable changes to the Hisaab platform codebase are documented in this file.

---

## [2.0.0] – 2026-11-06 (Production Security Hardening & Monorepo Restructuring)

### Added
- **Restructured Application Layout:** Established decoupled top-level directories:
  - `FRONTEND/`: Unified web portals (Marketing, Retailer, Customer, Super Admin).
  - `BACKEND/`: Express REST API, financial ledger engine, and controllers.
  - `ANDROID/`: Hardened native Android Gradle container (`com.hisaab.client`).
  - `iOS/`: Scaffolded iOS foundation with Apple Privacy Manifest and `Info.plist`.
  - `DOCUMENTATION/`: Complete 9-part technical, architectural, and security documentation suite.
  - `scripts/`: Production database backup, restore, and automated security scanning utilities.
- **Centralized Input Validators (`BACKEND/src/validators/index.ts`):**
  - Strict Indian mobile phone validator (+91 E.164 normalization).
  - Financial transaction amount validator (₹0.01 to ₹10,000,000 range checks).
  - Transaction date boundary validator (prevents future dates and dates older than 5 years).
  - Safe pagination and MongoDB ObjectId validation helpers.
- **Distributed Request Tracing:**
  - Added `correlationIdMiddleware` injecting `X-Correlation-ID` into every HTTP request and response cycle.
  - Attached correlation IDs to structured API request logs and error responses.
- **Tiered Rate Limiting:**
  - Added general API, authentication, admin mutation, financial ledger, and upload rate limiters.
- **Android Network Security Config:**
  - Added `network_security_config.xml` to forbid cleartext HTTP traffic in release builds.
- **Apple Privacy Manifest:**
  - Added `PrivacyInfo.xcprivacy` compliant with Apple's May 2024 privacy mandate.
- **Automated Security Scanner (`scripts/security-scan.js`):**
  - Scans entire repository for accidental private keys, credentials, and passwords.

### Fixed
- **VULN-001 (Critical):** Set `android:allowBackup="false"` in `AndroidManifest.xml` to eliminate ADB data extraction vulnerabilities.
- **VULN-005 (Medium):** Corrected self-lockout check ordering in `routes/admin.ts` and `admin.service.ts` so administrators cannot suspend or deactivate their own accounts even if a status change reason is omitted.
- **Gitignore Hardening:** Excluded all `.env*` files, private keys, keystores, and uploads from source control.

### Preserved (Strict Constraint)
- **OTP Verification Workflow:** The existing SMS provider implementations (Mock, Fast2SMS, Twilio), verification contracts, and rate limiters were strictly preserved without modification.

---

## [1.5.0] – 2026-11-06 (Super Admin RBAC & Roles Implementation)
- Implemented 4-tier administrative RBAC (`SUPER_ADMIN`, `ADMIN`, `SUPPORT_AGENT`, `AUDITOR`) with 23 atomic permission keys.
- Added `AdminRbacView` component with staff directory, role matrix, and permission modals.
- Hardened user status updates with mandatory documented reasons and last-admin protections.

---

## [1.4.0] – 2026-11-06 (Store-Centric Architecture & Google Analytics 4)
- Restructured Super Admin sidebar to center transaction management within store details.
- Integrated Google Analytics 4 Measurement Protocol configuration and connection testing.
- Removed Google AdMob advertising configuration from the administrative portal UI.

---

## [1.0.0] – Initial Release
- Multi-store digital ledger for Indian merchants.
- Bi-directional credit accounting and customer debt tracking.
- Progressive web application with 23-language Indian localization.
