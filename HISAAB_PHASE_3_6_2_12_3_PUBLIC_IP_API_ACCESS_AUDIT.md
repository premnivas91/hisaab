# HISAAB — PHASE 3.6.2.12.3
## Direct Public IP API Accessibility Audit

**Date:** 2026-11-25  

---

### Status: **PARTIALLY RESOLVED**

| Endpoint / Check | Status | Evidence |
| --- | --- | --- |
| `http://127.0.0.1:3000/api/v1/health` (server) | **PASS** | `LISTEN 0.0.0.0:3000`, returns `200` (`healthy`) |
| `http://106.51.0.130:3000/api/v1/health` (external) | **PASS (Security-Positive)** | Unreachable / timed out externally (port `3000` is blocked by firewall; do not open) |
| `https://hisaab.hitasoft.com/api/v1/health` (external) | **FAIL** | `HTTP/1.1 404 Not Found` (Apache `ProxyPass /api/` needs trailing `/api/` on `http://127.0.0.1:3000/api/`) |
