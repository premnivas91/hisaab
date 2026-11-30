# HISAAB — PHASE 3.5.0
## Project & Authoritative Local Database Source Audit

**Date:** 2026-11-25  
**Workspace:** `c:\Users\premn\Downloads\Hisaab`  

---

### 1. Project Environment Discovery
- **Frontend:** `FRONTEND/` (package `@hisaab/web`, Expo `~58.0.17`, React Native `0.88.0`, entry `expo-router/entry`).
- **Backend:** `BACKEND/` (package `@hisaab/api`, Express `^4.19.2`, Mongoose `^8.24.6`, entry `src/server.ts` -> `dist/server.js`).
- **Workspaces & Shared Packages:** Root `package.json` defines `workspaces: ["apps/*", "packages/*"]` (`packages/config`, `packages/contracts`, `packages/ui`).
- **Environment:** `.env` exists at workspace root (`.env` not committed; `BACKEND/.env` does not exist).
- **MongoDB CLI Tools:** `mongosh.exe` available (`C:\Users\premn\AppData\Local\Programs\mongosh\mongosh.exe`). `mongodump.exe` / `mongorestore.exe` not installed in PATH.

### 2. Authoritative Local MongoDB Source
- **Service Status:** `MongoDB` Windows service is **Running** (`Automatic`).
- **Host / Port:** `localhost:27017` (no auth required locally).
- **Authoritative Database:** `hisaab` (`sizeOnDisk`: `3,923,968` bytes). Other local `hisaab_*` databases are automated test databases.
- **Mongoose Models (`BACKEND/src/models/`):** 17 models (`AuditLog`, `CreditEntry`, `Dispute`, `GoogleAdConfig`, `GoogleAnalyticsConfig`, `MobileDevice`, `Notification`, `OtpChallenge`, `Payment`, `PinRecoveryChallenge`, `RefreshToken`, `RegistrationChallenge`, `Shop`, `ShopCustomer`, `ShopInvitation`, `SupportTicket`, `User`).
- **Live Collections in `hisaab` (18 collections):**
  - `auditlogs`: 53
  - `shops`: 27
  - `users`: 25
  - `refreshtokens`: 14
  - `notifications`: 11
  - `mobiledevices`: 11
  - `credidentries`: 6
  - `shopcustomers`: 3
  - `feedbacks`: 2
  - `creditentries`: 2
  - `googleadconfigs`: 1
  - `payments`: 1
  - `shopinvitations`, `googleanalyticsconfigs`, `otpchallenges`, `pinrecoverychallenges`, `disputes`, `registrationchallenges`: 0

### 3. Stage Status
- **Project Environment Discovery:** **PASS**
- **Local MongoDB Source Audit:** **PASS**
