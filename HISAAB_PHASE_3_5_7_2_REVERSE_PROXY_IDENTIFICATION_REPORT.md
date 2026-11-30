# HISAAB — PHASE 3.5.7.2
## Reverse Proxy Identification Report

**Date:** 2026-11-25  
**Server:** `106.51.0.130` (`appkodes`)  

---

### Results
| Check | Status | Evidence |
| --- | --- | --- |
| Ports `80` / `443` owner | **PASS** | `apache2` is **active** (`nginx`, `caddy`, `haproxy` inactive) |
| Existing Hisaab VirtualHost | **PASS** | `/etc/apache2/sites-enabled/hisaab.hitasoft.in.conf` |
| Existing Hisaab SSL VirtualHost | **BLOCKED** | No `hisaab.hitasoft.in-le-ssl.conf` found; HTTPS (`certbot --apache`) needed before go-live |
