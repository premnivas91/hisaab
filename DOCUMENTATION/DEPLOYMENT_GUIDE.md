# HISAAB PLATFORM – PRODUCTION DEPLOYMENT GUIDE
**Document ID:** HISAAB-DEP-001  
**Target Environment:** Linux (Ubuntu 22.04 LTS / Debian 12)  
**Process Manager:** PM2 Cluster Mode  
**Reverse Proxy:** Nginx with TLS 1.3 & HTTP/2  

---

## 1. Production Server Prerequisites

```bash
# Update system packages
sudo apt update && sudo apt upgrade -y

# Install Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs nginx certbot python3-certbot-nginx

# Install PM2 globally
sudo npm install -g pm2
```

---

## 2. Code Deployment & Build Steps

```bash
# Clone production branch into /opt/hisaab
cd /opt/hisaab

# Install production dependencies
npm ci --omit=dev

# 1. Build Contracts & Shared Packages
npm run build:contracts

# 2. Build Backend API
npm run build:api

# 3. Build Web Frontend (Single Page Application)
npm run build:web
```
The frontend static export is written to `/opt/hisaab/apps/web/dist` (or `/opt/hisaab/FRONTEND/dist`).

---

## 3. PM2 Process Manager Configuration

Create `/opt/hisaab/ecosystem.config.cjs`:
```javascript
module.exports = {
  apps: [
    {
      name: 'hisaab-api',
      script: './apps/api/dist/server.js',
      instances: 'max',
      exec_mode: 'cluster',
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
        HOST: '127.0.0.1'
      }
    }
  ]
};
```

Start the cluster and persist on system boot:
```bash
pm2 start ecosystem.config.cjs --env production
pm2 save
pm2 startup systemd
```

---

## 4. Hardened Nginx Reverse Proxy Configuration

Create `/etc/nginx/sites-available/hisaab`:
```nginx
# Rate limiting zone (10 requests per second per IP)
limit_req_zone $binary_remote_addr zone=hisaab_api:10m rate=10r/s;

server {
    listen 80;
    server_name hisaab.hitasoft.com api.hisaab.hitasoft.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name hisaab.hitasoft.com;

    ssl_certificate /etc/letsencrypt/live/hisaab.hitasoft.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/hisaab.hitasoft.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    # Production Security Headers
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://api.hisaab.hitasoft.com;" always;

    # Serve Frontend SPA
    root /opt/hisaab/apps/web/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Cache static assets
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}

server {
    listen 443 ssl http2;
    server_name api.hisaab.hitasoft.com;

    ssl_certificate /etc/letsencrypt/live/api.hisaab.hitasoft.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.hisaab.hitasoft.com/privkey.pem;

    location / {
        limit_req zone=hisaab_api burst=20 nodelay;

        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

Enable site and test configuration:
```bash
sudo ln -s /etc/nginx/sites-available/hisaab /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```
