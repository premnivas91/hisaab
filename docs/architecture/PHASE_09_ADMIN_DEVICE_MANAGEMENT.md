# Phase 09 — Admin Panel, Device Manager and Ad Configuration

## Executive Summary

Phase 09 establishes a protected web-only administration system for Hitasoft within the unified Hisaab monorepo. The admin system operates on real persisted MongoDB records without relying on frontend-only authorization, mock statistics, or hardware device fingerprinting.

---

## 1. Architecture & Security Controls

```
                        Protected Admin Route
                    (/api/v1/admin/*)
                           │
             ┌─────────────┴─────────────┐
             ▼                           ▼
   authenticate Middleware      requireRoles('ADMIN')
  (JWT tokenVersion valid)      (Backend permission check)
             │                           │
             └─────────────┬─────────────┘
                           ▼
                    AdminService
     ┌─────────────────────┼─────────────────────┐
     ▼                     ▼                     ▼
Dashboard Metrics     User Management     Device Management & AdMob
- Real aggregations  - Suspend/Reactivate  - Heartbeat threshold (5m)
- Daily active users - Invalidate tokens   - Random installation UUID
- Android/iOS split  - Last-admin guard   - Sanitized AdMob configs
- Online devices     - Audit logging       - Immutable Audit logs
```

### Key Security Safeguards
1. **Dedicated Backend Authorization**: Every `/api/v1/admin/*` route strictly enforces `authenticate` and `requireRoles('ADMIN')`. Non-admin accounts receive HTTP 403 Forbidden.
2. **Self-Lockout & Last-Admin Protection**: An active administrator cannot suspend their own account, and the system denies suspension if it would leave zero active administrators.
3. **Session Revocation**: Suspending an account or clicking "Revoke Tokens" increments `tokenVersion` and marks all refresh tokens in the database as revoked, instantly disconnecting the user.
4. **Device Installation Isolation**: Mobile devices register with client-generated random UUIDs (`installationId`). No hardware IMEI, MAC address, or invasive identifiers are collected.
5. **Accurate Device Activity Definitions**:
   - **Registered Device**: Any non-revoked installation record in MongoDB.
   - **Online Device**: A device whose authenticated heartbeat was received within the last 5 minutes (`ONLINE_THRESHOLD_MS = 300,000`).
   - **Daily Active Device**: Unique installation with activity today (UTC / IST).
   - **Daily Active User**: Unique distinct `userId` active today, counted separately from devices.
6. **Advertising Configuration Safety**: Public Google AdMob App IDs and Ad Unit IDs are validated against strict regex character rules (`/^[a-zA-Z0-9~_\-\/]+$/`) preventing script injection. Private keys or signing secrets are never exposed.
7. **Immutable Audit Trail**: All administrative changes (`ADMIN_USER_STATUS_CHANGED`, `ADMIN_USER_SESSIONS_REVOKED`, `ADMIN_SHOP_STATUS_CHANGED`, `ADMIN_DEVICE_REVOKED`, `ADMIN_AD_CONFIG_UPDATED`) create un-deletable entries in `AuditLog`.

---

## 2. API Endpoints Implemented

### Admin Portal Namespace (`/api/v1/admin/*`)
- `GET /api/v1/admin/dashboard`: Live system counters (users, stores, online devices, active devices, platform distribution).
- `GET /api/v1/admin/users`: Searchable paginated user directory with role and status filters.
- `POST /api/v1/admin/users/:userId/status`: Suspends or reactivates a user account.
- `POST /api/v1/admin/users/:userId/revoke-sessions`: Terminates all active sessions for a user.
- `GET /api/v1/admin/shops`: Searchable paginated store directory with owner metadata and customer counts.
- `POST /api/v1/admin/shops/:shopId/status`: Suspends or reactivates a store (preserves transactions).
- `GET /api/v1/admin/devices`: Device installation manager with platform and online status filters.
- `POST /api/v1/admin/devices/:deviceId/revoke`: Revokes a device installation.
- `GET /api/v1/admin/ad-config`: Inspects current Google AdMob configuration.
- `POST /api/v1/admin/ad-config`: Updates and publishes AdMob configuration.
- `GET /api/v1/admin/audit-logs`: Searchable paginated administrative audit logs.

### Mobile Device Client Namespace (`/api/v1/devices/*`)
- `POST /api/v1/devices/register`: Binds an authenticated client installation to the user.
- `POST /api/v1/devices/heartbeat`: Heartbeat ping to keep device status online.

---

## 3. Web Admin Console UI

The web-only console is integrated into [`apps/client/src/components/AdminPortalView.tsx`](file:///c:/Users/premn/Downloads/Hisaab/apps/client/src/components/AdminPortalView.tsx) and conditionally accessible via the role-gated top mode bar in [`apps/client/app/index.tsx`](file:///c:/Users/premn/Downloads/Hisaab/apps/client/app/index.tsx):
- **Overview Tab**: Live metric cards displaying user distributions, device counts, and database health.
- **Users Tab**: Searchable directory with action modals to suspend/reactivate accounts or revoke sessions.
- **Shops Tab**: Store manager with status controls.
- **Device Manager Tab**: Device filter by platform (Android/iOS/Web) and online status, with device revocation modal.
- **AdMob Config Tab**: Public AdMob App ID and Banner Ad Unit ID editor with production publishing toggle.
- **Audit Logs Tab**: Chronological audit feed detailing administrative actors, actions, and reasons.

---

## 4. Test & Verification Results

1. **Automated Integration Tests (`npm --workspace=apps/api test`)**:
   - **63 / 63 tests passing across 6 test suites**:
     - `phase09AdminDeviceAd.test.ts` (10 tests)
     - `phase07CustomerInvitation.test.ts` (10 tests)
     - `financialLedger.test.ts` (10 tests)
     - `businessApi.test.ts` (13 tests)
     - `auth.test.ts` (11 tests)
     - `infrastructure.test.ts` (9 tests)
2. **TypeScript Monorepo Compilation (`npm run typecheck`)**:
   - 0 errors across `@hisaab/contracts`, `@hisaab/config`, `@hisaab/api`, and `@hisaab/client`.
3. **Web Production Bundle (`npm --workspace=apps/client run build:web`)**:
   - Production export bundled cleanly in `apps/client/dist`.
