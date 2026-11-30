# Hisaab Frontend Web Platform & Portals

**Framework:** React 19 / Expo 58 Router (Web), TypeScript 5.x  
**Portals Supported:** Public Marketing Landing Page, Retailer Portal, Customer Portal, Super Admin Control Center  
**Design System:** Hisaab Design System (`#AA001A` Crimson brand styling) with 23 Indian Language Localizations  
**Security Hardening Status:** Production Ready  

---

## 1. Modules & Architecture

```
FRONTEND/
├── public/                 # Static web assets, favicon, robots.txt, sitemap
├── assets/                 # App icons, banners, splash assets
├── app/                    # Expo Router route hierarchy
│   ├── index.tsx           # Public marketing landing page & modal login
│   ├── retailer.tsx        # Retailer / Store Owner ledger portal
│   ├── customer.tsx        # Customer ledger & dispute portal
│   ├── admin.tsx           # Hitasoft Super Admin control center
│   ├── invite.tsx          # Store invitation acceptance page
│   └── _layout.tsx         # Root provider wrap (Theme, i18n, React Query)
├── src/
│   ├── components/         # Design system primitives & composite UI cards
│   ├── pages/              # Top-level screen components
│   ├── layouts/            # Responsive web grid and sidebar containers
│   ├── modules/
│   │   ├── retailer/       # Retailer store dashboard & transaction views
│   │   ├── customer/       # Customer portal & balance statement views
│   │   └── admin/          # Super Admin RBAC, Analytics & Store Details
│   ├── services/           # Centralized Axios API client & token rotation
│   ├── hooks/              # Responsive, query, and theme hooks
│   ├── contexts/           # Auth, Theme, and Language contexts
│   ├── locales/            # 23 Indian languages translation dictionaries
│   ├── utils/              # Token storage, language storage, formatters
│   └── styles/             # Typography, colors, spacing, and breakpoints
├── tests/                  # Unit and component render tests
├── .env.example            # Environment variables template
├── package.json            # Web application dependencies
└── tsconfig.json           # TypeScript configuration
```

---

## 2. Security Controls

- **Short-Lived Access Tokens:** Automatically stored and rotated without persisting sensitive cleartext credentials in web storage.
- **Role-Based Routing:** Protected routes strictly guard against unauthorized navigation to `/admin`, `/retailer`, or `/customer`.
- **Client-Side Sanitization:** Input forms enforce 10-digit Indian mobile number validation, email formats, and monetary constraints prior to submission.
- **Cross-Site Scripting (XSS) Prevention:** React standard escaping, sanitized DOM rendering, and strict CSP configuration recommendations.

---

## 3. Running & Building

### Start Development Server
```bash
npm run web
```

### Production Web Build
```bash
npm run build:web
```
The optimized production single-page application will be exported to `dist/`.
