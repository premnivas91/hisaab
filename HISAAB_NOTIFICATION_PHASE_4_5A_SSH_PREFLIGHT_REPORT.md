# Hisaab Phase 4.5A — SSH preflight

Read-only. No build, copy, environment change, PM2 restart, web-server restart, or test notification.

## Access

| Check | Status |
| --- | --- |
| Local SSH config file | FAIL — none under the user profile |
| Existing private key | PASS — `id_ed25519` is present. The key was not printed. |
| Host and user from documentation | PASS — `admin_hts@hisaab.hitasoft.com` |
| SSH login | PASS |
| Remote user | PASS — `admin_hts` |
| Remote hostname | PASS — `appkodes` |

## Process

| Check | Status |
| --- | --- |
| PM2 app `hisaab-api` | PASS |
| Status | PASS — online |
| PID | PASS — 927465 |
| Script | PASS — `/var/www/hisaab/Backend/dist/server.js` |
| Working directory | PASS — `/var/www/hisaab/Backend` |
| This process serves the API | PASS — same path used by earlier production audits, and `GET /api/v1/health` is HTTP 200. Apache was not restarted or re-read in this phase. |

## Source and rollback

| Check | Status |
| --- | --- |
| Git revision | FAIL — `/var/www/hisaab/Backend` is not a git repository |
| Working tree | NOT TESTED — no git metadata |
| Notification route in server source | FAIL — `src/routes/notifications.ts` is not on the server |
| `push-token` in compiled `dist/routes/device.js` | FAIL — string not present |
| `dist/server.js` | PASS — present |
| `src` directory | PASS — present, without the notification route |
| Rollback strategy | PASS as a plan only — `/home/admin_hts/hisaab_backups` exists. Before any later deploy, copy `dist` into a new timestamped archive there. No archive was created in this phase. |

## Firebase

| Check | Status |
| --- | --- |
| Credential present in backend `.env` | PASS — `FIREBASE_SERVICE_ACCOUNT_JSON` is set |
| Project | PASS — `hisaab-54f63` |
| Private key present | PASS — length checked only |
| Service-account email domain | PASS — `hisaab-54f63.iam.gserviceaccount.com` |
| Credential contents printed | PASS — not printed |
| Live process `getMessaging()` | NOT TESTED |

The PM2 process list does not show the Firebase variable in the environment block PM2 injected. The application loads `.env` from its working directory at startup, and phone authentication on this API already uses Firebase Admin. That is not a live messaging send.

## Stop

Preflight is complete. Production was not changed. Wait for approval before deploying.
