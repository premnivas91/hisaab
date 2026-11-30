# Hisaab — Project completion and production readiness

**Date:** 2026-11-24  
**Company:** Hitasoft Technology Solutions Pvt Ltd  
**Server:** `106.51.0.130` (`appkodes`, Ubuntu 24.04.1), SSH account `admin_hts`  
**Application directory:** `/var/www/hisaab`  
**Atlas cluster:** `hisaab.jej9sx4.mongodb.net`  
**Database name:** `hisaab`  
**Overall launch status:** **NOT READY**  
**Phase 3.4 database migration:** **BLOCKED**

No database password is recorded in this report. No other website on the server was changed. Nothing was deployed.

---

## 1. Project architecture

The workstation repository has two API trees:

| Tree | Role |
|---|---|
| `BACKEND/` | Current API. Express, Mongoose, JWT, mobile PIN, OTP registration and recovery, shops, customers, credit, payments, disputes, notifications, audit logs, devices, Google Ads and Analytics config. This is the tree under test. |
| `apps/api/` | Older copy. PM2 previously started this tree. It does not contain the newer PIN route set. |

The web app is `FRONTEND/` (Expo / React Native web). On the server, published pages are already in `/var/www/hisaab/Frontend/`. `/var/www/hisaab/Backend/` is an empty directory. The live API is not that empty folder. The source of the API is the repository `BACKEND/` folder, and it has not been deployed in this pass.

HTTP entry points in `BACKEND/src/app.ts`:

- `GET /health`
- `GET /api/v1/health`
- `GET /api/v1/ready` (returns 503 until MongoDB is connected)
- `/api/v1/auth`, `/shops`, `/customer`, `/me`, invitations, admin, and device routes

MongoDB is opened only from `MONGODB_URI` in the environment (`BACKEND/src/config/env.ts` and `database.ts`). The value is not printed.

---

## 2. Frontend completion status

**PARTIALLY COMPLETED**

The production folder contains `index.html`, shop, customer, admin, invite, help, and legal pages. Biometric login is not implemented in the application source. `expo-local-authentication` is present only as a dependency package, not as a Hisaab screen.

Screen-by-screen checks in a browser (registration, login, shop login, customer create, payments, reports, admin, devices) were **NOT TESTED** in this pass. A new frontend production build was **NOT TESTED**. The files already on the server were left as they are.

---

## 3. Backend completion status

**PARTIALLY COMPLETED**

Routes and services exist for the areas listed in the phase brief: PIN login, OTP register and recovery, JWT refresh, roles, shops, customers, credit, payments, disputes, notifications, audit logs, devices, and Google configuration models.

Two test failures were fixed in the repository only:

- Refresh-token reuse stays HTTP 403 with code `REFRESH_TOKEN_REUSED`. The older auth test expected 401. The test was aligned with the newer security test, which already required 403.
- `runReconciliation` was imported from `BACKEND/src/scripts/reconcileCustomerIdentities.ts`, but the file lived in `BACKEND/scripts/`. A copy was placed on the import path.

The API was not started on the production server.

---

## 4. API testing results

**PARTIALLY COMPLETED**

Command: `npm test` in `BACKEND/`.

| Run | Result |
|---|---|
| Full suite before the two fixes | 21 suites passed, 2 failed. 328 tests passed, 1 failed. One suite did not start. |
| `tests/auth.test.ts` and `tests/customerAccountLinking.test.ts` after the fixes | **PASSED.** 32 tests. |

The full suite was not re-run after the fix. The other 21 suites had already passed in the same session. Live calls against `106.51.0.130` were **NOT TESTED**.

---

## 5. Authentication testing results

**PARTIALLY COMPLETED**

Jest covers OTP, PIN login, PIN recovery, Firebase exchange, role checks, and refresh-token reuse. Those tests use an in-memory or local test database and mock SMS. They do not use production customer records.

Biometric login: **NOT TESTED** (no application flow found).  
Production login against Atlas: **NOT TESTED**.

---

## 6. Database connectivity status

**FAILED** for authenticated use. **COMPLETED** for the unauthenticated network check.

From the production server, with no password in the command:

- DNS SRV returned three Atlas shard hosts.
- `db.runCommand({ ping: 1 })` returned `{ ok: 1 }` on database `hisaab`.
- The session had no authenticated user.
- `listCollections` returned `not authorized on hisaab`.

