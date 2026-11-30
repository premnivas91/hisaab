# Hisaab notification Phase 3 — business triggers

FCM was not added. No screenshot was taken because these notices appear only after a real successful operation, and no production or device session was used.

## What now creates an inbox row

Notifications are planned only after the business write commits. A duplicate idempotent payment or credit does not create another notice. A failed operation never reaches the planner. The inbox write is outside the ledger transaction, so a rolled-back payment or credit does not leave a notice. If the inbox write itself fails, the payment, credit, invitation, device, or sign-out still stands.

| Event | Recipient | Category | Dedupe key |
| --- | --- | --- | --- |
| Shop owner records a payment | Linked active customer | payment | `payment:{id}:customer` |
| Customer records a payment | Active shop owner | payment | `payment:{id}:owner` |
| Shop owner adds credit | Linked active customer | payment | `credit:{id}:customer` |
| Customer adds the credit | Active shop owner | purchase | `credit:{id}:owner` |
| Invitation created and the mobile already has an active user | That user | invitation | `invitation:{id}` |
| First registration of an installation | That active user | security | `device:{installationId}` |
| Sign out of all sessions | That active user | security | `security:logout-all:{userId}:{tokenVersion}` |

Messages include the shop name and rupee amount for payments and credit. Full versus partial uses the outstanding balance after the payment is saved. They do not include PINs, OTPs, or tokens. Inactive or missing accounts are skipped. The actor is not notified about their own action.

## Files

- `apps/api/src/services/businessNotifications.ts`
- `apps/api/src/services/financialLedger.service.ts`
- `apps/api/src/services/invitation.service.ts`
- `apps/api/src/routes/device.ts`
- `apps/api/src/routes/auth.ts`
- `apps/api/__tests__/businessNotifications.test.ts`

Admin broadcast records were not changed. Ledger amounts and balance math were not changed.

## Tests

`NODE_ENV=test npx jest __tests__/businessNotifications.test.ts __tests__/userNotification.test.ts` — **PASS**, 12 tests.

Covered: successful payment and credit plans, duplicate and failed plans, inactive or missing recipients, customer versus owner recipient, invitation only for an active account, new device versus repeat registration, and sign-out only after commit for an active user.

`npx tsc --noEmit` in `apps/api` — **PASS**

`npx tsc --noEmit -p apps/web/tsconfig.json` — **PASS**

Web production export — **not run**

Android debug build — **not run**

Screenshots — **not taken**

## Not wired

- There is no reminder feature in `apps/api`, so reminder notices were not invented.
- PIN reset lives in `BACKEND` and is not part of this API. No PIN notice was added there.
- Credit created by a customer is planned, but the current credit route still allows only a shop owner, so the purchase notice is not reachable from that route until a customer purchase API exists.
- Nothing was deployed. The live API will not show these notices until this API build is released.
