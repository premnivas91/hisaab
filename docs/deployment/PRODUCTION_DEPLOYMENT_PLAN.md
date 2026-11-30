# Hisaab — Production Deployment Plan (Server `106.51.0.130`)

This document defines the production deployment plan for the Hisaab financial ledger application onto target Linux server `106.51.0.130` under target directory `/var/www/hisaab/`.

> [!IMPORTANT]
> **Co-Hosted Server Boundary Protection**
> Other live production applications are actively running on server `106.51.0.130`. Under no circumstances should global settings be modified, unrelated services be restarted, or listening ports be bound blindly without pre-validation.

---

## 1. Project Architecture & Detected Stack

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Monorepo Manager** | npm workspaces | Configured at root `package.json` (`apps/*`, `packages/*`) |
| **Backend Framework** | Node.js + Express 4.19 | TypeScript, compiled to `apps/api/dist/server.js` |
| **Shared Contracts** | `@hisaab/contracts` | TypeScript schema models and API types |
| **Database** | MongoDB | Mongoose 8.24, with strict session/transaction ledger integrity |
| **Web Frontend** | Expo Router (Web) | React Native Web / React 19, exported to static SPA in `apps/web/dist` |
| **Mobile Clients** | React Native / Expo 58 | Android & iOS client applications in `apps/client` |
| **Process Manager** | PM2 | Dedicated cluster/fork mode under process name `hisaab-api` |
| **Reverse Proxy** | Nginx | Dedicated server block in `/etc/nginx/sites-available/hisaab.conf` |

---

## 2. Deployment Manifest

### 2.1 Artifacts & Files Required for Production
- Root files: `package.json`, `package-lock.json`, `tsconfig.base.json`
- `packages/contracts/` (Source and compiled dist)
- `packages/config/` (Source and compiled dist)
- `packages/ui/` (Shared component library)
- `apps/api/` (Backend service source, configs, package.json, compiled `dist/`)
- `apps/web/` (Expo Router web configuration and compiled `dist/` static files)
- Deployment configuration: `ecosystem.config.cjs`

### 2.2 Files Strictly Excluded from Deployment
- Local secrets: `.env`, `.env.local` from local developer machines
- Development caches: `.expo/`, `.turbo/`, `node_modules/` (must be freshly installed via `npm ci` on server or artifact pipeline)
- Android native artifacts: `apps/client/android/app/build/`, `.gradle/`, `.cxx/`, debug keystores
- Test coverage & logs: `coverage/`, `*.log`, temporary scratch files

### 2.3 Required Node.js & Tooling Versions
- **Node.js**: `>= 18.0.0` (Recommended: `v20.x LTS` or `v22.x LTS`)
- **npm**: `>= 9.0.0`
- **PM2**: Latest global install (`npm install -g pm2`)

---

## 3. Co-Hosted Server Protection (Server `106.51.0.130`)

To protect existing applications currently active on `106.51.0.130`, every deployment step adheres to the following rules:

### 3.1 Listening Port Protection
Default proposed port for Hisaab API is `3000`. Before binding, execute:
```bash
sudo ss -tulpn | grep -E ':(3000|3010|3050)'
```
- If port `3000` is currently bound to another application, automatically fall back to an available port (e.g. `3010` or `3050`).
- Update `PORT=<AVAILABLE_PORT>` in `/var/www/hisaab/apps/api/.env` and the Nginx `proxy_pass http://127.0.0.1:<AVAILABLE_PORT>;` block.

### 3.2 Process Manager Isolation
- The backend process is registered uniquely as **`hisaab-api`**.
- **NEVER** run `pm2 reload all`, `pm2 restart all`, or `pm2 delete all`.
- Target **only** the Hisaab process: `pm2 start ... --name hisaab-api` and `pm2 restart hisaab-api`.

### 3.3 Nginx Server Block Isolation
- Create an isolated configuration file: `/etc/nginx/sites-available/hisaab.conf`.
- Do **NOT** modify `/etc/nginx/nginx.conf` or existing virtual hosts in `/etc/nginx/sites-available/`.
- Always run `sudo nginx -t` before executing `sudo systemctl reload nginx`.

