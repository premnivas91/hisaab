# Rebuild Architecture & Unification Plan

## 1. Unified Monorepo Architecture

To eliminate code duplication, divergence between platforms, and missing network integrations, Hisaab will be structured as an integrated monorepo:

```
Hisaab/
├── packages/
│   ├── api/                     # Shared Backend Service
│   │   ├── src/
│   │   │   ├── config/          # Environment validation & secrets
│   │   │   ├── controllers/     # REST Controllers
│   │   │   ├── middleware/      # Auth, RBAC, Validation, Error Handling
│   │   │   ├── models/          # Mongoose Schemas (User, Shop, ShopCustomer, Transaction)
│   │   │   ├── routes/          # Express Routers
│   │   │   ├── services/        # Business Logic & Ledger Engines
│   │   │   ├── docs/            # OpenAPI (Swagger) specifications
│   │   │   └── utils/           # Minor-unit money math, token management
│   │   ├── tsconfig.json
│   │   └── package.json
│   │
│   └── app/                     # Universal Frontend (Web, Android, iOS)
│       ├── app/                 # Expo Router (File-based universal navigation)
│       │   ├── (auth)/          # Welcome, Role Selection, OTP screens
│       │   ├── (shop)/          # Shop Owner Home, Customer List, Add Transaction
│       │   ├── (customer)/      # Customer Multi-Shop Ledger View
│       │   ├── _layout.tsx      # Root provider (Auth, QueryClient, Theme)
│       │   └── index.tsx        # Entry point / routing switch
│       ├── src/
│       │   ├── api/             # Typed API client (Axios / Fetch with refresh interceptors)
│       │   ├── components/      # Reusable UI primitives adhering to DESIGN.md
│       │   ├── hooks/           # TanStack Query hooks (useTransactions, useCustomers, useAuth)
│       │   ├── storage/         # SecureStore (Native) + localStorage (Web) abstraction
│       │   └── theme/           # Color palette, Typography, Elevation from DESIGN.md
│       ├── app.json             # Expo configuration (Web, Android, iOS)
│       ├── tsconfig.json
│       └── package.json
│
├── docs/                        # Architecture, Audit & API documentation
├── package.json                 # Monorepo root workspace configuration
└── README.md
```

---

## 2. Shared API Contract Strategy

The unified React Native (Expo) frontend will talk to the single Node.js/Express backend across all platforms (Web, Android, and iOS).

### API Contract Standards
1. **OpenAPI Specification**: Defined in `packages/api/src/docs/openapi.yaml` and served via Swagger UI at `/docs`.
2. **Standard Response Envelope**:
   ```json
   {
     "success": true,
     "data": { ... },
     "message": "Operation completed successfully"
   }
   ```
   Errors follow RFC 7807 structured format:
   ```json
   {
     "success": false,
     "error": {
       "code": "VALIDATION_ERROR",
       "message": "Invalid transaction amount",
       "details": [ ... ]
     }
   }
   ```
3. **Data Types**: Shared TypeScript interfaces ensure request payloads and server responses align 1:1 across frontend and backend.

---

## 3. Security, Authentication & Session Strategy

1. **Authentication Flow**:
   - Client requests OTP: `POST /api/v1/auth/request-otp` (`mobile`).
   - Server generates cryptographically secure OTP, records in `Otp` collection, and sends SMS (or dev log in sandbox).
   - Client submits OTP + device info: `POST /api/v1/auth/verify-otp`.
   - Server returns:
     - `accessToken`: Short-lived (15 minutes).
     - `refreshToken`: Long-lived (7 days).
     - `user`: Identity and roles (`SHOP_OWNER`, `CUSTOMER`).
2. **Platform-Appropriate Secure Token Storage**:
   - **Native (Android / iOS)**: `expo-secure-store` (backed by Android KeyStore and iOS Keychain).
   - **Web**: Secure browser storage with automated memory caching and background refresh interceptors.
3. **Role-Based Routing (RBAC)**:
   - Middleware enforces ownership and roles on all ledger mutations.
   - Shop owners can only access shops they own or staff.
   - Customers can only read ledgers where their `userId` matches `customerId`.

---

## 4. Financial Ledger Integrity Rules

1. **Server as Single Source of Truth**: Clients never calculate, increment, or overwrite balances locally. The client submits transactions and renders the server's calculated ledger.
2. **Append-Only Immutability**: No `UPDATE` or `DELETE` operations on `Transaction` records. Adjustments or reversals are added as distinct `ADJUSTMENT` or `REFUND` transactions.
3. **Idempotency**: All purchase and payment requests include a client-generated UUID `idempotencyKey`. The backend enforces unique compound indexing on `{ shopId: 1, idempotencyKey: 1 }` to prevent accidental double-billing during mobile connectivity loss.
4. **Minor Unit Arithmetic**: All amounts are handled as integer minor units (paise) to eliminate floating-point discrepancies.

---

## 5. Reusable Assets & Preserved Value

The rebuild will preserve and reuse the following tested assets:
- **Design Tokens & UI Layouts**: The Material 3 color system (`#b61722` primary, `#006c49` secondary, `#faf8ff` surface) and typography specifications in [`DESIGN.md`](file:///c:/Users/premn/Downloads/stitch_mobile_app_ui_design/merchant_ledger_system/DESIGN.md).
- **Branding & Screen Prototypes**: The screen layouts from `stitch_mobile_app_ui_design` (Welcome, Role Selection, OTP, Shop Home, Customer List, Add Customer, Transaction Details).
- **Backend Ledger Math & Models**: The core business logic in `backend/src/utils/ledger.ts`, `money.ts`, and Mongoose schemas for `Transaction`, `ShopCustomer`, and `User`.
- **Hitasoft Attribution**: All brand and organizational attributions will be maintained across documentation, license metadata, and app footers.
