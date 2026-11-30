# Hisaab Phase 10 — Production Deployment Guide

## 1. Overview & Architecture

Hisaab is a unified multi-tenant financial application powering Web browsers, Android, and iOS clients via a shared Node.js Express REST API (`/api/v1`) backed by MongoDB.

```
                    ┌────────────────────────────┐
                    │  Internet (Clients: Web,   │
                    │      Android, iOS)         │
                    └─────────────┬──────────────┘
                                  │ HTTPS (Port 443)
                                  ▼
                    ┌────────────────────────────┐
                    │ Nginx Reverse Proxy & TLS  │
                    │   - SSL/TLS Termination    │
                    │   - Static Asset Serving   │
                    │   - Security Headers / Gzip│
                    └─────────────┬──────────────┘
                                  │ Reverse Proxy (HTTP 127.0.0.1:4000)
                                  ▼
                    ┌────────────────────────────┐
                    │  Node.js API via PM2 / Sys │
                    │   - Express 4.x Application│
                    │   - Clustered / Monitored  │
                    │   - Runs as non-root user  │
                    └─────────────┬──────────────┘
                                  │ Mongoose (TLS / SCRAM-SHA-256)
                                  ▼
                    ┌────────────────────────────┐
                    │  MongoDB Replica Set 7.x   │
                    │   - WiredTiger Engine      │
                    │   - Automated Snapshots    │
                    └────────────────────────────┘
```

---

## 2. Server Prerequisites (Ubuntu 22.04 LTS / 24.04 LTS)

### Hardware Requirements
- **Minimum**: 2 vCPU, 4 GB RAM, 40 GB NVMe SSD.
- **Recommended**: 4 vCPU, 8 GB RAM, 80 GB NVMe SSD (scales to ~5,000 active concurrent shop owners).

### System User & Permissions
Never run the Node.js API or Nginx worker processes as `root`.
```bash
# Create dedicated unprivileged service account
sudo adduser --system --group --shell /bin/bash hisaab
sudo mkdir -p /var/www/hisaab
sudo chown -R hisaab:hisaab /var/www/hisaab
```

### Required Packages
```bash
# Update and install build dependencies
sudo apt-get update && sudo apt-get install -y curl ufw git nginx build-essential

# Install Node.js 20 LTS (Active Long Term Support)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PM2 Process Manager globally
sudo npm install -g pm2
```

---

## 3. Firewall & Operating System Hardening

Configure Uncomplicated Firewall (`ufw`) to restrict open ports:
```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp    # SSH (prefer key-based auth only)
sudo ufw allow 80/tcp    # HTTP (Let's Encrypt / redirects)
sudo ufw allow 443/tcp   # HTTPS
sudo ufw enable
```

Ensure port `4000` (API) and port `27017` (MongoDB) are **never** opened directly to the public internet.

---

## 4. Environment Configuration (`.env.production`)

Store environment variables in `/var/www/hisaab/apps/api/.env.production` owned by `hisaab:hisaab` with `600` permissions:

```ini
# Core
NODE_ENV=production
PORT=4000
HOST=127.0.0.1
LOG_LEVEL=info

# Database
# Use Replica Set connection string for distributed transactions and high availability
MONGODB_URI=mongodb://hisaab_prod_user:<SECURE_PASSWORD>@db-node1.internal:27017,db-node2.internal:27017,db-node3.internal:27017/hisaab_production?replicaSet=rs0&authSource=admin&ssl=true

# Security Secrets (Must be at least 32 characters generated via crypto random)
JWT_ACCESS_SECRET=<RUN: openssl rand -base64 48>
JWT_REFRESH_SECRET=<RUN: openssl rand -base64 48>
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# CORS (Comma-separated list of fully qualified domains)
CORS_ORIGINS=https://app.hisaab.com,https://admin.hisaab.com

# SMS Provider Integration (Production Gateway)
SMS_PROVIDER=msg91
SMS_API_KEY=<PRODUCTION_SMS_API_KEY>
SMS_SENDER_ID=HISAAB
SMS_TEMPLATE_ID=<APPROVED_DLT_TEMPLATE_ID>

# Device Management & Push Notifications
EXPO_ACCESS_TOKEN=<EXPO_PUSH_TOKEN>
```

Secure the file permissions:
```bash
chmod 600 /var/www/hisaab/apps/api/.env.production
```

---

