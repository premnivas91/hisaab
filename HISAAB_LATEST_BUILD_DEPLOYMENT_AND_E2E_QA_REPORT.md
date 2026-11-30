# Hisaab latest build deployment and E2E QA

Deployment window: 26 Nov 2026, about 09:30–09:44 UTC (15:00–15:14 IST).

## 1. Server environment

| Check | Result |
| --- | --- |
| SSH user | `admin_hts` (uid 1000), key login. No password stored. |
| OS | Ubuntu 24.04, Apache 2.4.58 |
| Disk | `/` 145G, 54% used |
| Memory | 1.8 GiB RAM, swap in use |
| Node | **PASS** — v20.19.5 at `/usr/bin/node` (not Node 12) |
| npm | **PASS** — 10.8.2 (lockfileVersion 3) |
| PM2 | 6.0.13 for `admin_hts` (`/home/admin_hts/.pm2`). Root has a separate PM2 daemon; it was not used. |
| UFW | **NOT TESTED** — `sudo -n` requires a password |
| Other vhosts | Left unchanged |

## 2. Dependency recovery

| Check | Result |
| --- | --- |
| Cause of argon2 failure | **PASS** (diagnosed). `node_modules/.bin/cross-env` and `node-gyp-build` were dangling symlinks. `argon2` install script `cross-env ZERO_AR_DATE=1 node-gyp-build` executed that broken `cross-env` and failed (`sh: 1: cross-env: Permission denied`). This matches the earlier `node-gyp` / `EACCES` reports. npm 6 / Node 12 was not the active toolchain. |
| Install | **PASS** — removed only those dangling links, then `npm install` with Node 20.19.5 / npm 10.8.2. No `--force` or `--legacy-peer-deps`. |
| Engine warning | `firebase-admin@14.5.0` declares `node >= 22`. Install continued on the required Node 20. Runtime was not switched. |
| Argon2 | **PASS** — `require('argon2')` hash and verify succeeded. |
| Typecheck / build | **PASS** after copying missing `/var/www/hisaab/tsconfig.base.json` (`ES2022`, `esModuleInterop`). `tsc --noEmit` and `tsc` succeeded. |

## 3. Backend process

| Check | Result |
| --- | --- |
| PM2 `hisaab-api` | **PASS** — online, user `admin_hts`, restarts `1` (one intentional restart to bind localhost). Saved to `/home/admin_hts/.pm2/dump.pm2`. |
| `DB_MODE` | **PASS** — `atlas`, database name `hisaab`, Atlas URI present (value not printed). |
| JWT / Firebase Admin | **PASS** — variables are set. Values not printed. |
| CORS | `https://hisaab.hitasoft.com`, `http://hisaab.hitasoft.com` |
| Listen address | **PASS** — `HOST=127.0.0.1`, port `3000`. Public `http://106.51.0.130:3000` does not connect. |
| `http://127.0.0.1:3000/api/v1/health` | **PASS** — HTTP 200, `service=Hisaab`, `status=healthy`, `environment=production`. |
| MongoDB | **PASS** — process log: `MongoDB connection established successfully`. Health JSON does not include a separate database field. |
| Unrelated PM2 apps | Not restarted. |

## 4. Apache proxy

| Check | Result |
| --- | --- |
| Active SSL vhost | `/etc/apache2/sites-enabled/hisaab.hitasoft.in-le-ssl.conf` |
| Current `/api/` target | **PASS** — updated 26 Nov 2026 09:48 UTC to `http://127.0.0.1:3000/api/`. Backup: `/etc/apache2/sites-available/hisaab.hitasoft.in-le-ssl.conf.bak-20261126`. `/health` and `/ready` still point at port 8003. |
| `https://hisaab.hitasoft.com/api/v1/health` | **PASS** — HTTP 200, `service=Hisaab`, `status=healthy`, `environment=production`. |
| Configtest / reload | **PASS** — `Syntax OK`, then `systemctl reload apache2`. |
| OPTIONS / CORS | **PASS** — preflight from `https://hisaab.hitasoft.com` returns `Access-Control-Allow-Origin: https://hisaab.hitasoft.com`. |

Required change, not applied:

```
ProxyPass        /api/ http://127.0.0.1:3000/api/
ProxyPassReverse /api/ http://127.0.0.1:3000/api/
```

