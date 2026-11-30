# Hisaab Phase 4.5B — Production deployment

Deployed 2026-11-27 11:34 UTC. The Android API URL was not changed. Production `.env` was not edited.

## Process

| Check | Status |
| --- | --- |
| SSH `admin_hts@hisaab.hitasoft.com` | PASS |
| `hisaab-api` before deploy | PASS — online, PID 927465, script `/var/www/hisaab/Backend/dist/server.js`, cwd `/var/www/hisaab/Backend`, Node 20.19.5, 1 restart |
| Local source is the Phase 4.3 backend | PASS — `npx tsc --noEmit` and 5 notification tests passed before emit |
| Local Node vs server Node | PASS with a note — local Node is v24.19.0, server Node is v20.19.5. Emit target is ES2022, which Node 20 runs |
| `dotenv.config()` from the backend working directory | PASS — `src/config/env.ts` |
| Firebase credential present, not printed | PASS — project `hisaab-54f63`, key present |
| `firebase-admin` installed on the server | PASS |
| Compiled notification routes, models, push dispatch, ledger, and invitation services | PASS — verified in the uploaded tree before the swap |

## Backup

PASS. `/home/admin_hts/hisaab_backups/backend-dist-20261127T113407Z.tar.gz` (170K, 173 entries). Previous backups were not overwritten.

## Restart

PASS. Only `hisaab-api` was restarted. New PID **976717**, status online, restart count 2 (one intentional restart). Apache and other PM2 apps were not restarted.

`pm2 restart` was run with `--update-env`. The `.env` file was not modified.

## API

| Check | Status |
| --- | --- |
| `GET /api/v1/health` | PASS — HTTP 200 |
| `GET /api/v1/notifications` without a token | PASS — HTTP 401 `UNAUTHORIZED`, not 404 |
| `POST /api/v1/devices/register` and `/heartbeat` without a token | PASS — HTTP 401, routes still protected |
| Authenticated inbox, token register, token delete | NOT TESTED — no dedicated test-account session was used |
| Firebase Messaging under the backend directory | PASS — `send` is a function, project `hisaab-54f63`. This was a separate Node process reading `.env`, not an HTTP call |
| FCM dispatch | NOT TESTED |
| Notification visible on the Android phone | NOT TESTED |
| Foreground, background, terminated | NOT TESTED |
| Rollback | NOT TESTED — health stayed 200, so the archive was not restored |

The error log still contains older `Cannot find module 'dotenv'` and `MongoDB connection lost` lines from before this restart. The process stayed online and health succeeded after the restart.

Push delivery is not claimed. No tray notification was observed.
