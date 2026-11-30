# HISAAB PLATFORM – DATABASE SCHEMA & INDEX SPECIFICATION
**Document ID:** HISAAB-DB-001  
**Database Engine:** MongoDB 6.0+ / WiredTiger Storage Engine  
**Object Document Mapper:** Mongoose 8.x (TypeScript)  
**Security Status:** Production Hardened & Indexed  

---

## 1. Architectural Principles & Relational Model

The Hisaab digital ledger is built on a high-concurrency multi-tenant architecture designed to maintain financial immutability, sub-millisecond index lookups, and strict tenant isolation across millions of records.

```
       ┌────────────────┐
       │     User       │
       │ (Shop Owner /  │
       │  Customer /    │
       │  Admin Staff)  │
       └───┬────────┬───┘
           │        │
           ▼        ▼
┌──────────────┐   ┌──────────────────┐
│     Shop     │   │   MobileDevice   │
│  (Merchant)  │   │ (Push & Sessions)│
└──────┬───────┘   └──────────────────┘
       │
       ▼
┌──────────────┐          ┌────────────────┐
│ ShopCustomer │◄─────────┤    Customer    │
│ (Dual-ledger │          │  (User Record) │
│   Balance)   │          └────────────────┘
└──────┬───────┘
       │
       ├─────────────────────────┐
       ▼                         ▼
┌──────────────┐          ┌──────────────┐
│ CreditEntry  │          │   Payment    │
│ (Credit Sale │          │ (Collection/ │
│  Disbursed)  │          │   Received)  │
└──────────────┘          └──────────────┘
```

---

## 2. Collections & Schema Definitions

### 2.1 `users` Collection (`User.ts`)
Stores identity, role assignments, phone numbers, and administrative privilege matrices.

| Field | Type | Required | Constraints | Description |
|---|---|---|---|---|
| `_id` | `ObjectId` | Yes | Primary Key | Unique user identifier |
| `phone` | `String` | Yes | Unique index, E.164 (+91) | Primary login identifier |
| `name` | `String` | No | Trimmed, max 100 | Display/contact name |
| `email` | `String` | No | Sparse index, lowercase | Optional contact email |
| `roles` | `Array<String>` | Yes | Enum: `SHOP_OWNER`, `CUSTOMER`, `ADMIN` | Granted platform roles |
| `status` | `String` | Yes | Enum: `ACTIVE`, `PENDING`, `SUSPENDED`, `DEACTIVATED` | Account operational status |
| `adminRole` | `String` | No | Enum: `SUPER_ADMIN`, `ADMIN`, `SUPPORT_AGENT`, `AUDITOR` | Administrative RBAC role |
| `adminPermissions` | `Array<String>` | No | Atomic permission strings | Explicit assigned permissions |
| `adminDepartment` | `String` | No | Max 100 | Administrative department |
| `adminTitle` | `String` | No | Max 100 | Administrative job title |
| `mfaEnforced` | `Boolean` | No | Default: false | Requires MFA on login |
| `assignedBy` | `ObjectId` | No | Ref: `User` | Super Admin who assigned role |
| `assignedAt` | `Date` | No | Timestamp | Role assignment timestamp |
| `createdAt` | `Date` | Yes | Default: Date.now | Account registration timestamp |
| `updatedAt` | `Date` | Yes | Auto-updated | Last profile modification |

**Indexes:**
- `{ phone: 1 }` (Unique, Sparse: false)
- `{ email: 1 }` (Sparse: true)
- `{ roles: 1, status: 1 }` (Compound index for staff lookups)
- `{ adminRole: 1 }` (Sparse: true)

---

### 2.2 `shops` Collection (`Shop.ts`)
Represents an individual retailer outlet or merchant business.