`/var/www/hisaab/Backend/.env` is **absent**. No server credential was available to retry authentication without printing secrets. Collection names, counts, sizes, and indexes remain **NOT TESTED**.

---

## 7. Database migration status

**BLOCKED**

Phase 3.4 must not start. There is no authenticated inventory and no verified backup source. This pass did not drop, import, export, reindex, or rewrite production data.

The 17 expected application collections are still only a source-code list. They were not compared with Atlas.

---

## 8. Security audit

| Item | Status |
|---|---|
| Secrets written into Git or this report | Not done |
| Existing passwords printed | Not done |
| Password rotation | **Deferred by the project owner** until project completion. Not requested again as a development stop. |
| Atlas allowlist limited to `106.51.0.130/32` | **NOT TESTED** (the network path works; the allowlist screen was not opened) |
| Unauthenticated ping succeeds, data list does not | Recorded. Atlas is reachable and locked for reads. |
| Refresh reuse | Returns 403 and revokes the token family |
| Request logs | Log method, path, and status. They do not log bodies or the Authorization header |
| Other sites on the server | Not modified |

---

## 9. Deployment readiness

**BLOCKED** for a production API launch. Files were prepared in the repository and were not applied on the server.

| Item | Status |
|---|---|
| PM2 file `ecosystem.config.cjs` | Updated so `cwd` is `./BACKEND` instead of `./apps/api`. Not started on the server. |
| Nginx template `docs/deployment/hisaab.conf` | Static root corrected from `/var/www/hisaab/apps/web/dist` to `/var/www/hisaab/Frontend`. Server names are still the placeholders `api.hisaab.example.com` and `app.hisaab.example.com`. Live Nginx was not edited. |
| Health checks | `GET /health` and `GET /api/v1/ready` exist. Ready depends on MongoDB. |
| Error logging | API errors are hidden in production responses. PM2 log paths are `/var/log/hisaab/`. Those directories were not created on the server. |
| Rollback notes | Already in `docs/deployment/ROLLBACK_PLAN.md`. Not executed. |
| Backup script | `BACKEND/scripts/backupDatabase.ts` exists. It was not run. |
| Frontend already on the server | Present. Not rebuilt. |

Do not point Nginx at port 3000 until that port is confirmed free. Other applications are using this machine.

---

## 10. Outstanding issues

1. Authenticated Atlas access is **FAILED**. Inventory and migration stay blocked.
2. Production API is not deployed. `/var/www/hisaab/Backend/` is empty.
3. Nginx template still uses example host names and has not been installed.
4. Browser flows and a fresh frontend production build were **NOT TESTED**.
5. Biometric login is not built.
6. `apps/api` and `BACKEND` can drift. PM2 must use `BACKEND` when a deploy is later approved.
7. Full Jest was not repeated after the two fixes. The two formerly failing suites passed on their own.

---

## 11. Deferred password rotation

The project owner deferred rotation of the previously exposed database password until project completion. Development continued without that rotation. The old password was not read, printed, or reused. When launch is near, rotation is still required before real customer data is trusted on Atlas. It is not a task for this development pass.

---

## 12. Final production launch checklist

| Step | Status |
|---|---|
| SSH as `admin_hts` without touching other sites | **COMPLETED** |
| Atlas network ping `{ ok: 1 }` | **COMPLETED** |
| Authenticated database user can list `hisaab` | **FAILED** |
| Live collection inventory versus 17 models | **NOT TESTED** |
| Authoritative backup | **BLOCKED** |
| Phase 3.4 | **BLOCKED** |
| Backend automated tests | **PARTIALLY COMPLETED** (328 passed before the fix; the 2 repaired suites passed afterward) |
| Frontend production rebuild | **NOT TESTED** |
| End-to-end registration, login, payments, admin | **NOT TESTED** |
| PM2 and Nginx applied on the server | **NOT TESTED** |
| Password rotation before go-live | **Deferred** |
| Safe to call the project production-ready | **No** |

---

## What the owner needs to know

The application code and its automated tests are in good shape for continued development. The live database cannot be read yet, the API is not running on the server, and the website in `/var/www/hisaab/Frontend/` was not retested in a browser. Do not treat Hisaab as launched.