`/health` and `/ready` on this vhost still point at port 8003. Hisaab’s health path is `/api/v1/health`, so those two lines were not changed.

## 5. Frontend

| Check | Result |
| --- | --- |
| Source | Local `FRONTEND` Expo ~58.0.17, React Native 0.88.0, React 19.3.0 |
| API base | **PASS** — `EXPO_PUBLIC_API_URL=https://hisaab.hitasoft.com`. Bundle contains that origin. No `localhost:3000` and no `http://106.51.0.130`. |
| Secrets in bundle | **PASS** — the only `BEGIN PRIVATE KEY` hit is an admin form placeholder, not a service-account file. |
| Typecheck | **PASS** — `tsc --noEmit` |
| Lint | **NOT TESTED** — no lint script in `FRONTEND/package.json` |
| Export | **PASS** — `expo export --platform web`. Bundle `entry-1dd1e29a9afabc783d88233962267b9a.js`. 18 static routes. |
| Backup | **PASS** — `/home/admin_hts/hisaab-backups/frontend-20261126T0938.tar.gz` (799K) |
| Deploy | **PASS** — static `dist` extracted into `/var/www/hisaab/Frontend`. `chown` to `www-data` failed without sudo; files are `admin_hts:admin_hts` mode `664` and Apache can read them. |
| `/` | **PASS** — HTTP 200 |
| `/retailer` and `/customer` | **PASS** after adding `/var/www/hisaab/Frontend/.htaccess` so extensionless paths map to `*.html`. Before that, Apache returned 404 for `/retailer` and `/customer` (`/retailer.html` was already 200). |
| Login through the website | **BLOCKED** — public `/api/` still reaches port 8003. Test mobile and PIN were not entered. |

## 6. React hydration

Static `index.html` is rendered with the mobile tree: it does not contain the desktop strings `Features` or `Shop Owner Login`. `LandingPageView` called `useWindowDimensions()` during render, so a desktop browser’s first paint built a different tree than the static HTML (React hydration mismatch, minified #418).

`useResponsive` / `ThemeContext` already delayed viewport and color scheme until after mount. The landing page did not.

Fix: on web, `LandingPageView` keeps width `0` (mobile tree) until `useEffect`, then applies the real viewport. That matches the exported HTML and the first client render. Production bundle was rebuilt and deployed.

| Check | Result |
| --- | --- |
| Homepage in browser (1920px) | Page title and body render. Desktop nav text is present after mount. |
| Console absence of #418 on `/`, `/retailer`, `/customer` | **NOT TESTED** — DevTools console hook did not attach. Do not treat this as a pass. |
| `/retailer` body | Renders “Welcome Back” / mobile + PIN sign-in. |

## 7. Login, retailer, customer

| Check | Result |
| --- | --- |
| Credential entry | **NOT TESTED** — waiting for the test mobile number and PIN on the login screen |
| Login API via HTTPS | **PASS** for routing — `https://hisaab.hitasoft.com/api/v1/health` is Hisaab. Sign-in with the test account is still **NOT TESTED**. |
| Invalid credentials, logout, session persistence | **NOT TESTED** |
| Retailer dashboard and customer dashboard | **NOT TESTED** |
| Creating or changing financial records | Not done |
| OTP / paid providers | Not triggered. Backend log still says production is using the mock SMS provider. |

## 8. Security

| Check | Result |
| --- | --- |
| HTTPS | Site responds on 443 with the Let’s Encrypt vhost for `hisaab.hitasoft.com`. Certificate expiry date **NOT TESTED**. |
| Public port 3000 | **PASS** — connection refused from outside after bind to `127.0.0.1` |
| MongoDB public access | Atlas only. Local `27017` listens on `127.0.0.1`. |
| PM2 user | **PASS** — `admin_hts` |
| Preferred API URL `https://hisaab.hitasoft.com/api/` | **PASS** |

## 9. Remaining work

1. Enter the test mobile number and PIN on `https://hisaab.hitasoft.com/retailer` and `/customer` (do not send them in chat).
2. Re-check the browser console on `/`, `/retailer`, and `/customer` for React #418.

Full deployment is **not** complete while the public API proxy and login tests remain unresolved.
