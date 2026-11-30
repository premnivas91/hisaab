# Hisaab Phase 3.16 — Production frontend deployment

Date: 2026-11-26, about 13:19 UTC

Status: **PASS** for deployment and HTTP checks. Logged-in shop and customer API behavior: **NOT TESTED** (no production session was used).

## 1. Pre-deployment

Phase 3.14 and 3.15 reports were followed. `ShopContext` enables `GET /api/v1/shops` only when `userHasShopOwnerRole` is true (`enabled: isShopOwner`).

- Role test script: **PASS** (`shopContext role tests passed`).
- `NODE_ENV=production` `npx expo export --platform web`: **PASS**, exit 0.
- Production API string in the bundle: `https://hisaab.hitasoft.com` (1).
- `hisaab-local` and port `9099`: 0.
- `SHOP_OWNER` and `/api/v1/customer/shops` remain in the bundle.
- Git commit: **not available** (`git` is not installed in this shell).

## 2. Bundle

File: `entry-42ca76562638b0d05163348cbc1cceac.js`

Size: 2,837,162 bytes

SHA-256: `f55396e3ab74d36507d67777ab378cadee42edeb98bd905f564cb743688ce1c2`

## 3. Backup

`/home/admin_hts/hisaab_backups/frontend-20261126T131900Z.tar.gz`

SHA-256: `c3d14e4637f99fcc837609c73ae2c701dc113e85f52a14d67cce7c6c27498bff`

The archive extracted and contained `index.html`. Earlier backups were kept.

## 4. Destination

`/var/www/hisaab/Frontend/`

Staged at `/home/admin_hts/hisaab-staging-20261126T131900Z`. Staged and live SHA-256 match the local file. Live `index.html` references `entry-42ca76562638b0d05163348cbc1cceac.js`. Files were copied over the document root. The directory was not wiped, and Apache config was not edited.

## 5. HTTP

| URL | Result |
| --- | --- |
| https://hisaab.hitasoft.com/ | PASS 200 |
| https://hisaab.hitasoft.com/retailer | PASS 200 |
| https://hisaab.hitasoft.com/customer | PASS 200 |
| https://hisaab.hitasoft.com/api/v1/health | PASS 200 |
| New bundle | PASS 200, 2,837,162 bytes, SHA-256 matches |

## 6. Browser

Customer login screen rendered: title “Customer Khata Portal – Hisaab”, Sign In present. While signed out, the page made no request whose URL contains `/shops`.

Not tested, because no production login was submitted:

- Customer session does not call `GET /api/v1/shops`
- Customer ledger calls `GET /api/v1/customer/shops`
- Shop-owner session calls `GET /api/v1/shops`
- Empty shop list and a real shop-owner 403
- Retry behavior after 401/403/404

## 7. Infrastructure

- Apache: active
- `hisaab-api` pid unchanged: 927465 (not restarted)
- API health: 200
- No backend, Atlas, Firebase, role, or Apache changes

## 8. Rollback

Not required.

## 9. Limitations

Confirm the 403 loop is gone only after a customer login and a shop-owner login in the browser. This deploy did not do that.
