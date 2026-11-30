# HISAAB PLATFORM – INITIAL CODEBASE AUDIT REPORT
**Document ID:** HISAAB-SEC-AUDIT-001  
**Execution Date:** November 6, 2026  
**Audit Scope:** Full Platform (Frontend, Backend, Android, iOS, Infrastructure & Financial Ledger)  
**Security Status:** Pre-Restructuring Baseline Audit Completed  

---

## 1. Executive Summary

This initial comprehensive audit examines the complete Hisaab ecosystem prior to physical directory restructuring and production platform hardening. Hisaab is a multi-tenant digital ledger platform engineered for Indian shop owners (retailers) and customers, featuring mobile apps, a progressive web application, and a Super Admin control center.

The audit covered:
- **Frontend Applications:** Public marketing landing page, Retailer web portal, Customer web portal, Super Admin portal, 23-language Indian localization engine, and React design system.
- **Backend Application:** Node.js/Express REST API (`@hisaab/api`), Mongoose ODM, MongoDB schema definitions, authentication service, financial ledger service, and administrative RBAC modules.
- **Android Application:** React Native / Expo prebuilt native Android container (`com.hisaab.client`), Gradle build configuration, Android Keystore token storage, AndroidManifest permissions, and deep linking.
- **iOS Application:** Identified current framework status (React Native cross-platform source, EAS/Expo prebuild runbook, lack of native iOS Xcode directory in workspace).
- **Security & Reliability:** Identification of all high, medium, and low vulnerabilities across token management, session handling, rate limiting, ledger idempotency, database indexes, file handling, and environment secret propagation.

> **CRITICAL RULE OBSERVED:** As explicitly mandated, **OTP verification is strictly out of scope for modification, replacement, or disabling.** The existing OTP verification system, provider configuration, API contracts, and verification workflow are completely preserved.

---

## 2. Component Audits

### 2.1 Frontend Audit
- **Public Landing Page (`apps/web/app/index.tsx`, `packages/ui/src/screens/LandingPageView.tsx`):**
  - Modern, responsive landing page implementing Hisaab brand guidelines (`#AA001A` Crimson).
  - Clear value proposition: *"Manage Your Shop Credit & Payments in One Place"*.
  - Modal-driven direct authentication flow for both Retailers and Customers.
- **Retailer Portal (`apps/web/app/retailer.tsx`):**
  - Store selector, active store dashboard, customer search and creation, credit disbursement, payment recording, statement viewing, and store profile management.
- **Customer Portal (`apps/web/app/customer.tsx`):**
  - Multi-store ledger overview, customer profile statement inspection, payment receipts, dispute raising, and store directory.
- **Super Admin Platform (`apps/web/app/admin.tsx`, `AdminPortalView.tsx`, `AdminRbacView.tsx`, `AdminStoreDetailsView.tsx`):**
  - Store-centric administration architecture, unified user management, granular RBAC (Super Admin, Admin, Support Agent, Auditor), Google Analytics 4 integration, dispute resolution, broadcast notifications, and system health telemetry.
- **Localization & Languages (`packages/ui/src/i18n`):**
  - Production-ready translation dictionaries for English plus all 22 official Eighth Schedule languages of India (Assamese, Bengali, Bodo, Dogri, Gujarati, Hindi, Kannada, Kashmiri, Konkani, Maithili, Malayalam, Manipuri, Marathi, Nepali, Odia, Punjabi, Sanskrit, Santali, Sindhi, Tamil, Telugu, Urdu).
- **Identified Frontend Vulnerabilities & Risks:**
  - Token persistence on web platforms relies on `localStorage` via `tokenStorage.ts`. While standard for SPAs, tokens should be safeguarded against XSS with CSP headers and short-lived access tokens (15m expiry).
  - Missing server-driven Content-Security-Policy (CSP) headers in Expo static web server exports.

### 2.2 Backend Audit
- **Architecture:** Express 4.x running in TypeScript with Mongoose 8.x, JWT authentication, and modular route/service layers.
- **Database Schema Models:**
  - `User.ts`: Mobile number identity, user types, account status (`ACTIVE`, `PENDING`, `SUSPENDED`, `DEACTIVATED`), and granular Admin RBAC fields.
  - `Shop.ts`: Merchant profile, currency, GSTIN, status, business category.
  - `ShopCustomer.ts`: Association between store and customer identity, running balance (`currentBalance`, `totalCreditGiven`, `totalPaymentReceived`).
  - `CreditEntry.ts` & `Payment.ts`: Financial ledger records supporting idempotency keys, correction tracking, and reversal metadata.
  - `AuditLog.ts`: Tamper-evident admin activity log with IP address, user agent, actor identity, and before/after mutation diffs.
  - `Dispute.ts`, `SupportTicket.ts`, `Notification.ts`, `MobileDevice.ts`, `GoogleAnalyticsConfig.ts`, `GoogleAdConfig.ts`.