## 5. Application Build and Artifact Preparation

On the CI/CD build runner or server staging workspace:

```bash
# 1. Install workspace dependencies
npm ci

# 2. Build packages and API
npm --workspace=@hisaab/contracts run build
npm --workspace=@hisaab/config run build
npm --workspace=@hisaab/api run build

# 3. Build Web Client Static Assets
npm --workspace=@hisaab/client run build:web

# 4. Prune Dev Dependencies for Production Runner
npm prune --omit=dev
```

Static web assets output to `apps/client/dist`. The API bundle lives in `apps/api/dist`.

---

## 6. PM2 Process Management

Create `/var/www/hisaab/ecosystem.config.js`:

```javascript
module.exports = {
  apps: [
    {
      name: 'hisaab-api',
      cwd: '/var/www/hisaab/apps/api',
      script: 'dist/index.js',
      instances: 'max', // Scale to available CPU cores
      exec_mode: 'cluster',
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env_file: '/var/www/hisaab/apps/api/.env.production',
      env: {
        NODE_ENV: 'production',
      },
      error_file: '/var/log/hisaab/api-error.log',
      out_file: '/var/log/hisaab/api-out.log',
      merge_logs: true,
      time: true,
    },
  ],
};
```

Initialize logs and launch PM2 as system service:
```bash
sudo mkdir -p /var/log/hisaab
sudo chown -R hisaab:hisaab /var/log/hisaab

# Start under hisaab user
sudo -u hisaab pm2 start /var/www/hisaab/ecosystem.config.js
sudo -u hisaab pm2 save

# Setup PM2 startup systemd hook
sudo pm2 startup systemd -u hisaab --hp /home/hisaab
```

---

## 7. Nginx HTTPS Configuration

Create `/etc/nginx/sites-available/hisaab.conf`:

```nginx
# Rate Limiting Zone for Nginx front-door protection
limit_req_zone $binary_remote_addr zone=api_limit:10m rate=30r/s;
limit_req_zone $binary_remote_addr zone=auth_limit:10m rate=5r/m;

# HTTP to HTTPS redirect
server {
    listen 80;
    listen [::]:80;
    server_name app.hisaab.com api.hisaab.com admin.hisaab.com;
    return 301 https://$host$request_uri;
}

# Unified API Domain (api.hisaab.com)
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name api.hisaab.com;

    # SSL Certificates
    ssl_certificate /etc/letsencrypt/live/api.hisaab.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.hisaab.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_prefer_server_ciphers on;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    # Security Headers
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;

    # Request Body Size Limitation (receipts, avatars)
    client_max_body_size 10M;

    # Proxy to Node API
    location / {
        limit_req zone=api_limit burst=50 nodelay;

        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Timeouts
        proxy_connect_timeout 10s;
        proxy_send_timeout 30s;
        proxy_read_timeout 30s;
    }

    # Stricter front-door throttle on auth endpoints
    location ~* ^/api/v1/auth/(request-otp|verify-otp)$ {
        limit_req zone=auth_limit burst=10 nodelay;

        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

# Web Client SPA Domain (app.hisaab.com)
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name app.hisaab.com;

    ssl_certificate /etc/letsencrypt/live/app.hisaab.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/app.hisaab.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    root /var/www/hisaab/apps/client/dist;
    index index.html;

    # Security Headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Content-Security-Policy "default-src 'self'; connect-src 'self' https://api.hisaab.com; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'unsafe-eval';" always;

    # Compression
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript;

    # SPA Fallback
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Static Assets Caching
    location ~* \.(?:ico|css|js|gif|jpe?g|png|woff2?|eot|ttf|svg)$ {
        expires 6M;
        access_log off;
        add_header Cache-Control "public, max-age=15552000, immutable";
    }
}
```

Enable configuration and reload:
```bash
sudo ln -s /etc/nginx/sites-available/hisaab.conf /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

---

## 8. Health Verification & Smoke Tests

Verify API readiness and live connectivity through Nginx:

```bash
# 1. Health check
curl -I https://api.hisaab.com/health
# Expected: HTTP/1.1 200 OK

# 2. Database readiness check
curl -s https://api.hisaab.com/readiness
# Expected: {"status":"ready","database":"connected","timestamp":"..."}

# 3. Web client index
curl -I https://app.hisaab.com
# Expected: HTTP/1.1 200 OK
```
