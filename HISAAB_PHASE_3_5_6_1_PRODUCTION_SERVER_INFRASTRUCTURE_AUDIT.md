# HISAAB — PHASE 3.5.6.1
## Production Server Infrastructure Audit (Read-Only)

**Date:** 2026-11-25  
**Server:** `106.51.0.130` (`admin_hts@106.51.0.130`)  

---

### Verified Server State
| Item | Observed Value | Status |
| --- | --- | --- |
| Hostname | `appkodes` | **PASS** |
| OS & Arch | `Ubuntu 24.04.1 LTS`, `x86_64` | **PASS** |
| Memory | `1.8Gi` total, `954Mi` available | **PASS** |
| Disk (`/`) | `145G` total, `64G` free (`54%` used) | **PASS** |
| Node.js / npm / PM2 | `v20.19.5` / `10.8.2` / `6.0.13` | **PASS** |
| Listening Ports | `80`, `443`, `22`, `3004`, `8003`, `4001`, `4002`, `5010`, `6379`, `3306`, `5432`, `27017` | **PASS** |
| `/var/www/hisaab/Backend/` | Empty (`total 8`) | **PASS** |
| `/var/www/hisaab/Frontend/` | Exists | **PASS** |
| `/usr/sbin/nginx` | Not found at `/usr/sbin/nginx` (another web server/proxy owns `80`/`443`) | **BLOCKED** (needs sudo/root check) |
