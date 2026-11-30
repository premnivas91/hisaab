# Project Structure & Technology Audit

## 1. Directory Tree & Monorepo State

Prior to the rebuild, the project assets are split across disconnected directories:
- **`Hisaab/`** (Active workspace root): Empty slate folder intended for the rebuild.
- **`Kanakku-Pillai-App-main/`**: Legacy implementation containing:
  - `android/`: Native Android project (Kotlin, Jetpack Compose, Hilt, Room).
  - `backend/`: Node.js, Express 5, TypeScript, MongoDB (Mongoose 9).
  - `frontend/`: React 18, Vite, Tailwind CSS, Axios (Admin panel only).
  - `docs/`: Technical specifications for the legacy implementation.
- **`stitch_mobile_app_ui_design/`**: UI screens, flow prototypes (HTML/PNG), and Material 3 design system specifications (`DESIGN.md`).

```
Kanakku-Pillai-App-main/
├── android/
│   ├── app/src/main/java/com/hitasoft/hisaab/
│   │   ├── core/           # Navigation, Material 3 Theme (Colors, Dimensions, Typography)
│   │   ├── feature/
│   │   │   ├── auth/       # Welcome, Role Selection, OTP screens (UI only)
│   │   │   ├── customers/  # CustomerRepository (Mock StateFlow), CustomersScreen, CustomerDetailScreen
│   │   │   ├── home/       # ShopOwnerHomeScreen, Dashboard
│   │   │   ├── more/       # Profile, ShopManagement, Reports, Settings
│   │   │   └── transactions/# AddTransactionScreen, TransactionsScreen
│   │   └── MainActivity.kt
│   └── build.gradle.kts
├── backend/
│   ├── src/
│   │   ├── config/         # env.ts (strict DB name checks, JWT, CORS)
│   │   ├── controllers/    # auth, shop, transaction, admin, device
│   │   ├── middleware/     # auth (JWT), shopAuth, validate (Zod), errorHandler
│   │   ├── models/         # User, Shop, ShopCustomer, Transaction, Item, Device, Otp
│   │   ├── routes/         # auth.routes, shop.routes, transaction.routes, admin.routes
│   │   ├── services/       # transaction.service, shop.service, auth.service
│   │   └── utils/          # ledger.ts (balance calculation), money.ts, tokens.ts
│   └── package.json
└── frontend/
    ├── src/
    │   ├── api.ts          # Axios client targeting /api/v1/admin/* endpoints
    │   ├── App.tsx         # Admin dashboard view
    │   ├── components/     # Admin data tables, metrics cards
    │   └── types/          # Types for admin entities
    └── package.json
```

---

## 2. Technology Stack Breakdown

| Layer | Framework & Dependencies | State Management / Storage | Status |
| :--- | :--- | :--- | :--- |
| **Mobile App (Existing)** | Native Android (Kotlin, Jetpack Compose, Material 3, Hilt) | In-Memory Kotlin `StateFlow` + SharedPreferences | **Completely disconnected from API** |
| **Web App (Existing)** | React 18 (Vite, TypeScript, Tailwind CSS, Lucide icons) | React state + Axios + `localStorage` | **Admin Panel only** (Does not implement Shop Owner/Customer workflows) |
| **Backend API** | Node.js, Express 5, TypeScript | MongoDB + Mongoose 9, In-memory rate limiting | Fully functional server-side ledger & auth engine |
| **Database** | MongoDB (`kanakku_pillai`) | Mongoose models with atomic session transactions | Schema exists; requires unification with client models |

---

## 3. Discrepancies and Codebase Fragmentation

1. **Missing iOS Application**: The existing mobile app is exclusively Android Kotlin Compose. There is no iOS codebase.
2. **Missing Customer/Shop Owner Web Interface**: The web frontend is purely a Super-Admin / Operator monitoring console (`/admin/users`, `/admin/shops`, `/admin/devices`). There is no web interface for shop owners to record transactions or customers to check their balances.
3. **No Shared Code**: Models and validation schemas are written three times independently:
   - Kotlin data classes in `CustomerRepository.kt`
   - Zod schemas & Mongoose schemas in `backend/`
   - TypeScript interfaces in `frontend/src/types/`