| Field | Type | Required | Constraints | Description |
|---|---|---|---|---|
| `_id` | `ObjectId` | Yes | Primary Key | Shop outlet identifier |
| `ownerId` | `ObjectId` | Yes | Ref: `User`, Index | Shop owner / merchant |
| `name` | `String` | Yes | Trimmed, max 120 | Business trade name |
| `businessCategory`| `String` | No | Trimmed | Category (Grocery, Pharmacy, etc.) |
| `address` | `Object` | No | Line1, City, State, Pincode | Physical location |
| `phone` | `String` | No | Contact phone | Merchant contact number |
| `currency` | `String` | Yes | Default: `INR` | ISO Currency Code |
| `gstin` | `String` | No | Uppercase, max 15 | GST Identification Number |
| `status` | `String` | Yes | Enum: `ACTIVE`, `SUSPENDED`, `ARCHIVED` | Outlet operational state |
| `isPrimary` | `Boolean` | Yes | Default: false | Primary shop for owner |
| `createdAt` | `Date` | Yes | Timestamp | Registration timestamp |

**Indexes:**
- `{ ownerId: 1, isPrimary: -1 }` (Compound query for active merchant store selector)
- `{ status: 1 }` (Admin outlet monitoring)
- `{ "address.pincode": 1 }` (Geographic analytics)

---

### 2.3 `shopcustomers` Collection (`ShopCustomer.ts`)
Encapsulates the bidirectional credit relationship between a merchant store and a customer.

| Field | Type | Required | Constraints | Description |
|---|---|---|---|---|
| `_id` | `ObjectId` | Yes | Primary Key | Relationship record ID |
| `shopId` | `ObjectId` | Yes | Ref: `Shop`, Compound index | Target merchant outlet |
| `customerId` | `ObjectId` | Yes | Ref: `User`, Compound index | Linked customer identity |
| `customerName` | `String` | Yes | Local store contact name | Custom merchant name tag |
| `customerPhone`| `String` | Yes | Indian mobile format | Contact telephone |
| `currentBalance`| `Number` | Yes | Default: 0 | Running net outstanding (Credit - Payment) |
| `totalCreditGiven`| `Number`| Yes | Default: 0 | Cumulative credit granted |
| `totalPaymentReceived`| `Number`| Yes| Default: 0 | Cumulative payments collected |
| `status` | `String` | Yes | Enum: `ACTIVE`, `BLOCKED`, `ARCHIVED` | Credit eligibility status |
| `creditLimit` | `Number` | No | Positive number | Maximum permitted balance |
| `lastTransactionAt`| `Date` | No | Timestamp | Date of latest ledger entry |

**Indexes:**
- `{ shopId: 1, customerId: 1 }` (Unique compound index preventing duplicate links)
- `{ shopId: 1, customerPhone: 1 }` (Compound lookup for quick customer search)
- `{ customerId: 1, status: 1 }` (Customer portal dashboard aggregation)
- `{ shopId: 1, currentBalance: -1 }` (Top outstanding debtor reporting)

---

### 2.4 `credientries` Collection (`CreditEntry.ts`)
Financial ledger debit to the customer (Credit granted by merchant).

| Field | Type | Required | Constraints | Description |
|---|---|---|---|---|
| `_id` | `ObjectId` | Yes | Primary Key | Ledger entry identifier |
| `shopId` | `ObjectId` | Yes | Ref: `Shop` | Originating store outlet |
| `shopCustomerId`| `ObjectId`| Yes| Ref: `ShopCustomer` | Debtor relationship account |
| `amount` | `Number` | Yes | Min: 0.01, Max: 10,000,000 | Disbursed credit amount |
| `entryDate` | `Date` | Yes | Valid date | Transaction date |
| `description` | `String` | No | Max 500 | Items purchased or bill summary |
| `billImages` | `Array<String>`| No | URL list | Attached receipt photos |
| `idempotencyKey`| `String` | No | Sparse unique index | Client deduplication key |
| `status` | `String` | Yes | Enum: `ACTIVE`, `CORRECTED`, `VOID` | Entry status |
| `correctionHistory`| `Array<Object>`| No | Immutable list | Audit record of past edits |

