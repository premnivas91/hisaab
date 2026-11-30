# Hisaab Phase 3.12 — Frontend production deployment

Date: 2026-11-26

Final status: **PASS**

Backend, Atlas, Firebase credentials, and Apache were not changed. `hisaab-api` was not restarted. The file on the desktop named `google-services.json` was not deployed.

## 1. Local source and build

- App: `FRONTEND/`, Expo SDK ~58.0.17
- `FRONTEND/.env` API URL: `https://hisaab.hitasoft.com`
- `FRONTEND/.env.development` is loaded only for Expo development. Production export used `NODE_ENV=production`, so the emulator flag and local API were not applied.
- Frontend `tsc --noEmit`: pass
- `npx expo export --platform web`: pass, exit 0

The expected filename `entry-367fac8e1ea6c6eaf5a40d883b860059.js` was an older local export. Source changed after that file was built, so the export was rebuilt and not renamed.

**Deployed bundle:** `entry-ae4da65b306c5e2434ccd4beff77adfe.js`

SHA-256: `4ccd71097fe418eac7122bb522180a8d38065d7e53e55a2f0362a3168f37bd8f`

Size: 2,835,934 bytes

The bundle sets the API base to `https://hisaab.hitasoft.com`. It does not contain `hisaab-local` or port `9099`. The strings `127.0.0.1` and `localhost` appear only inside the client’s denylist that rejects a non-HTTPS API URL. `BEGIN PRIVATE KEY` appears once as the admin-form placeholder, not a service account.

Manifest: `FRONTEND/dist-manifest.json` (41 files).

## 2. Pre-deployment

- SSH user: `admin_hts` on `106.51.0.130`
- Disk: 64G free (54% used)
- Document root: `/var/www/hisaab/Frontend` (Apache `hisaab.hitasoft.com`, ports 80 and 443)
- Previous live bundle: `entry-1dd1e29a9afabc783d88233962267b9a.js`
- `hisaab-api`: online, pid 927465, uptime about 3 hours, script `/var/www/hisaab/Backend/dist/server.js`
- Local API health: HTTP 200
- Apache: active

## 3. Backup

Path: `/home/admin_hts/hisaab_backups/frontend-20261126T124700Z.tar.gz`

SHA-256: `cbaba28fb5cdc1babe05182b93665742b204a4ecfdfdd8d3ac8d887ab9ca0a1b`

The archive lists and extracts. Extracted `index.html` was present. Older backup directories under that folder were left in place.

## 4. Staging and promotion

Staging: `/home/admin_hts/hisaab-staging-20261126T124700Z`

Staged bundle SHA-256 matched the local file. `index.html` referenced `entry-ae4da65b306c5e2434ccd4beff77adfe.js`. `retailer.html` was present.

Files were copied onto `/var/www/hisaab/Frontend` without deleting the directory, so the existing `.htaccess` and Apache config stayed. Promotion time: 2026-11-26 about 12:47 UTC.

## 5. Live checks

| URL | Result |
| --- | --- |
| https://hisaab.hitasoft.com/ | HTTP 200, references `entry-ae4da65b306c5e2434ccd4beff77adfe.js` |
| https://hisaab.hitasoft.com/retailer | HTTP 200 |
| https://hisaab.hitasoft.com/customer | HTTP 200 |
| https://hisaab.hitasoft.com/api/v1/health | HTTP 200 |
| New bundle URL | HTTP 200, 2,835,934 bytes, SHA-256 matches the manifest |

Apache stayed active. `hisaab-api` stayed online. No rollback was required.

## 6. Browser smoke

- Homepage rendered (Hisaab Home, footer links).
- Retailer title: Shop Owner Portal – Hisaab. Mobile field accepted `9000000001`. Sign In, Forgot PIN, and Create an account were on the page.
- Customer title: Customer Khata Portal – Hisaab, with the same PIN login fields.
- No login was submitted. No account was created.
- React hydration warning #418 was not confirmed in the console. Status: **not tested**.

## 7. Warnings

- The live bundle name is `entry-ae4da65b306c5e2434ccd4beff77adfe.js`, not `entry-367fac8e…`.
- Phone OTP on the website still depends on Firebase reCAPTCHA. This deploy did not change Firebase.

## 8. Rollback

Not used. Restore command if needed:

`tar -C /var/www/hisaab/Frontend -xzf /home/admin_hts/hisaab_backups/frontend-20261126T124700Z.tar.gz`
