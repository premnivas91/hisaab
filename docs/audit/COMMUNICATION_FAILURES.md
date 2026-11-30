# Communication Failure Analysis

## 1. Scenario Trace: Adding a Transaction on Mobile and Viewing on Web

To diagnose the communication breakdown, we trace the lifecycle of a single representative operation:
> **Operation**: A shop owner records a customer credit/purchase transaction on the mobile app, and subsequently opens the website to view the customer's balance.

```
[Mobile Device] 
      │ 
      ▼ 1. Owner enters "Ramesh - Rs. 500" in AddTransactionScreen.kt
      │
      ▼ 2. Invokes CustomerRepository.addTransaction(...)
      │    └── Updates Kotlin in-memory StateFlow: _transactions.update { ... }
      │    └── Recalculates balance in local memory
      │    ❌ NO HTTP/REST Request Dispatched
      │
[Network Boundary] 
      │    (No packets sent, no auth token passed, no API hit)
      ▼
[Backend Server / MongoDB]
      │    └── /api/v1/shops/:shopId/transactions/purchase NEVER CALLED
      │    └── MongoDB Transaction collection unchanged
      │    └── ShopCustomer record unchanged
      ▼
[Web Browser]
      │ 3. User navigates to web portal
      │    └── Web portal is an Admin Dashboard (/admin/users, /admin/shops)
      │    └── No Shop-Owner customer ledger view exists on web
      │    └── Admin API queries MongoDB: returns only stale or seed data
      └── Result: Transaction created on mobile is completely invisible on web!
```

---

## 2. Root Cause Breakdown

The failure is not caused by a simple misconfigured endpoint or CORS issue. It is caused by **architectural separation and missing integration across four layers**:

### A. Total Absence of API Client in Mobile App
- `Kanakku-Pillai-App-main/android/` contains no networking library (Retrofit, Ktor, OkHttp) in its Gradle dependencies.
- `CustomerRepository.kt` acts as a mock in-memory database using Kotlin `StateFlow` and `SharedPreferences`.
- All operations (Add Customer, Add Transaction, Switch Shop) modify local variables only. They never touch the network.

### B. Mismatched Application Scopes (Web vs Mobile)
- The mobile application was designed as a **Shop Owner Ledger Tool** (Kirana / Grocery credit book).
- The web application was designed as an **Internal Admin / Compliance Portal** for system operators, exposing audit logs, device telemetry, and system-wide shop lists.
- There is currently **no web application for shop owners or customers**. A shop owner logging into the web app cannot see their shop's customer list or record transactions because that interface was never built.

### C. Divergent Domain & Data Models
- **Mobile Model**: Customer has simple fields (`name`, `phone`, `amount`, `type: YOU_WILL_GET / YOU_WILL_GIVE`, `date: String`).
- **Backend Model**: Strict relational ledger:
  - Customers are represented as `User` records with standard phone normalization.
  - Linked via `ShopCustomer` junction documents with `ShopCustomerStatus`.
  - Financial balances are calculated from immutable `Transaction` documents containing itemized snapshots, minor-currency units (paise), and idempotency keys.

### D. Authentication Decoupling
- Mobile login UI is purely cosmetic; it does not request or verify OTP via `/api/v1/auth/request-otp` or `/api/v1/auth/verify-otp`.
- No JWT access or refresh tokens are acquired or stored on mobile.
- Web uses `localStorage` for `admin_token` and `admin_refresh_token` and explicitly checks for admin roles (`SUPER_ADMIN`, `ADMIN`), rejecting normal shop owners.

---

## 3. Missing Network & Deployment Evidence

In addition to the code disconnection:
1. **No Mobile Base URL Configuration**: No `BuildConfig` or environment variable points the mobile app to a development (`http://10.0.2.2:3000` for Android emulator) or production server.
2. **CORS Inflexibility**: The backend's `corsOrigin` is locked to a single string (`http://localhost:5173`). Even if a web client or hybrid app made cross-origin requests from other ports or local network IPs, the backend would reject them with a CORS origin error.