**Indexes:**
- `{ shopCustomerId: 1, entryDate: -1 }` (Customer statement timeline)
- `{ shopId: 1, entryDate: -1 }` (Store ledger timeline)
- `{ idempotencyKey: 1 }` (Unique sparse index preventing double-posting)
- `{ status: 1 }` (Active balance calculation filter)

---

### 2.5 `payments` Collection (`Payment.ts`)
Financial ledger credit to the customer (Payment received by merchant).

| Field | Type | Required | Constraints | Description |
|---|---|---|---|---|
| `_id` | `ObjectId` | Yes | Primary Key | Payment receipt ID |
| `shopId` | `ObjectId` | Yes | Ref: `Shop` | Receiving store outlet |
| `shopCustomerId`| `ObjectId`| Yes| Ref: `ShopCustomer` | Credited customer relationship |
| `amount` | `Number` | Yes | Min: 0.01, Max: 10,000,000 | Payment amount collected |
| `paymentDate` | `Date` | Yes | Valid date | Date payment was accepted |
| `paymentMode` | `String` | Yes | Enum: `CASH`, `UPI`, `BANK_TRANSFER`, `OTHER` | Method of settlement |
| `notes` | `String` | No | Max 500 | Reference remarks or UTR |
| `idempotencyKey`| `String` | No | Sparse unique index | Client deduplication key |
| `status` | `String` | Yes | Enum: `COMPLETED`, `REVERSED`, `CORRECTED` | Payment status |
| `reversalMetadata`| `Object` | No | Reason, actor, timestamp | Reversal audit trail |
| `correctionHistory`| `Array<Object>`| No | Immutable list | Prior value edit logs |

**Indexes:**
- `{ shopCustomerId: 1, paymentDate: -1 }` (Customer statement timeline)
- `{ shopId: 1, paymentDate: -1 }` (Store cashflow timeline)
- `{ idempotencyKey: 1 }` (Unique sparse index preventing double-posting)
- `{ status: 1 }` (Active settlement filter)

---

### 2.6 `auditlogs` Collection (`AuditLog.ts`)
Tamper-evident administrative activity log recording all security and mutation events.

| Field | Type | Required | Description |
|---|---|---|---|
| `_id` | `ObjectId` | Yes | Audit entry ID |
| `actorId` | `ObjectId` | Yes | Admin or merchant who performed action |
| `action` | `String` | Yes | e.g. `USER_SUSPENDED`, `TRANSACTION_CORRECTED` |
| `targetResource`| `String` | Yes | Resource type (`USER`, `SHOP`, `TRANSACTION`) |
| `targetId` | `String` | Yes | ID of affected entity |
| `previousState` | `Object` | No | Sanitized state before mutation |
| `newState` | `Object` | No | Sanitized state after mutation |
| `reason` | `String` | Yes | Documented mandatory reason |
| `ipAddress` | `String` | Yes | Client IP address |
| `userAgent` | `String` | No | Client User-Agent string |
| `timestamp` | `Date` | Yes | ISO timestamp (Indexed) |

**Indexes:**
- `{ targetId: 1, timestamp: -1 }` (Resource audit timeline)
- `{ actorId: 1, timestamp: -1 }` (Staff accountability tracking)
- `{ action: 1, timestamp: -1 }` (Security alert filtering)
- `{ timestamp: -1 }` (Global audit chronological stream)

---

## 3. Database Security Controls & Sizing Guidelines
- **Network Isolation:** MongoDB must be deployed on an internal VPC subnet or bind to `127.0.0.1` / private cluster interconnect. Public port 27017 exposure is strictly forbidden.
- **Authentication:** Scram-SHA-256 database authentication enabled.
- **Connection Pool:** `maxPoolSize: 50`, `minPoolSize: 10`, `serverSelectionTimeoutMS: 5000`, `socketTimeoutMS: 45000`.
- **Query Optimization:** All queries enforce indexed lookups; collation for phone searches uses standard binary comparison.