### 3.4 Isolated Log Directories
Store application logs separately to prevent disk conflicts:
- Application PM2 logs: `/var/log/hisaab/api-out.log` and `/var/log/hisaab/api-error.log`
- Nginx access & error logs: `/var/log/nginx/hisaab_access.log` and `/var/log/nginx/hisaab_error.log`

---

## 4. MongoDB Safety & Ledger Integrity

Hisaab is a financial ledger application tracking customer udhaar (credit) and jama (payments).

1. **Non-Destructive Database Connectivity**:
   - Connection is managed by Mongoose with safety handlers in `apps/api/src/config/database.ts`.
   - Credentials and connection strings are masked from console outputs and logs.
2. **Zero Automated Destructive Migrations**:
   - No migration scripts drop collections or alter records automatically during startup.
   - Script `reconcileCustomerIdentities.ts` is explicitly excluded from CI/CD and deployment hooks.
3. **Database Readiness Probe**:
   - `GET /api/v1/ready` checks MongoDB `readyState === 1` ('connected').
   - If MongoDB fails or disconnects, this endpoint responds with `503 Service Unavailable`, alerting the health monitor without crashing the Node.js process.

---

## 5. Pre-Deployment Build Validation Results

The repository was audited and built locally with the following verified outcomes:

| Check | Tool / Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| **Type Checking** | `npm run typecheck` | **PASS (0 errors)** | Verified across all workspaces (`api`, `client`, `web`, `config`, `contracts`, `ui`) |
| **Backend Test Suite** | `npm --workspace=apps/api test` | **PASS (12/12 suites, 157/157 tests)** | Auth, Ledgers, Credits, Payments, Balance calculations all passed |
| **Backend Compilation** | `npm run build:api` | **PASS (0 errors)** | Compiled to `apps/api/dist/server.js` |
| **Contracts Compilation** | `npm run build:contracts` | **PASS (0 errors)** | Exported types to `packages/contracts/dist/` |
| **Web Production Export**| `npm run build:web` | **PASS (0 errors)** | Generated static bundle in `apps/web/dist/` (assets, entry JS, HTML routes) |

---

## 6. Server Configuration Templates

### 6.1 PM2 Configuration (`/var/www/hisaab/ecosystem.config.cjs`)

```javascript
module.exports = {
  apps: [
    {
      name: 'hisaab-api',
      cwd: '/var/www/hisaab/apps/api',
      script: 'dist/server.js',
      instances: 1, // Or 2 for cluster mode
      exec_mode: 'fork',
      watch: false,
      max_memory_restart: '500M',
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
        HOST: '127.0.0.1'
      },
      error_file: '/var/log/hisaab/api-error.log',
      out_file: '/var/log/hisaab/api-out.log',
      merge_logs: true,
      time: true
    }
  ]
};
```

### 6.2 Nginx Virtual Host (`/etc/nginx/sites-available/hisaab.conf`)

Replace `app.hisaab.example.com` and `api.hisaab.example.com` with your production domains:

```nginx
# ------------------------------------------------------------------------------
# HISAAB API REVERSE PROXY (api.hisaab.example.com)
# ------------------------------------------------------------------------------
server {
    listen 80;
    server_name api.hisaab.example.com;

    access_log /var/log/nginx/hisaab_api_access.log;
    error_log /var/log/nginx/hisaab_api_error.log;

    # Rate limiting zone and security headers
    client_max_body_size 2M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 60s;
        proxy_connect_timeout 15s;
    }
}

# ------------------------------------------------------------------------------
# HISAAB STATIC WEB FRONTEND (app.hisaab.example.com)
# ------------------------------------------------------------------------------
server {
    listen 80;
    server_name app.hisaab.example.com;

    root /var/www/hisaab/apps/web/dist;
    index index.html;

    access_log /var/log/nginx/hisaab_web_access.log;
    error_log /var/log/nginx/hisaab_web_error.log;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Caching policy for static web bundles and assets
    location ~* \.(?:ico|css|js|gif|jpe?g|png|woff2?|eot|ttf|svg)$ {
        expires 30d;
        access_log off;
        add_header Cache-Control "public, no-transform";
    }

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header X-Content-Type-Options "nosniff" always;
}
```

