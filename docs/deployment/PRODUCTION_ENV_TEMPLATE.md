# Hisaab — Production Environment Variable Template

This document provides the environment variable template for the Hisaab production deployment on server `106.51.0.130`.

> [!CAUTION]
> **Production Security Rules:**
> 1. Never commit populated `.env` files with real credentials to Git.
> 2. `JWT_SECRET` and `JWT_REFRESH_SECRET` must each be at least 32 characters in production. If shorter, the backend will fail to start.
> 3. `CORS_ORIGINS` must be explicitly defined in production with exact HTTPS origins. An empty value will trigger an application startup error.
> 4. `MONGODB_URI` is strictly required in production mode.
> 5. Never expose `MONGODB_URI` or JWT secrets in client-side bundles or frontend `.env` files.

---

## 1. Backend Environment Template (`apps/api/.env`)

Place this file on the server at `/var/www/hisaab/apps/api/.env`:

```env
# ==============================================================================
# HISAAB API - PRODUCTION ENVIRONMENT CONFIGURATION
# Location: /var/www/hisaab/apps/api/.env
# Permissions: chmod 600 /var/www/hisaab/apps/api/.env
# ==============================================================================

# ------------------------------------------------------------------------------
# Runtime Environment
# ------------------------------------------------------------------------------
NODE_ENV=production

# ------------------------------------------------------------------------------
# Network Binding
# Bind to localhost (127.0.0.1) so Express is only accessible via Nginx reverse proxy.
# Default Port: 3000. If 3000 is used by another application, change to e.g. 3010 or 3050.
# ------------------------------------------------------------------------------
HOST=127.0.0.1
PORT=3000

# ------------------------------------------------------------------------------
# Database Configuration
# MongoDB connection URI (Local mongod service or MongoDB Atlas cluster)
# ------------------------------------------------------------------------------
# Example Local MongoDB with Authentication:
# MONGODB_URI=mongodb://hisaab_user:<STRONG_DB_PASSWORD>@127.0.0.1:27017/hisaab?authSource=hisaab
#
# Example Remote MongoDB Atlas Cluster:
MONGODB_URI=mongodb+srv://<DB_USERNAME>:<DB_PASSWORD>@<CLUSTER_HOST>/hisaab?retryWrites=true&w=majority

# ------------------------------------------------------------------------------
# CORS Allowed Origins
# Comma-separated list of authorized domains.
# Do NOT leave blank in production. Native mobile requests (Android/iOS) do not send
# an Origin header and are automatically accepted by the API.
# ------------------------------------------------------------------------------
CORS_ORIGINS=https://hisaab.example.com,https://api.hisaab.example.com

# ------------------------------------------------------------------------------
# Authentication & JWT Secrets
# REQUIRED: Must be at least 32 characters long.
# Generate cryptographically secure tokens on Linux:
#   openssl rand -hex 32
# ------------------------------------------------------------------------------
JWT_SECRET=REPLACE_WITH_MIN_32_CHAR_CRYPTOGRAPHICALLY_RANDOM_SECRET_KEY_1
JWT_REFRESH_SECRET=REPLACE_WITH_MIN_32_CHAR_CRYPTOGRAPHICALLY_RANDOM_SECRET_KEY_2
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# ------------------------------------------------------------------------------
# SMS Provider Configuration
# Supported options: 'mock' | 'fast2sms' | 'twilio'
# Note: 'mock' only logs OTPs to backend stdout. For live production OTPs, use 'fast2sms'.
# ------------------------------------------------------------------------------
SMS_PROVIDER=fast2sms
SMS_API_KEY=YOUR_FAST2SMS_OR_TWILIO_API_KEY
SMS_SENDER_ID=HISAAB
```

---

## 2. Frontend Web Environment Template (`apps/web/.env`)

During production build of the static web export (`expo export --platform web`), `EXPO_PUBLIC_*` variables are embedded into client JavaScript bundles.

Place this file at `/var/www/hisaab/apps/web/.env` before running `npm run build:web`:

```env
# ==============================================================================
# HISAAB WEB FRONTEND - BUILD-TIME ENVIRONMENT CONFIGURATION
# Location: /var/www/hisaab/apps/web/.env
# ==============================================================================

# Base URL for API calls from browser clients
# This must point to the public Nginx reverse proxy endpoint (HTTPS)
EXPO_PUBLIC_API_URL=https://api.hisaab.example.com
```

---

## 3. Mobile Client Environment Template (`apps/client/.env`)

Used when compiling Android APK/AAB or iOS bundles for distribution:

```env
# ==============================================================================
# HISAAB MOBILE APP - CLIENT ENVIRONMENT CONFIGURATION
# Location: apps/client/.env
# ==============================================================================

# Production public API endpoint
EXPO_PUBLIC_API_URL=https://api.hisaab.example.com
```

---

## 4. Environment Verification Checklist

Before starting the application, ensure:
- [ ] `NODE_ENV` is set to `production`.
- [ ] `HOST` is `127.0.0.1` (to prevent direct internet exposure bypassing Nginx).
- [ ] `PORT` is verified as unused by `ss -tulpn | grep :<PORT>`.
- [ ] `MONGODB_URI` connects successfully via `mongosh "<MONGODB_URI>"`.
- [ ] `JWT_SECRET` string length >= 32 characters (`echo -n "$JWT_SECRET" | wc -c`).
- [ ] `JWT_REFRESH_SECRET` string length >= 32 characters (`echo -n "$JWT_REFRESH_SECRET" | wc -c`).
- [ ] `CORS_ORIGINS` has no trailing slashes and matches the public web domain exactly.
- [ ] File permissions on `/var/www/hisaab/apps/api/.env` are restricted to `600`.
