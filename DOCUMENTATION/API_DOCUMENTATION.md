# HISAAB PLATFORM – REST API DOCUMENTATION
**Document ID:** HISAAB-API-001  
**Base URL:** `/api/v1`  
**Authentication Scheme:** `Bearer <JWT_ACCESS_TOKEN>`  
**Correlation Header:** `X-Correlation-ID: <UUID>` (Returned on all responses)  

---

## 1. Global Response Standards

### 1.1 Success Response Envelope
```json
{
  "success": true,
  "data": { ... },
  "message": "Optional human-readable confirmation"
}
```

### 1.2 Error Response Envelope
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE_STRING",
    "message": "Safe sanitized error explanation"
  }
}
```

---

## 2. Authentication Endpoints (`/api/v1/auth`)

### 2.1 Request OTP
- **Method:** `POST /auth/request-otp`
- **Rate Limit:** 5 requests / 10 minutes per phone
- **Request Body:**
  ```json
  { "phone": "+919876543210" }
  ```
- **Response (200 OK):**
  ```json
  { "success": true, "data": { "message": "OTP sent successfully" } }
  ```

### 2.2 Verify OTP
- **Method:** `POST /auth/verify-otp`
- **Rate Limit:** 10 attempts / 15 minutes per phone
- **Request Body:**
  ```json
  { "phone": "+919876543210", "otp": "123456" }
  ```
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "accessToken": "eyJhbGciOi...",
      "refreshToken": "eyJhbGciOi...",
      "user": {
        "id": "6aed8df0...",
        "phone": "+919876543210",
        "roles": ["SHOP_OWNER"],
        "status": "ACTIVE"
      }
    }
  }
  ```

### 2.3 Rotate Refresh Token
- **Method:** `POST /auth/refresh`
- **Rate Limit:** 30 requests / 15 minutes per IP
- **Request Body:**
  ```json
  { "refreshToken": "eyJhbGciOi..." }
  ```
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "accessToken": "eyJhbGciOi...new",
      "refreshToken": "eyJhbGciOi...new"
    }
  }
  ```

### 2.4 Get Current User Profile
- **Method:** `GET /auth/me`
- **Headers:** `Authorization: Bearer <token>`
- **Response (200 OK):** Returns authenticated user profile, roles, and admin permissions.

### 2.5 Revoke All Sessions
- **Method:** `POST /auth/logout-all`
- **Headers:** `Authorization: Bearer <token>`
- **Response (200 OK):** Invalidation of all refresh tokens across all user devices.

---

## 3. Retailer & Store Endpoints (`/api/v1/shops`)

### 3.1 List Merchant Stores
- **Method:** `GET /shops`
- **Headers:** `Authorization: Bearer <token>`
- **Query Params:** `includeArchived` (boolean)

### 3.2 Create New Store Outlet
- **Method:** `POST /shops`
- **Request Body:**
  ```json
  {
    "name": "Mahalakshmi Traders",
    "businessCategory": "Grocery",
    "phone": "+919876500001",
    "currency": "INR",
    "gstin": "33AAAAA0000A1Z5"
  }
  ```

### 3.3 Get Store Dashboard Metrics
- **Method:** `GET /shops/:shopId/dashboard`
- **Response (200 OK):** Returns total outstanding credit, total collected payments, active customer counts, and recent transaction stream.

---

## 4. Financial Ledger Endpoints

### 4.1 Record Credit Disbursed (Debit customer)
- **Method:** `POST /shops/:shopId/credits`
- **Headers:** `Authorization: Bearer <token>`
- **Request Body:**
  ```json
  {
    "customerId": "6aed8df0...",
    "amount": 450.00,
    "entryDate": "2026-11-06T10:00:00Z",
    "description": "Weekly provision items",
    "idempotencyKey": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
  }
  ```

### 4.2 Record Payment Received (Credit customer)
- **Method:** `POST /shops/:shopId/payments`
- **Headers:** `Authorization: Bearer <token>`
- **Request Body:**
  ```json
  {
    "customerId": "6aed8df0...",
    "amount": 450.00,
    "paymentDate": "2026-11-06T12:00:00Z",
    "paymentMode": "UPI",
    "notes": "Google Pay Ref: 4123456789",
    "idempotencyKey": "1c2deb4d-3b7d-4bad-9bdd-3c0d7b3dcb7e"
  }
  ```

### 4.3 Reverse Mistaken Payment
- **Method:** `POST /shops/:shopId/payments/:paymentId/reverse`
- **Request Body:**
  ```json
  { "reason": "Customer UPI transaction bounced at bank" }
  ```

---

## 5. Super Admin Endpoints (`/api/v1/admin`)

### 5.1 System Overview Dashboard
- **Method:** `GET /admin/dashboard`
- **Required Permission:** `DASHBOARD_VIEW`

### 5.2 User Management & Profile Updates
- **Method:** `GET /admin/users` (List users with search, role filters, and pagination)
- **Method:** `PUT /admin/users/:userId/profile` (Update name, email, language)
- **Method:** `POST /admin/users/:userId/status` (Suspend / Activate with mandatory reason)

### 5.3 Administrative RBAC Management
- **Method:** `GET /admin/rbac/overview` (Permission matrix and role metadata)
- **Method:** `GET /admin/admins` (List of administrative personnel)
- **Method:** `POST /admin/admins` (Assign admin role & permissions)
- **Method:** `POST /admin/admins/:userId/revoke` (Revoke administrative privileges)

### 5.4 Financial Transaction Correction
- **Method:** `POST /admin/transactions/:txId/correct`
- **Required Permission:** `TRANSACTIONS_CORRECT`
- **Request Body:**
  ```json
  {
    "type": "CREDIT",
    "newAmount": 400.00,
    "reason": "Merchant entered ₹450 instead of ₹400 per verified paper receipt"
  }
  ```

### 5.5 Google Analytics 4 Management
- **Method:** `GET /admin/analytics/google/config`
- **Method:** `POST /admin/analytics/google/config` (Save Measurement ID and API secret)
- **Method:** `POST /admin/analytics/google/test-connection` (Verify GA4 reachability)

### 5.6 Tamper-Evident Audit Logs
- **Method:** `GET /admin/audit-logs`
- **Query Filters:** `actorId`, `targetResource`, `action`, `startDate`, `endDate`
