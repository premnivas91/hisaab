# HISAAB PLATFORM – SYSTEM ARCHITECTURE SPECIFICATION
**Document ID:** HISAAB-ARCH-001  
**Version:** 2.0.0 (Production Release)  
**Organization:** Hitasoft Technology Solutions Pvt Ltd  

---

## 1. High-Level System Topology

Hisaab is architected as a cloud-native, multi-tier financial ledger platform. It delivers real-time account balancing, cross-store debtor management, and administrative governance through decoupled, independently deployable modules.

```
                           ┌───────────────────────────┐
                           │      PUBLIC INTERNET      │
                           └─────────────┬─────────────┘
                                         │
                    HTTPS (TLS 1.3) with HSTS & WAF
                                         │
                                         ▼
                           ┌───────────────────────────┐
                           │    REVERSE PROXY / NGINX   │
                           │  - SSL Termination        │
                           │  - Rate Limiting Shield   │
                           │  - Security Headers (CSP) │
                           └──────┬─────────────┬──────┘
                                  │             │
                ┌─────────────────┘             └──────────────────┐
                │                                                  │
                ▼                                                  ▼
   ┌─────────────────────────┐                        ┌─────────────────────────┐
   │    STATIC WEB ASSETS    │                        │    API CLUSTER (PM2)    │
   │  (FRONTEND SPA Build)   │                        │  (Node.js Express 4.x)  │
   │  - Marketing Landing    │                        │  - Rate Limiters        │
   │  - Retailer Web App     │                        │  - Token Family Auth    │
   │  - Customer Web App     │                        │  - Financial Ledger     │
   │  - Super Admin Portal   │                        │  - Admin RBAC Shield    │
   └─────────────────────────┘                        └────────────┬────────────┘
                                                                   │
                                                        Internal VPC Peering
                                                                   │
                                                                   ▼
                                                      ┌─────────────────────────┐
                                                      │    MONGODB CLUSTER      │
                                                      │  - Primary Replica Set  │
                                                      │  - Encrypted at Rest    │
                                                      │  - Dedicated VPC Subnet │
                                                      └─────────────────────────┘
```

---

## 2. Directory Layout & Application Boundaries

The platform codebase is partitioned into four decoupled application modules:

1. **`FRONTEND/` (Unified Web Client):**
   - Built with React 19 and Expo Router web runtime.
   - Houses the Public Marketing Landing Page, Retailer Ledger Dashboard, Customer Statement Portal, and Super Admin Management Console.
   - Localization engine providing complete text translation for English and all 22 official Eighth Schedule Indian languages.
2. **`BACKEND/` (Core Ledger & REST API):**
   - Node.js / Express microservice exposing `/api/v1` routes.
   - Contains the financial ledger engine, authentication services, customer identity reconciliation, and administrative RBAC.
   - Enforces strict input validation schemas, rate limiting, and tamper-evident audit logging.
3. **`ANDROID/` (Native Android Application):**
   - Native Gradle application container (`com.hisaab.client`) targeting Android 14 (API 34).
   - Hardened with `android:allowBackup="false"`, Android Keystore token storage, and cleartext HTTP prevention via `network_security_config.xml`.
4. **`iOS/` (Native iOS Foundation):**
   - Scaffolded Xcode workspace container (`com.hisaab.app`) targeting iOS 15.1+.
   - Includes Apple Privacy Manifest (`PrivacyInfo.xcprivacy`) declaring data usage and UserDefaults APIs, App Transport Security, and iOS Keychain secure token storage.

---

## 3. Financial Ledger Consistency & Idempotency

### 3.1 Dual-Sided Balance Formula
The Hisaab ledger maintains strict financial integrity through an immutable double-entry style model. The customer balance for any store is computed as:

$$\text{Current Balance} = \sum \text{Active Credits} - \sum \text{Completed Payments}$$

- A positive balance ($\text{Balance} > 0$) indicates the customer owes money to the shop owner (Debtor).
- A zero balance ($\text{Balance} = 0$) indicates all credit has been settled.
- A negative balance ($\text{Balance} < 0$) indicates an advance payment credit held by the merchant.

### 3.2 Concurrency & Race-Condition Safeguards
1. **Atomic Document Increments:** Whenever a credit or payment is created, edited, or reversed, the customer's balance is updated using MongoDB `$inc` operators on the `ShopCustomer` collection.
2. **Idempotency Key Tracking:** Every mutation accepts a unique client-generated UUID `idempotencyKey`. A unique sparse index on `CreditEntry.idempotencyKey` and `Payment.idempotencyKey` rejects duplicate submissions caused by network retries or accidental double-clicks.
3. **Immutable History Model:** Financial entries are never silently edited or deleted. Edits create an immutable snapshot in `correctionHistory` preserving actor ID, timestamp, old amount, new amount, and reason.

---

## 4. Authentication, Session & RBAC Architecture

### 4.1 Token Rotation & Refresh Family Invalidation
```
Client                      API Gateway                     Database
  │                              │                              │
  ├── 1. POST /auth/verify-otp ─►│                              │
  │                              ├─ Create Refresh Family ─────►│
  │◄─ 2. Access + Refresh Token ─┤                              │
  │                              │                              │
  ├── 3. POST /auth/refresh ────►│                              │
  │   (Sends Refresh Token 1)    ├─ Check if Token Revoked ────►│
  │                              ├─ Issue Refresh Token 2 ─────►│
  │◄─ 4. Access + Refresh 2 ─────┤                              │
  │                              │                              │
  ├── 5. Attacker Replays ──────►│                              │
  │   (Re-sends Token 1)         ├─ REUSE DETECTED!             │
  │                              ├─ REVOKE ENTIRE FAMILY ──────►│
  │◄─ 6. 401 Session Compromised ┤                              │
```

### 4.2 Super Admin RBAC Model
The platform implements a least-privilege administrative access model with 4 distinct roles:
1. **`SUPER_ADMIN`**: Full platform control, ability to assign and revoke admin staff roles, change platform settings, and enforce MFA.
2. **`ADMIN`**: Day-to-day operations, user profile editing, store status updates, and broadcast notifications.
3. **`SUPPORT_AGENT`**: Read-only user inspection, ticket management, and dispute updates. Denied financial correction capabilities.
4. **`AUDITOR`**: Read-only compliance inspection of financial statements, audit logs, and analytics. Denied all mutation actions.

---

## 5. Network & Platform Security Defense-in-Depth

| Layer | Mechanism | Protection |
|---|---|---|
| **Edge / Web** | Nginx Reverse Proxy & Helmet | Blocks clickjacking (`X-Frame-Options: DENY`), MIME-sniffing, and XSS. |
| **API** | `rateLimiter` & `correlationId` | Throttles brute force attacks; tracks all requests via `X-Correlation-ID`. |
| **Input** | `validators/` schemas | Rejects malformed phone numbers, negative amounts, and oversized inputs. |
| **Database** | MongoDB VPC Subnet & Scram-SHA | Enforces authentication, query timeouts, and encrypted TLS connections. |
| **Mobile OS** | Android Keystore / iOS Keychain | Protects tokens from ADB extraction (`allowBackup=false`) and memory dumps. |
