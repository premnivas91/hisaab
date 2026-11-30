# Hisaab Phase 4.5 — Deployment

Deployment timestamp: 2026-11-27. Production was not changed.

## Blocker

The PM2 process identity, working directory, Git revision, and Firebase credential presence on the server could not be verified from this machine. There is no reachable SSH session to the host that runs `/var/www/hisaab/Backend`. The deployment stopped before any build, copy, or restart.

## Checks

| Check | Status |
| --- | --- |
| PM2 name, PID, script path, working directory | BLOCKED |
| Process is the one serving hisaab.hitasoft.com | BLOCKED |
| Git revision and working tree on the server | BLOCKED |
| Rollback backup of the current production build | BLOCKED |
| Firebase Admin credentials present for hisaab-54f63 on the live process | BLOCKED |
| Notification routes in the production source on the server | BLOCKED |
| Build and restart of hisaab-api | NOT TESTED |
| GET /api/v1/health | PASS — HTTP 200, service Hisaab, environment production, before any deploy |
| GET /api/v1/notifications without a token | FAIL for the new contract — HTTP 404 `NOT_FOUND`, which is the pre-deploy API |
| Authenticated inbox, push-token, heartbeat | NOT TESTED |
| Firebase initialization under PM2 | NOT TESTED |
| Token registration | NOT TESTED |
| FCM dispatch | NOT TESTED |
| Notification visible on the Android device | NOT TESTED |
| Foreground, background, terminated | NOT TESTED |
| Rollback | NOT TESTED — nothing was deployed |

The Android API URL was not changed.

## Next step

Provide SSH access to the account that owns PM2 `hisaab-api` (`admin_hts` in earlier audits). After the process path and a rollback copy are confirmed, and credentials for project `hisaab-54f63` are present without being printed, the build and a restart of only `hisaab-api` can proceed.
