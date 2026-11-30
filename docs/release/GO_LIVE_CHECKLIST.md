# Hisaab Phase 10 — Production Go-Live Checklist

Use this checklist during staging cutover and production go-live ceremonies. Each item requires explicit sign-off by the release engineer or tech lead.

---

## 1. Security & Infrastructure Gate

- [ ] **Database Connection Security**: `MONGODB_URI` enforces TLS/SSL and connects to an authenticated Replica Set (`ssl=true&replicaSet=rs0`).
- [ ] **Secrets Strength**: `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` are cryptographically random strings >= 48 bytes (generated with `openssl rand -base64 48`).
- [ ] **CORS Configuration**: `CORS_ORIGINS` is strictly populated with production domains (e.g., `https://app.hisaab.com,https://admin.hisaab.com`) and contains no wildcards (`*`).
- [ ] **Rate Limiting**: In-memory rate limiting active on `/api/v1/auth/request-otp` and `/api/v1/auth/verify-otp` (10 requests / 15 mins). Nginx front-door throttles applied.
- [ ] **Firewall & Port Shielding**: Ports 27017 (MongoDB) and 4000 (Node API) are bound to `127.0.0.1` and not exposed on public network interfaces.
- [ ] **Process Isolation**: API runs under the unprivileged `hisaab` system user managed by PM2/systemd.
- [ ] **SSL/TLS Certificates**: Valid HTTPS certificates active on `api.hisaab.com`, `app.hisaab.com`, and `admin.hisaab.com` with auto-renewal enabled via Certbot.

---

## 2. Code Quality & Test Suite Gate

- [ ] **TypeScript Typecheck**: Full monorepo passes typecheck with 0 errors (`npm run typecheck`).
- [ ] **API Automated Test Suite**: All 6 test suites and 63 unit/integration tests pass with 0 failures (`npm --workspace=apps/api test`).
- [ ] **Static Web Build**: Static client export bundles cleanly to `apps/client/dist` (`npm --workspace=apps/client run build:web`).
- [ ] **Runtime Dependency Vulnerabilities**: Production dependencies pruned of dev toolchains and verified clean of high/critical vulnerabilities.

---

## 3. Operational & Data Integrity Gate

- [ ] **Automated Backup Schedule**: Automated backup cron script tested and actively snapshotting database archives to off-site cloud storage.
- [ ] **Disaster Recovery Drill**: Restoration dry-run performed on a staging database to verify point-in-time recovery and archive readability.
- [ ] **Logging & Monitoring**: PM2 error and output logs redirected to `/var/log/hisaab/` with logrotate rules configured.
- [ ] **Readiness Probe**: Endpoint `GET /readiness` returns HTTP 200 with `{ "status": "ready", "database": "connected" }`.

---

## 4. Mobile Platforms Gate (Android & iOS)

- [ ] **App Version & Build Code**: Incremented version (e.g. `1.0.0`) and build numbers in `apps/client/app.json`.
- [ ] **Asset Validation**: Verified production app icons, splash screens, and adaptive icons exist and render crisply without placeholders.
- [ ] **API Base URL**: Production mobile client built with `EXPO_PUBLIC_API_URL=https://api.hisaab.com`.
- [ ] **Android Keystore**: Signed with official production keystore and generated as an Android App Bundle (`.aab`).
- [ ] **iOS Distribution**: Signed with valid Apple Distribution Certificate and provisioning profile, matching `com.hisaab.app`.
- [ ] **Store Metadata**: Privacy policy URL, support email, data safety disclosures, and reviewer test credentials uploaded to Google Play Console and App Store Connect.

---

## 5. Post-Deployment Verification (Smoke Tests)

- [ ] **OTP Delivery**: Request and verify OTP on a real mobile number in production.
- [ ] **Customer Profile Flow**: Complete onboarding, update profile name, and query profile details.
- [ ] **Shop & Transaction Ledger**: Create test shop, register customer link, record credit transaction, and verify real-time balance calculations.
- [ ] **Admin Panel Access**: Log into admin panel with super-admin credentials, verify audit trail logs the event, and check device manager views.
- [ ] **Offline / Flaky Network Behavior**: Validate that transient network disconnects do not duplicate financial entries on reconnect.

---

## Go / No-Go Decision

| Role | Name | Status | Signature / Timestamp |
| :--- | :--- | :--- | :--- |
| **Backend & Security Lead** | | [ ] GO / [ ] NO-GO | |
| **Mobile Release Engineer** | | [ ] GO / [ ] NO-GO | |
| **QA / Product Lead** | | [ ] GO / [ ] NO-GO | |
