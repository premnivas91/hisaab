# Hisaab — Complete Digital Ledger Platform
> **Simple accounts for your store.**  
> Powered by **Hitasoft Technology Solutions Pvt Ltd.**

Hisaab is an enterprise-grade digital ledger platform designed for Indian merchants to manage customer credit, outstanding balances, and received payments, and for customers to transparently track their credit statements across multiple retail stores.

---

## 1. Production Architecture & Restructured Organization

The project is structured into four independent, production-ready application directories alongside centralized documentation and operational scripts:

```
HISAAB/
├── FRONTEND/           # Unified Web Portal (Public Landing, Retailer, Customer, Super Admin)
│   ├── public/         # Static web assets, robots.txt, sitemap
│   ├── src/            # Components, pages, layouts, modules (retailer, customer, admin)
│   ├── app/            # Expo Router web hierarchy
│   ├── tests/          # Web component & screen render tests
│   ├── .env.example    # Frontend environment template
│   └── README.md       # Frontend runbook
│
├── BACKEND/            # Node.js Express REST API & Ledger Engine
│   ├── src/            # Controllers, services, models, routes, middleware, validators
│   ├── tests/          # Comprehensive unit & integration test suites
│   ├── scripts/        # Ledger reconciliation & maintenance scripts
│   ├── uploads/        # Isolated file attachment storage
│   ├── .env.example    # Backend production environment template
│   └── README.md       # Backend API runbook
│
├── ANDROID/            # Native Android Application Container
│   ├── app/            # Android source, hardened AndroidManifest (allowBackup=false)
│   ├── gradle/         # Gradle 8.x wrapper
│   ├── build.gradle    # Build script & R8 optimization rules
│   └── README.md       # Android build & release runbook
│
├── iOS/                # Native iOS Application Foundation
│   ├── Hisaab/         # Apple Privacy Manifest (PrivacyInfo.xcprivacy) & Info.plist
│   ├── Hisaab.xcodeproj# Xcode project manifest
│   ├── Podfile         # CocoaPods dependencies
│   └── README.md       # macOS Xcode & TestFlight runbook
│
├── DOCUMENTATION/      # Complete Technical & Security Documentation Suite
│   ├── INITIAL_AUDIT_REPORT.md
│   ├── SECURITY_AUDIT.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_SCHEMA.md
│   ├── API_DOCUMENTATION.md
│   ├── DEPLOYMENT_GUIDE.md
│   ├── BACKUP_RECOVERY.md
│   ├── PRODUCTION_CHECKLIST.md
│   └── CHANGELOG.md
│
├── scripts/            # Database backup, restore, and security audit scripts
├── .gitignore          # Production security gitignore
├── .env.example        # Master environment template
└── package.json        # Root workspace package orchestrator
```

---

## 2. Independent Application Commands

### A. Frontend (Web Application)
```bash
# Start local development server
npm run dev:web

# Production build (Static web export to FRONTEND/dist)
npm run build:web
```

### B. Backend (REST API)
```bash
# Run backend development server
npm run dev:api

# Build backend TypeScript
npm run build:api

# Run full backend test suite (215 tests)
npm test
```

### C. Android
```bash
# From ANDROID/ or apps/client/android/
./gradlew assembleDebug
./gradlew bundleRelease
```

### D. iOS (macOS host required)
```bash
cd iOS
pod install
xcodebuild -workspace Hisaab.xcworkspace -scheme Hisaab -configuration Release
```

---

## 3. Security Highlights

- **OTP System Unchanged:** Existing SMS provider adapters and verification contracts are strictly preserved.
- **Android Hardened:** `android:allowBackup="false"` prevents data exfiltration via ADB. Network Security Config rejects cleartext HTTP.
- **API Defense:** Centralized input validators, tiered rate limiting, distributed correlation IDs (`X-Correlation-ID`), and tamper-evident audit logging.
- **Financial Ledger:** Server-side amount validation, idempotency key tracking, immutable audit trails, and automatic ledger reconciliation.
