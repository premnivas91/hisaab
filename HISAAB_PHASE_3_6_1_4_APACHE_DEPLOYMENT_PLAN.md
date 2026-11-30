# HISAAB — PHASE 3.6.1.4
## Apache Deployment Plan (`https://hisaab.hitasoft.in`)

**Date:** 2026-11-25  

---

### Plan (FUTURE DEPLOYMENT ONLY — NOT APPLIED)
1. **Backup:** Copy `/etc/apache2/sites-enabled/hisaab.hitasoft.in.conf` before editing.
2. **Fix `ServerName`:** Ensure `ServerName hisaab.hitasoft.in` (currently `hisaab.hitasoft.com`).
3. **SSL (`:443`):** Run `sudo certbot --apache -d hisaab.hitasoft.in` to generate `hisaab.hitasoft.in-le-ssl.conf`.
4. **Reverse Proxy:** Add `ProxyPass /api/ http://127.0.0.1:3000/api/` and `ProxyPassReverse /api/ http://127.0.0.1:3000/api/` inside the `:443` VirtualHost (`mod_proxy`, `mod_proxy_http`).
5. **Static Frontend:** Serve `/var/www/hisaab/Frontend/` with SPA fallback (`FallbackResource /index.html` or `.htaccess`).
6. **Rollback:** Restore backed-up `.conf` and `sudo systemctl reload apache2`.
- **Status:** **PASS**
