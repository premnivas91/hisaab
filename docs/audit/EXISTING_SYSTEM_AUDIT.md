# Existing System Audit

## 1. Web Frontend & Mobile Application Audit

### Mobile Application (`android/`)
- **Technology**: Native Kotlin Android with Jetpack Compose, Dagger-Hilt, and Jetpack Navigation.
- **Network / API Integration**: **Zero HTTP calls exist**. Grepping the entire Android project for HTTP clients (Retrofit, Ktor, OkHttp, `HttpURLConnection`) reveals no networking dependencies in `build.gradle.kts` and no API clients in code.
- **Data Persistence**: Uses an in-memory repository ([`CustomerRepository.kt`](file:///C:/Users/premn/Downloads/Kanakku-Pillai-App-main/android/app/src/main/java/com/hitasoft/hisaab/feature/customers/CustomerRepository.kt)) seeded with static dummy objects (`Ramesh`, `Suresh`, `Kumar`, `Anand Raj`).
- **Authentication**: Contains visual mockups for Welcome, Role Selection, and OTP Verification, but entering phone numbers and clicking submit simply triggers a client-side navigation route without calling backend auth endpoints or saving tokens.

### Web Frontend (`frontend/`)
- **Technology**: Single-page application using React 18, Vite, TypeScript, and Tailwind CSS.
- **Scope**: Designed exclusively as an administrative operations dashboard. It communicates via [`api.ts`](file:///C:/Users/premn/Downloads/Kanakku-Pillai-App-main/frontend/src/api.ts) with `/api/v1/admin/*` and `/api/v1/auth/*`.
- **Target Audience**: Only users with admin roles (`SUPER_ADMIN`, `ADMIN`, `SUPPORT`, `REPORTS`).
- **Missing Capabilities**: Has no views or flows for shop owners to manage daily credit, add ledger entries, or for customers to view balances across shops.

---

## 2. Backend API & Database Models Audit

### Framework & Structure
- **Node.js + Express 5 + TypeScript** running under `backend/src/server.ts` and `app.ts`.
- Structured cleanly into `routes/`, `controllers/`, `services/`, `models/`, `validators/` (Zod), and `middleware/`.

### Database Models (`backend/src/models/`)
- **`User`**: Mobile number (unique index), name, email, roles array (`['SHOP_OWNER', 'CUSTOMER', 'ADMIN', ...]`), status (`ACTIVE`, `SUSPENDED`).
- **`Shop`**: Owner reference (`ownerId`), shop name, category, address object, business registration details.
- **`ShopCustomer`**: Junction table mapping a customer (`User`) to a `Shop`, maintaining `openingBalance` and link status (`ACTIVE`, `ARCHIVED`, `BLOCKED`). Unique compound index `{ shopId: 1, customerId: 1 }`.
- **`Transaction`**: Immutable append-only ledger entries.
  - Types: `PURCHASE`, `PAYMENT`, `REFUND`, `ADJUSTMENT`, `ADJUSTMENT_CREDIT`, `ADJUSTMENT_DEBIT`, `OPENING_BALANCE`.
  - Fields: `shopId`, `customerId`, `type`, `totalAmount`, `paidAmount`, `pendingAmount`, `idempotencyKey`, `items` array snapshot.
  - Compound indexes on `{ shopId: 1, customerId: 1, createdAt: 1 }` and `{ shopId: 1, idempotencyKey: 1 }` (unique).
- **`Device`**: Multi-device management tracking `deviceId`, `platform`, `pushToken`, `lastSeenAt`, `lastHeartbeatAt`.
- **`Otp`**: Stores hashed OTP codes with expiration timestamps.

### Authentication & Authorization
- **OTP Verification Flow**: `POST /api/v1/auth/request-otp` and `POST /api/v1/auth/verify-otp`.
- **Tokens**: Issues short-lived access JWT (15m default) and refresh JWT (7d default).
- **Token Verification**: Middleware [`auth.ts`](file:///C:/Users/premn/Downloads/Kanakku-Pillai-App-main/backend/src/middleware/auth.ts) extracts `Bearer <token>`, verifies JWT signature, and attaches user to `req.user`.
- **Shop Authorization**: [`shopAuth.ts`](file:///C:/Users/premn/Downloads/Kanakku-Pillai-App-main/backend/src/middleware/shopAuth.ts) checks whether the authenticated user is an owner or staff of the target `shopId`.

---

## 3. Financial Logic & Balance Calculations Audit

### Ledger Principles in Backend
The backend implements strict double-entry ledger mathematics in `backend/src/utils/ledger.ts` and `money.ts`:
- All calculations are performed in **minor units** (integer cents/paise) to prevent floating-point rounding errors (`toMinor` / `fromMinor`).
- The running balance is calculated dynamically:
  $$\text{Balance} = \sum(\text{Purchases}) - \sum(\text{Payments}) + \text{Opening Balance} + \text{Adjustments}$$
- Idempotency is enforced: if an operation includes an `idempotencyKey` that already exists for that shop, the database returns the previously committed transaction without recalculating or double-crediting.
- Transactions use MongoDB sessions (`runAtomic`) for ACID consistency.

### Client-Side Discrepancy
In contrast to the backend's minor-unit immutable ledger, the Android app implements local, mutable integer math:
```kotlin
val updatedBalanceRaw = currentBalance + (if (type == TransactionType.YOU_GIVE) amount else -amount)
```
This calculation runs purely in memory on the device and is lost when the app restarts.

---

## 4. Environment Variables, CORS & Network Audit

- **CORS**: `backend/src/app.ts` configures CORS via `process.env.CORS_ORIGIN || 'http://localhost:5173'`. It does not support wildcards or dynamic local IP addresses needed for physical Android/iOS devices running on a local LAN.
- **Base URLs**:
  - Web Admin: Uses `import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1'`.
  - Android App: No base URL exists because no networking layer was created.
- **Hardcoded Secrets**: `backend/src/config/env.ts` defaults to fallback secrets (`secret123`, `refreshSecret123`) in non-production environments. In production, strict checks throw errors if these defaults are present.
