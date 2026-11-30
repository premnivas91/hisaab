# Phase 01: Clean Project Foundation — Architectural Report

## 1. Executive Summary

Phase 01 establishes a clean, decoupled monorepo foundation for Hisaab. The previous system failure (where mobile and web apps could not communicate) has been systematically addressed at the architectural level:

1. **Unified Frontend**: A single Expo + Expo Router + React Native Web codebase (`apps/client`) serves Web, Android, and iOS simultaneously, eliminating platform-specific state divergence.
2. **Single API Source of Truth**: A single Node.js + Express + TypeScript service (`apps/api`) serves as the backend engine.
3. **Shared Contracts**: Common types and response structures (`packages/contracts`) guarantee consistent schemas without duplication.
4. **Clean Decoupling**: Business features (authentication, ledger transactions, customers, shops) were deliberately not implemented in this phase to guarantee a pure, verified foundation.

---

## 2. Monorepo Structure

```
hisaab/
├── apps/
│   ├── client/                  # Expo Router App (Web, Android, iOS)
│   │   ├── app/                 # File-based navigation routes (_layout.tsx, index.tsx)
│   │   ├── src/                 # Client theme, responsive layout, centralized API client
│   │   ├── assets/              # Branding assets & banner
│   │   ├── app.json             # Universal Expo configuration (Android package, iOS bundleId, web)
│   │   ├── tsconfig.json
│   │   └── package.json
│   ├── admin/                   # Reserved workspace for future web-only admin panel
│   │   ├── package.json
│   │   └── README.md
│   └── api/                     # Express API Server (TypeScript)
│       ├── src/
│       │   ├── config/          # Validated environment configuration (env.ts)
│       │   ├── app.ts           # Centralized Express bootstrap, CORS, helmet, logging, error handling
│       │   └── server.ts        # Server listen & graceful shutdown
│       ├── tsconfig.json
│       └── package.json
├── packages/
│   ├── contracts/               # Shared TypeScript API schemas
│   │   ├── src/index.ts         # ApiSuccessResponse, ApiErrorResponse, HealthResponse, Pagination
│   │   ├── tsconfig.json
│   │   └── package.json
│   └── config/                  # Shared system constants & environment types
│       ├── src/index.ts         # APP_CONFIG, brand details, default ports
│       ├── tsconfig.json
│       └── package.json
├── docs/
│   ├── audit/                   # Phase 00 read-only discovery reports
│   └── architecture/            # Architecture specifications & Phase 01 foundation docs
├── package.json                 # Monorepo workspaces root
├── tsconfig.base.json           # Monorepo base TypeScript rules
├── .gitignore
├── .env.example
└── README.md
```

---

## 3. Technology Stack & Pinned Dependency Versions

| Layer | Package / Technology | Version Selected | Role |
| :--- | :--- | :--- | :--- |
| **Node.js** | Runtime | `v24.19.0` (Engine `>= 18.0.0`) | JavaScript runtime |
| **Package Manager** | npm Workspaces | `11.17.0` (Engine `>= 9.0.0`) | Dependency resolution & monorepo orchestration |
| **TypeScript** | Compiler | `^5.9.3` | Unified type checking across root and packages |
| **Backend API** | Express | `^4.19.2` | Minimal HTTP web server |
| **Backend Security** | Helmet / CORS | `^7.1.0` / `^2.8.5` | Security headers & origin whitelisting |
| **Frontend Framework** | Expo SDK | `~58.0.17` | Universal React Native development framework |
| **Routing** | Expo Router | `~58.0.25` | File-based universal navigation |
| **React / React Native** | React & React Native | `19.3.0` / `0.88.0` | Core UI engine |
| **Web Support** | React Native Web | `~0.21.0` | Compiles React Native primitives to standard DOM |

---

## 4. Centralized Networking & Multi-Platform Strategy

The API client in `apps/client/src/api/client.ts` implements strict multi-platform resolution rules:

1. **Web (`Platform.OS === 'web'`)**: Connects directly to `http://localhost:3000`.
2. **Android Emulator (`Platform.OS === 'android'`)**: Resolves host loopback via `http://10.0.2.2:3000`.
3. **iOS Simulator (`Platform.OS === 'ios'`)**: Resolves directly to `http://localhost:3000`.
4. **Physical Devices (Android / iPhone)**:
   - Configurable via `EXPO_PUBLIC_DEV_LAN_IP` (e.g. `192.168.1.100`) or explicit `EXPO_PUBLIC_API_URL`.
   - Never exposes backend secrets or database credentials to client environment variables.

---

## 5. Backend Health & Safe Logging Implementation

The backend API server includes:
- **`GET /health`**: Returns JSON with service name, status (`healthy`), environment, timestamp, and version. It never exposes secrets, database URLs, or internal parameters.
- **Safe Request Logger**: Logs `[API] METHOD URL STATUS DURATIONms` without dumping request payloads or authorization headers.
- **Centralized Error Handling**: Express middleware returns structured RFC-style error payloads (`{ success: false, error: { code, message } }`), hiding internal stack traces in production mode.
- **Graceful Shutdown**: Catches `SIGTERM` and `SIGINT`, shutting down the HTTP listener cleanly before process termination.

---

## 6. Verification Summary

| Scope Check | Result | Verification Evidence |
| :--- | :--- | :--- |
| **1. Dependency installation** | **PASS** | Installed 607 packages cleanly via npm workspaces without deprecation or peer conflicts. |
| **2. Workspace packages resolution** | **PASS** | `@hisaab/contracts` and `@hisaab/config` resolve and build correctly. |
| **3. Web bundle export (`build:web`)** | **PASS** | Expo Metro bundler compiled 776 modules and exported static web bundle to `dist/`. |
| **4. Android and iOS Expo targets** | **PASS** | Configured in `app.json` with bundle identifiers and adaptive icons. |
| **5. Backend server startup** | **PASS** | `apps/api` launched successfully on `http://0.0.0.0:3000`. |
| **6. `GET /health` verification** | **PASS** | Verified via HTTP request: returned `{ success: true, data: { status: 'healthy', ... } }`. |
| **7. Centralized type checking** | **PASS** | `npm run typecheck` passed across root, `api`, `client`, `contracts`, and `config`. |
| **8. Environment secrets safety** | **PASS** | Verified `.env` added to `.gitignore`; `.env.example` contains only non-sensitive templates. |
| **9. Existing assets preserved** | **PASS** | Design tokens, Phase 00 audit docs, and brand banner preserved in repository. |
