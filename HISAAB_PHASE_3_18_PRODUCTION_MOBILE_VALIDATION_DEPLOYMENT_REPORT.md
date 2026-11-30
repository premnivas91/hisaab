# Hisaab Phase 3.18 — Production deployment of Indian mobile validation

Date: 2026-11-27, 05:45–05:50 UTC (about 11:15–11:20 IST)

Status: **ROLLED BACK**. The new frontend was copied, public pages returned HTTP 403, and the Phase 3.17 frontend backup was restored. Production is again serving the previous bundle. Indian mobile validation is **not** live.

## 1. Phase 3.17 source verification — PASS

`HISAAB_PHASE_3_17_INDIAN_MOBILE_VALIDATION_REPORT.md` was read. These files contain the Phase 3.17 implementation:

- `packages/ui/src/auth/indianMobile.ts`
- `packages/ui/src/components/IndianMobileField.tsx`
- `packages/ui/src/components/AuthView.tsx` (login, registration, and forgot-PIN use `IndianMobileField`)
- `packages/ui/src/auth/indianMobile.test.ts`

## 2. Tests and TypeScript

| Check | Result |
| --- | --- |
| `node --experimental-strip-types packages/ui/src/auth/indianMobile.test.ts` | **PASS** (`indian mobile validation tests passed`, exit 0) |
| `npx tsc --noEmit -p apps/web/tsconfig.json` | **PASS** (exit 0) |
| UI package Firebase declaration errors (TS7016 on `firebase/app` and `firebase/auth` in `apps/client/src/services/firebase.web.ts`) | Still the known Phase 3.17 issue. Not re-run as a gate. No dependency upgrade was attempted. |

## 3. Production build — PASS

`NODE_ENV=production` and the existing `FRONTEND/.env` public web settings were used.

`npm --workspace=apps/web run build:web` (`expo export --platform web`) — **PASS**, exit 0.

| Check | Result |
| --- | --- |
| Production API URL `https://hisaab.hitasoft.com` in the bundle | **PASS** (1 occurrence) |
| Local API hosts (`localhost:3000`, `127.0.0.1:3000`, `192.168.x.x:3000`) | **PASS** (0) |
| Firebase emulator flag or port `9099` | **PASS** (0) |
| Validation copy “Enter a valid Indian mobile number starting with 6, 7, 8 or 9.” | **PASS** (present) |
| `index.html` references the new bundle | **PASS** in the local export |

## 4. Bundle

| Field | Value |
| --- | --- |
| Filename | `entry-367e2b0bf4a2c744572df929b2ed2b6b.js` |
| Size | 2,826,317 bytes |
| SHA-256 | `ef3957158c006d51e149c892df226fab03b6df96e0440ac4b3a23319d0c9a6f3` |

This bundle is **not** the file production is serving after rollback.

## 5. Backup — PASS

Path: `/home/admin_hts/hisaab_backups/frontend-20261127T054538Z.tar.gz`

Size: 2,003,656 bytes

SHA-256: `5743fe8c7ac72c17baf10ad17a74691c118d00e418a15a2f9a41042f7bcab78b`

The archive was listed and extracted, and `Frontend/index.html` was present. Earlier backups were left in place. Directory mode in the archive is `drwxrwxr-x`.

## 6. Destination

`/var/www/hisaab/Frontend/`

Staged at `/home/admin_hts/hisaab-staging-20261127T054538Z`. Files were copied over the document root. The directory was not wiped. Apache, SSL, and backend files were not edited.

## 7. Local-to-production hash comparison — PASS, then rolled back

Immediately after the copy, the live file matched the local build:

`ef3957158c006d51e149c892df226fab03b6df96e0440ac4b3a23319d0c9a6f3`

`index.html` referenced `entry-367e2b0bf4a2c744572df929b2ed2b6b.js`.

The copy also set `Frontend`, `Frontend/_expo`, and `Frontend/assets` to mode `0700` (`drwx------`). Apache then returned 403: “Server unable to read htaccess file, denying access to be safe.” `.htaccess` itself stayed mode `0664`. The previous live tree was `0775` (`drwxrwxr-x`), which Apache can traverse.

## 8. HTTP verification

During the failed deploy (from the server, browser user agent):

| URL | Result |
| --- | --- |
| https://hisaab.hitasoft.com/ | **FAIL** 403 |
| https://hisaab.hitasoft.com/retailer | **FAIL** 403 |
| https://hisaab.hitasoft.com/customer | **FAIL** 403 |
| https://hisaab.hitasoft.com/api/v1/health | **PASS** 200 |
| New bundle URL | **FAIL** 403 |

After rollback:

| URL | Result |
| --- | --- |
| https://hisaab.hitasoft.com/ | **PASS** 200 |
| https://hisaab.hitasoft.com/retailer | **PASS** 200 |
| https://hisaab.hitasoft.com/customer | **PASS** 200 |
| https://hisaab.hitasoft.com/api/v1/health | **PASS** 200 |
| Previous bundle `entry-42ca76562638b0d05163348cbc1cceac.js` | **PASS** 200 |

`index.html` again references `entry-42ca76562638b0d05163348cbc1cceac.js`.

## 9. Browser validation — NOT TESTED

Login, registration, and Forgot PIN were not exercised in a browser. The new bundle was not left on the public site, and no OTP was sent. No console-error check was run against the new validation UI.

## 10. Infrastructure — PASS

| Check | Result |
| --- | --- |
| Apache | **PASS** — active before and after |
| `hisaab-api` | **PASS** — online, pid `927465`, restarts `1`, uptime unchanged (created 2026-11-26 09:36:43 UTC). Not restarted. |
| API health | **PASS** — HTTP 200 |
| Other PM2 apps | **PASS** — none restarted |
| Backend, MongoDB, Firebase, roles, Apache config | **PASS** — untouched |

## 11. Rollback — PASS

Trigger: public HTML and the new bundle returned HTTP 403 because the copied directories were not traversable by Apache.

Action: extracted `/home/admin_hts/hisaab_backups/frontend-20261127T054538Z.tar.gz` onto `/var/www/hisaab`. Directory mode returned to `drwxrwxr-x`. Unreferenced files added by the failed copy were then removed: `Frontend/_expo/static/js/web/entry-367e2b0bf4a2c744572df929b2ed2b6b.js` and `Frontend/assets/__node_modules/`. Homepage, retailer, customer, and API health returned HTTP 200. Apache stayed active. `hisaab-api` stayed pid `927465`.

## 12. What was not changed

Backend source, backend deploy, MongoDB, users, roles, Super Admin, Firebase, reCAPTCHA, Apache virtual hosts, SSL, DNS, firewall, and PM2 were not changed. No OTP or financial transaction was submitted.

## 13. Remaining limitations

Production does not include Phase 3.17 validation. A later deploy must copy the export without tightening directory permissions (keep `0755` or `0775` on directories so Apache can read `.htaccess`). The UI package Firebase `TS7016` errors from Phase 3.17 are still unresolved and were left alone.