---

## 7. Step-by-Step Server Deployment Commands

When SSH access to `106.51.0.130` is confirmed, execute these steps sequentially:

### Step 1: Pre-Deployment Audit of Existing Services
```bash
# Check existing PM2 applications
pm2 list

# Check existing listening ports to avoid collisions
sudo ss -tulpn

# Verify directory permissions
sudo mkdir -p /var/www/hisaab /var/log/hisaab
sudo chown -R $USER:$USER /var/www/hisaab
sudo chown -R $USER:$USER /var/log/hisaab
```

### Step 2: Pre-Deployment Safety Snapshot
```bash
BACKUP_DATE=$(date +%Y%m%d_%H%M%S)
sudo mkdir -p /var/backups/hisaab
if [ -d "/var/www/hisaab/apps" ]; then
    sudo cp -r /var/www/hisaab "/var/backups/hisaab/backup_${BACKUP_DATE}"
fi
```

### Step 3: Clone or Sync Source Code
```bash
# Sync repository to /var/www/hisaab (excluding local development files)
cd /var/www/hisaab
# git clone <REPO_URL> .  OR git pull origin main
```

### Step 4: Install Dependencies & Build Packages
```bash
cd /var/www/hisaab

# Clean install dependencies based on package-lock.json
npm ci

# Build contracts and backend
npm run build:contracts
npm run build:api

# Build web frontend (Set the public API URL before building)
export EXPO_PUBLIC_API_URL="https://api.hisaab.example.com"
npm run build:web
```

### Step 5: Configure Production Environment File
```bash
# Create apps/api/.env
nano /var/www/hisaab/apps/api/.env
chmod 600 /var/www/hisaab/apps/api/.env
```
*(Populate with the values from `docs/deployment/PRODUCTION_ENV_TEMPLATE.md`)*

### Step 6: Test Database Connectivity Non-Destructively
```bash
# Verify MongoDB connection without mutating database
cd /var/www/hisaab/apps/api
node -e "
const { MongoClient } = require('mongoose/node_modules/mongodb');
require('dotenv').config();
const client = new MongoClient(process.env.MONGODB_URI);
async function run() {
  try {
    await client.connect();
    console.log('[Check Passed] Successfully connected to MongoDB.');
  } finally {
    await client.close();
  }
}
run().catch(err => { console.error('[Check Failed]', err.message); process.exit(1); });
"
```

### Step 7: Launch Backend with PM2
```bash
cd /var/www/hisaab
pm2 start ecosystem.config.cjs --env production

# Verify that ONLY hisaab-api was added/started
pm2 status

# Save PM2 process list
pm2 save
```

### Step 8: Configure Nginx & SSL
```bash
# Copy and enable Nginx configuration
sudo cp /var/www/hisaab/docs/deployment/hisaab.conf /etc/nginx/sites-available/hisaab.conf
sudo ln -sf /etc/nginx/sites-available/hisaab.conf /etc/nginx/sites-enabled/

# Test syntax (MUST PASS BEFORE RELOADING)
sudo nginx -t

# Safe reload
sudo systemctl reload nginx

# Enable SSL via Certbot (Optional / Recommended)
sudo certbot --nginx -d app.hisaab.example.com -d api.hisaab.example.com
```

### Step 9: Post-Deployment Smoke Tests
```bash
# 1. Test local API health
curl -s http://127.0.0.1:3000/health | grep '"healthy"'

# 2. Test MongoDB readiness
curl -s http://127.0.0.1:3000/api/v1/ready | grep '"ready":true'

# 3. Test through public domain
curl -I https://api.hisaab.example.com/api/v1/ready
curl -I https://app.hisaab.example.com/
```