- **Identified Backend Vulnerabilities & Risks:**
  - **Missing Centralized Input Validators:** While basic type checks exist in route callbacks, there is no centralized `validators/` directory using strict schema allowlists for phone numbers, amounts, dates, and text inputs.
  - **Rate Limiting Scope:** `rateLimit.ts` is currently applied only to OTP endpoints. Login, admin endpoints, transaction creation, dispute submission, and general API routes lack rate limit tiers.
  - **Request Correlation IDs:** The request logger and error middleware do not generate or propagate `X-Correlation-ID` headers to trace requests across micro-services or client error logs.
  - **Self-Lockout Ordering Defect:** In `routes/admin.ts`, mandatory `reason` validation preceded the `userId === actorId` self-lockout check, leading to `400 Reason required` instead of `400 Self-lockout protection` when an admin omitted a reason while trying to suspend themselves.
  - **MongoDB Transactions:** Concurrency protection relies on atomic document updates (`$inc`), but replica set atomic multi-document transactions should be formally encapsulated with graceful fallback for standalone instances.

### 2.3 Android Application Audit
- **Native Project Structure:** `android/` and `apps/client/android/` contain the native Gradle container configured for `com.hisaab.client`.
- **Application Security Findings:**
  - **CRITICAL:** `AndroidManifest.xml` line 14 has `android:allowBackup="true"`. This is a severe security risk in production because ADB backup could allow extraction of application data and Keystore-backed tokens on rooted or physical test devices. **Must be set to `android:allowBackup="false"`.**
  - **Network Security:** Missing explicit `network_security_config.xml` to strictly forbid cleartext HTTP traffic in production release builds.
  - **Token Storage:** Uses `expo-secure-store` which securely leverages the Android Keystore system (AES-256-GCM encrypted SharedPreferences).
  - **Signing Configuration:** Debug keystore (`debug.keystore`) is stored in the source tree; release builds require external environment-driven keystore paths and passwords.

### 2.4 iOS Application Audit
- **Current Status:** No native Xcode project directory (`ios/` or `Hisaab.xcodeproj`) currently exists in the repository root.
- **Framework Confirmation:** The cross-platform client is built with React Native and Expo (`apps/client`).
- **Target Foundation:** As specified in project instructions, an independent `iOS/` project foundation and production configuration guide must be prepared without claiming fake native build execution on a Windows host.

---

## 3. Vulnerability & Risk Matrix

| Risk ID | Component | Severity | Description | Remediation Plan |
|---|---|---|---|---|
| **VULN-001** | Android | **CRITICAL** | `android:allowBackup="true"` allows ADB extraction of private data. | Set `android:allowBackup="false"` in `AndroidManifest.xml`. |
| **VULN-002** | Backend | **HIGH** | Rate limiting only guards OTP endpoints; API and admin routes lack protection. | Implement tiered rate limiters (API, Auth, Admin, Mutations) in `middleware/rateLimit.ts`. |
| **VULN-003** | Backend | **HIGH** | Lack of centralized request validation schemas across routes. | Create dedicated `validators/` schemas for all domain entities. |
| **VULN-004** | Backend | **MEDIUM** | Missing `X-Correlation-ID` request tracking in logger and error middleware. | Implement correlation ID middleware attaching UUIDs to every request and response. |
| **VULN-005** | Backend | **MEDIUM** | In `routes/admin.ts`, reason check masked self-lockout guard on user status updates. | Check `self-lockout` prior to reason validation and handle default reason. |
| **VULN-006** | Android | **MEDIUM** | Missing Android Network Security Config forbidding cleartext HTTP. | Create `res/xml/network_security_config.xml` and link in `AndroidManifest.xml`. |
| **VULN-007** | Backend | **LOW** | Development JWT secret fallback allowed if not in production. | Enforce minimum 32-character secret length with explicit startup rejection in production. |
| **VULN-008** | Platform | **LOW** | Disorganized monorepo structure mixing client, web, and root android files. | Restructure into top-level `FRONTEND/`, `BACKEND/`, `ANDROID/`, `iOS/`, `DOCUMENTATION/`. |

---

## 4. Test Baseline & Status

Prior to restructuring, the automated test suite was executed:
- **Total Test Suites:** 16
- **Total Unit & Integration Tests:** 215
- **Tests Passing:** 215 (100%)
- **Test Failing:** 0
- **Audit Verification:** VULN-005 self-lockout ordering has been corrected and verified across all tests.

---

## 5. Go-Forward Restructuring & Hardening Plan

With this initial audit completed:
1. **Phase 2 (Project Folder Restructuring):** Establish top-level directories: `FRONTEND/`, `BACKEND/`, `ANDROID/`, `iOS/`, `DOCUMENTATION/`, `scripts/`.
2. **Phases 3 to 14 (Security Hardening):** Fix VULN-001 through VULN-008, harden Android manifest, implement backend validators, correlation IDs, and rate limiters.
3. **Phase 15 & 16 (Audits & Validation):** Produce final security audit, verify 100% test pass rate, and execute independent builds.
