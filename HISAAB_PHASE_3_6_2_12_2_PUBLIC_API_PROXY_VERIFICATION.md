# HISAAB — PHASE 3.6.2.12.2
## Public API Proxy Verification

**Date:** 2026-11-25  

---

- **`https://hisaab.hitasoft.com/api/v1/health`:** **FAIL** (`HTTP/1.1 404 Not Found` with Express Helmet headers `X-Request-Id`, `Content-Security-Policy`, `Cross-Origin-Opener-Policy`).
- **`http://hisaab.hitasoft.com/api/v1/health`:** **FAIL** (`HTTP/1.1 404 Not Found`, Apache 404).
- **Diagnosis:** Apache is proxying `/api/` to `http://127.0.0.1:3000/` instead of `http://127.0.0.1:3000/api/`, stripping `/api` from the path.
- **Required Fix:** Update `ProxyPass /api/ http://127.0.0.1:3000/api/` and `ProxyPassReverse /api/ http://127.0.0.1:3000/api/` in the `:443` VirtualHost and reload Apache.
