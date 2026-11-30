# Hisaab Backend REST API

**Service:** `@hisaab/api`  
**Engine:** Node.js >= 18, Express 4.x, TypeScript 5.x, Mongoose 8.x  
**Security Hardening Status:** Production Ready  

---

## 1. Security Architecture & Protections

1. **Authentication & Token Management:**
   - JWT authentication with dual-token architecture: Short-lived access token (15m) + Long-lived refresh token (7d).
   - Strict refresh token family tracking and automatic rotation. Token reuse detection triggers immediate revocation of the entire token family.
   - Preserves exact production OTP verification contracts without modifications.
2. **Granular RBAC & Store Authorization:**
   - Multi-tenant role separation: `SUPER_ADMIN`, `ADMIN`, `SUPPORT_AGENT`, `AUDITOR`, `SHOP_OWNER`, `CUSTOMER`.
   - 23 atomic permission keys (`TRANSACTIONS_CORRECT`, `STORES_DELETE`, `USERS_SUSPEND`, `RBAC_MANAGE`, etc.).
   - Mandatory self-lockout prevention protects administrators from locking themselves out of the system.
   - Resource-level IDOR validation: Stores and transactions can only be accessed by verified owners, authorized staff, or assigned customers.
3. **Financial Ledger Integrity:**
   - Server-side amount and date validation.
   - Idempotency key tracking on credits and payments to prevent double-click and network retry duplicates.
   - Non-destructive correction model: Admin and merchant corrections preserve full audit trails with actor, previous values, new values, and reason.
4. **Resilience & Rate Limiting:**
   - Distributed correlation ID tracking (`X-Correlation-ID`) across all incoming requests and error payloads.
   - Tiered rate limiting protecting general endpoints, authentication, admin mutations, ledger writes, and uploads.
   - Helmet protection, strict CORS origin checks, and production error masking (no stack traces).

---

## 2. Directory Structure
```
BACKEND/
├── src/
│   ├── config/             # Environment validation & MongoDB connection
│   ├── controllers/        # Clean routing handlers
│   ├── integrations/       # External SMS & GA4 adapters
│   ├── jobs/               # Background reconciliation & cleanup jobs
│   ├── middleware/         # Auth, RBAC, RateLimit, CorrelationID
│   ├── models/             # Mongoose database schemas & indexes
│   ├── routes/             # REST API endpoint definitions (/api/v1)
│   ├── scripts/            # Database migration & admin utilities
│   ├── services/           # Business logic & Financial ledger engine
│   ├── utils/              # Crypto, hashing, and token helpers
│   ├── validators/         # Centralized input validation & sanitizers
│   ├── app.ts              # Express application factory
│   └── server.ts           # HTTP server bootstrap
├── tests/                  # Automated integration & unit test suites
├── scripts/                # Utility scripts
├── uploads/                # Isolated media upload storage
├── .env.example            # Production environment template
├── package.json            # Node module definition
└── tsconfig.json           # TypeScript build config
```

---

## 3. Running & Testing

### Development
```bash
npm run dev
```

### Production Build
```bash
npm run build
npm start
```

### Automated Tests
```bash
npm test
```
