# Hisaab Phased Rebuild Roadmap

## Phase 00 — Repository Audit & Baseline Verification (Completed)
- [x] Read-only audit of existing codebase, folder structure, and dependencies.
- [x] Root cause analysis of mobile-to-web communication breakdown.
- [x] Compilation of architectural deliverables:
  - `docs/audit/PROJECT_STRUCTURE.md`
  - `docs/audit/EXISTING_SYSTEM_AUDIT.md`
  - `docs/audit/COMMUNICATION_FAILURES.md`
  - `docs/audit/REBUILD_ARCHITECTURE.md`
  - `docs/audit/PHASE_ROADMAP.md`

---

## Phase 01 — Monorepo Foundation & Unified Backend API Setup
- Establish clean monorepo structure with `packages/api` and `packages/app`.
- Set up Node.js, Express, TypeScript, and MongoDB Mongoose configurations in `packages/api`.
- Implement centralized environment configuration with strict production validations.
- Set up logging (Winston), security headers (Helmet), dynamic CORS handling for LAN/mobile testing, and health check endpoints.
- Configure OpenAPI (Swagger) schema foundation.

---

## Phase 02 — Data Models, Ledger Engine & Server-Side Business Logic
- Migrate and refine Mongoose schemas: `User`, `Shop`, `ShopCustomer`, `Transaction`, `Device`, `Otp`.
- Implement server-side minor-unit financial arithmetic and atomic transaction handlers (`runAtomic`).
- Implement immutable append-only ledger logic with idempotency enforcement.
- Unit and integration tests for balance calculations, concurrent payments, and edge cases.

---

## Phase 03 — Authentication, RBAC & Device Management
- Mobile-number OTP request and verification endpoints.
- Short-lived JWT access tokens and secure refresh token rotation.
- Role-based authorization middleware (`SHOP_OWNER`, `CUSTOMER`, `ADMIN`).
- Multi-device registration, presence tracking, and session revocation.

---

## Phase 04 — Universal Frontend Setup (Expo, React Native Web & TanStack Query)
- Initialize `packages/app` with Expo, Expo Router, and React Native Web.
- Configure Material 3 design tokens from `DESIGN.md` (colors, typography, spacing).
- Implement platform-agnostic secure token storage (`expo-secure-store` on mobile, secure storage on web).
- Set up API client with automatic token attachment and refresh interceptors.
- Configure TanStack Query client with caching and offline retry policies.

---

## Phase 05 — Authentication & Onboarding UI (Cross-Platform)
- Implement universal screens based on `stitch_mobile_app_ui_design`:
  - Welcome / Splash Screen
  - Role Selection Screen (Shop Owner vs Customer)
  - Mobile Number Entry Screen
  - OTP Verification Screen
- Connect screens to authentication API endpoints with real-time feedback and validation.

---

## Phase 06 — Shop Owner Experience (Cross-Platform)
- Shop Owner Dashboard: Total receivables, payables, customer summary, and recent activity.
- Customer Directory: Search, filter by balance status (You'll get / You'll give / Settled), and pagination.
- Add Customer Flow: Instant customer linkage with opening balance support.
- Customer Ledger Screen: Historical ledger entries, running balance, and contact actions.
- Add Transaction Flow: Purchase recording and payment receipt with idempotency protection.

---

## Phase 07 — Customer Experience (Cross-Platform)
- Customer Multi-Shop Dashboard: Summary of outstanding balances across all registered shops.
- Shop Ledger Details: Itemized breakdown of purchases and payments for a specific shop.
- Payment confirmation and transaction verification views.

---

## Phase 08 — End-to-End Verification, Performance & Production Readiness
- End-to-end trace verification: Verify transaction entered on mobile immediately reflects on web.
- Network tolerance tests: Offline queueing, idempotency verification under retries.
- Production environment configurations, containerization, and deployment checklists.
- Final documentation and handoff package.
