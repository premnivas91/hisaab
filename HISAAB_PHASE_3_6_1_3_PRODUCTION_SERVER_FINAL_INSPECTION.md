# HISAAB — PHASE 3.6.1.3
## Production Server Final Inspection

**Date:** 2026-11-25  
**Server:** `106.51.0.130` (`appkodes`)  

---

| Check | Status | Evidence |
| --- | --- | --- |
| OS & Arch | **PASS** | `Ubuntu 24.04.1 LTS`, `x86_64` |
| Disk & Memory | **PASS** | `64G` free on `/`, `954Mi` available RAM |
| Node.js / npm / PM2 | **PASS** | `v20.19.5` / `10.8.2` / `6.0.13` |
| Port `3000` | **PASS** | Available (not listening) |
| `/var/www/hisaab/Backend/` | **PASS** | Empty |
| `/var/www/hisaab/Frontend/` | **PASS** | Exists |
| Apache VirtualHost | **PASS** | `/etc/apache2/sites-enabled/hisaab.hitasoft.in.conf` (`:80` only) |
| SSL VirtualHost (`:443`) | **BLOCKED** | No `hisaab.hitasoft.in-le-ssl.conf` found; Certbot/SSL setup needed |
