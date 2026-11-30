# HISAAB – FEEDBACK & SUPPORT MANAGEMENT SYSTEM
## Phase 2 Implementation & Verification Report: Backend & Database

**Date**: November 14, 2026  
**Module**: Feedback & Support Management System (Phase 2)  
**Database**: MongoDB (`Feedback` Collection)  
**API Prefix**: `/api/v1/feedback` and `/api/v1/admin/feedback`  
**Test Suite**: `apps/api/__tests__/feedbackManagement.test.ts` (18 Passed / 18 Total)  
**Status**: Completed & Verified  

---

## 1. MongoDB Feedback Model Implementation

Created [Feedback.ts](file:///C:/Users/premn/Downloads/Hisaab/apps/api/src/models/Feedback.ts) with the following schema:

| Field | Type | Attributes / Constraints | Purpose |
| :--- | :--- | :--- | :--- |
| `ticketId` | `String` | Unique, indexed (`FB-XXXXX` format) | Human-readable public ticket identifier |
| `userId` | `ObjectId` | Indexed, references `User` collection | Owner of the feedback ticket |
| `userName` | `String` | Captured automatically from session | Verified user name |
| `userMobile` | `String` | Captured automatically from session | Registered phone number |
| `accountType` | `String` | Enum: `CUSTOMER`, `SHOP_OWNER` | Account role of user |
| `activeMode` | `String` | Enum: `CUSTOMER`, `SHOP_OWNER` | View mode active during submission |
| `platform` | `String` | Enum: `ANDROID`, `WEB`, `IOS` | Client application runtime |
| `appVersion` | `String` | Default: `1.0.0` | Client application release version |
| `category` | `String` | Enum: `GENERAL`, `BUG_REPORT`, `FEATURE_REQUEST`, `UI_UX`, `TRANSACTION_ISSUE`, `ACCOUNT_ISSUE`, `OTHER` | Feedback category |
| `rating` | `Number` | Optional: 1 to 5 | User satisfaction rating |
| `subject` | `String` | Mandatory, 3-200 characters | Ticket headline |
| `description` | `String` | Mandatory, 5-2000 characters | Detailed problem/suggestion description |
| `attachments` | `[Attachment]` | Subdocuments: metadata only | Lightweight file references without base64 bloat |
| `status` | `String` | Enum: `NEW`, `UNDER_REVIEW`, `IN_PROGRESS`, `WAITING_FOR_USER`, `RESOLVED`, `CLOSED` (Default: `NEW`) | Ticket lifecycle status |
| `priority` | `String` | Enum: `LOW`, `MEDIUM`, `HIGH`, `URGENT` (Default: `MEDIUM`, `HIGH` for financial/account) | Processing priority |
| `adminResponse` | `String` | Max 2000 characters | Latest administrator response message |
| `adminReplies` | `[Reply]` | Embedded conversation timeline | Full thread of user and admin messages |
| `adminNotes` | `String` | Max 3000 characters (hidden from users) | Internal audit & dev notes |
| `respondedBy` | `String` | Captured from admin identity | Name/title of responding admin |
| `activityHistory` | `[Log]` | Append-only audit logs | Complete record of status & priority updates |
| `resolvedAt` | `Date` | Timestamp | Recorded when status becomes `RESOLVED` |

---

## 2. Backend REST APIs

### User Endpoints (`/api/v1/feedback`)
- `POST /api/v1/feedback`: Submit a new feedback ticket.
  - Protected by `authenticate` middleware.
  - Rate-limited via `feedbackRateLimiter` (10 submissions / hour per user/IP).
  - Automatically captures verified profile information (`userName`, `userMobile`, `accountType`) from DB to prevent identity spoofing.
- `GET /api/v1/feedback/my`: Retrieve the authenticated user's tickets.
  - Scoped strictly to `req.user.userId`.
  - Automatically strips internal `adminNotes` from the response.
- `GET /api/v1/feedback/:feedbackId`: Retrieve details and conversation history of an individual ticket.
  - Enforces ownership: returns `404` if requested by another user.
- `POST /api/v1/feedback/:feedbackId/reply`: Allows users to post follow-up replies to their tickets.
  - Moves status from `WAITING_FOR_USER` or `RESOLVED` back to `IN_PROGRESS`.
- `GET /api/v1/feedback/attachments/:attachmentId`: Secure attachment download.
  - Verifies ticket ownership or administrative privileges before serving files.
- `GET /api/v1/feedback/notifications`: In-app notification history for ticket status updates and admin replies.

### Admin Endpoints (`/api/v1/admin/feedback`)
- `GET /api/v1/admin/feedback/overview`: Real-time KPI metrics (`totalCount`, `newCount`, `underReviewCount`, `inProgressCount`, `waitingForUserCount`, `resolvedCount`, `closedCount`).
- `GET /api/v1/admin/feedback`: Paginated ticket list with multi-parameter filtering:
  - Text search: matches `ticketId`, `userName`, `userMobile`, `subject`, `description`.
  - Filter parameters: `category`, `status`, `priority`, `accountType`, `startDate`, `endDate`.
  - Sorting: `newest` or `oldest`.
- `GET /api/v1/admin/feedback/:feedbackId`: Full ticket inspection including `adminNotes` and `activityHistory`.
- `PATCH /api/v1/admin/feedback/:feedbackId`: Update ticket status, priority, or internal notes.
- `POST /api/v1/admin/feedback/:feedbackId/reply`: Post admin response to ticket, update status, and dispatch in-app notification to user.

---

## 3. Security & Architecture Guardrails

1. **Anti-Bloat Attachment Storage**:
   - Large base64 payload strings are **never** stored directly in MongoDB documents.
   - Files are validated (allowed MIME types: `image/jpeg`, `image/png`, `image/webp`, `application/pdf`; size <= 5 MB; count <= 3) and saved to disk in `uploads/feedback/`.
   - Only lightweight metadata (`storedFilename`, `size`, `mimeType`, `url`) is saved in MongoDB.
2. **Identity Integrity**:
   - User account types and phone numbers are sourced directly from the database record matching the verified JWT session. Client-supplied overrides are ignored.
3. **Data Isolation**:
   - Standard users cannot access other users' tickets or attachments (`403 Forbidden` / `404 Not Found`).
   - Standard users cannot access administrative `/api/v1/admin/feedback` routes (`403 Forbidden`).
   - Internal notes (`adminNotes`) are stripped from all user endpoints.
4. **Rate Limiting**:
   - `feedbackRateLimiter` restricts spamming with a sliding window.
5. **In-App Notification Dispatch**:
   - Resolving tickets or replying as an admin automatically writes to the `Notification` collection targeting the specific user's ID.

---

## 4. Verification & Test Execution Results

### 1. Dedicated Feedback Test Suite
Ran `npm --workspace=apps/api test -- feedbackManagement.test.ts`:
```text
PASS apps/api/__tests__/feedbackManagement.test.ts (19.335 s)
  Feedback & Support Management System - Phase 2 Test Suite
    POST /api/v1/feedback - Ticket Submission
      √ requires authentication to submit feedback (138 ms)
      √ rejects submission with empty subject or description (34 ms)
      √ rejects description longer than 2000 characters (17 ms)
      √ successfully submits customer feedback with unique ticket ID (44 ms)
      √ automatically assigns HIGH priority to transaction issues (28 ms)
    Attachment Processing & Security
      √ rejects attachments with unsupported MIME types (41 ms)
      √ rejects attachments larger than 5 MB (19 ms)
      √ saves valid base64 image to disk and strips base64 from MongoDB document (94 ms)
    User Ownership & Data Isolation
      √ allows a user to retrieve their own feedback history (39 ms)
      √ prevents user B from seeing user A tickets in history (34 ms)
      √ returns 404 when user B attempts to access user A ticket details directly (19 ms)
      √ allows user to post a reply to their ticket and updates status (91 ms)
    Admin Feedback Management APIs
      √ forbids standard customers from accessing admin feedback endpoints (10 ms)
      √ provides accurate dashboard summary metrics (24 ms)
      √ allows admin to list and filter tickets with search (31 ms)
      √ allows admin to view full ticket details including internal notes (16 ms)
      √ allows admin to update status, priority and set internal notes (40 ms)
      √ allows admin to post response and notifies the customer in-app (103 ms)

Test Suites: 1 passed, 1 total
Tests:       18 passed, 18 total
Snapshots:   0 total
Time:        20.063 s
```

### 2. Full Workspace Typecheck
Ran `npm run typecheck --workspaces --if-present`:
- `@hisaab/api`: **PASSED (0 errors)**
- `@hisaab/client`: **PASSED (0 errors)**
- `@hisaab/web`: **PASSED (0 errors)**
- `@hisaab/config`: **PASSED (0 errors)**
- `@hisaab/contracts`: **PASSED (0 errors)**
- `@hisaab/ui`: **PASSED (0 errors)**

### 3. Existing Financial Ledger & Store Integrity Check
Ran `npm --workspace=apps/api test -- financialLedger.test.ts`:
- **12 passed / 12 total**: Verified that all shop balances, credit entries, payments, idempotency keys, and store data remain untouched.

---

## 5. Artifacts Created & Modified in Phase 2
- Model: [apps/api/src/models/Feedback.ts](file:///C:/Users/premn/Downloads/Hisaab/apps/api/src/models/Feedback.ts)
- Service: [apps/api/src/services/feedback.service.ts](file:///C:/Users/premn/Downloads/Hisaab/apps/api/src/services/feedback.service.ts)
- User Router: [apps/api/src/routes/feedback.ts](file:///C:/Users/premn/Downloads/Hisaab/apps/api/src/routes/feedback.ts)
- Admin Router Updates: [apps/api/src/routes/admin.ts](file:///C:/Users/premn/Downloads/Hisaab/apps/api/src/routes/admin.ts)
- Version 1 Router Mounting: [apps/api/src/routes/v1.ts](file:///C:/Users/premn/Downloads/Hisaab/apps/api/src/routes/v1.ts)
- Rate Limiter Updates: [apps/api/src/middleware/rateLimit.ts](file:///C:/Users/premn/Downloads/Hisaab/apps/api/src/middleware/rateLimit.ts)
- Payload Parsing: [apps/api/src/app.ts](file:///C:/Users/premn/Downloads/Hisaab/apps/api/src/app.ts)
- Test Suite: [apps/api/__tests__/feedbackManagement.test.ts](file:///C:/Users/premn/Downloads/Hisaab/apps/api/__tests__/feedbackManagement.test.ts)
- Report: [HISAAB_FEEDBACK_PHASE_2_REPORT.md](file:///C:/Users/premn/Downloads/Hisaab/HISAAB_FEEDBACK_PHASE_2_REPORT.md)

---

## Phase Protocol Checkpoint
Phase 2 is fully implemented and tested. Phase 3 has not been started. Awaiting your review and approval before proceeding to **PHASE 3 – ADMIN PANEL**.
