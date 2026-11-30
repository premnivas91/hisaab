# Hisaab Phase 3.14 — GET /api/v1/shops 403

Date: 2026-11-26

Production changes: **NONE**. No Atlas writes, no role changes, no deploy, no PM2 restart.

## 1. Exact cause

`GET /api/v1/shops` is the shop-owner list. Every route on that router requires the `SHOP_OWNER` role. A signed-in user whose roles do not include `SHOP_OWNER` receives **403** `FORBIDDEN`.

The web app requests this URL for every signed-in user. `ShopProvider` is mounted in the root layout and its query is `enabled: !!user`. Customer screens and the admin shell therefore call the shop-owner API even when the visible page is the customer portal.

The retained production account includes `SHOP_OWNER` as well as `CUSTOMER` and `ADMIN` (read-only count from Phase 3.9). For that account the same route should return **200** and an empty list, because they own no shops. A 403 from that account means the token presented to the API did not carry `SHOP_OWNER`, or `authenticate` rejected the account as inactive (`ACCOUNT_SUSPENDED`). An unauthenticated call checked during this phase returned **401**, not 403.

## 2. Response body

No session token was used, so the logged-in browser body was not replayed.

| Caller | HTTP | Body |
| --- | --- | --- |
| No `Authorization` header | 401 | `{"success":false,"error":{"code":"UNAUTHORIZED","message":"Authentication token missing or invalid."}}` |
| Bearer token whose roles lack `SHOP_OWNER` | 403 | `{"success":false,"error":{"code":"FORBIDDEN","message":"You do not have permission to perform this action."}}` |
| Bearer token for a missing or inactive user | 403 | `{"success":false,"error":{"code":"ACCOUNT_SUSPENDED","message":"Your account is inactive or suspended."}}` |
| Shop owner, including the retained Super Admin | 200 | `{ "success": true, "data": [] }` when they own no shops |

Local role tests already expect customer `POST /api/v1/shops` to be 403 `FORBIDDEN`. Production `dist/routes/shops.js` uses the same `requireShopOwner()` gate.

## 3. Who requests it

`packages/ui/src/context/ShopContext.tsx` calls `fetchMyShops()` → `GET /api/v1/shops` with `Authorization: Bearer <access token>` whenever `user` is set. Customer home, shop dashboard, and store settings all read that context. The customer ledger uses a different path, `GET /api/v1/customer/shops`.

The retained user is Super Admin, `SHOP_OWNER`, and `CUSTOMER`. `adminRole` is `SUPER_ADMIN`. Status was `ACTIVE`. This investigation did not change those fields.

## 4. Middleware

`createShopRouter()` in `BACKEND/src/routes/shops.ts`:

1. `authenticate` — missing token is 401; unknown or inactive user is 403 `ACCOUNT_SUSPENDED`.
2. `requireShopOwner()` → `requireRoles('SHOP_OWNER')` — role missing is 403 `FORBIDDEN`.

It does not check `activeMode` and it does not require `SUPER_ADMIN`. An empty shop list is not a 403. Per-shop `FORBIDDEN` messages apply only to a shop id the caller does not own, not to `GET /`.

## 5. Frontend or backend

The 403 is the backend role gate working. The repeated browser errors are the frontend calling that gate for every session and then retrying the failure.

`ShopContext` throws `new Error(message)` and drops `error.status`. `queryClient` skips retries only when `error.status` is 401, 403, or 404, so a 403 is retried twice. `refetchOnWindowFocus` is also true, so focusing the tab sends the request again.

## 6. Proposed fix (not applied)

Keep the 403. Do not grant shop-owner access to every user.

In `ShopContext`, run `fetchMyShops` only when `user.roles` includes `SHOP_OWNER`. Customers keep `GET /api/v1/customer/shops`. A shop owner with no shops still gets 200 and an empty list.

Throw query errors with the HTTP status so 403 and 401 are not retried. Show the existing access error on a real 403. Do not hide it.

Files: `packages/ui/src/context/ShopContext.tsx`, `packages/ui/src/query/queryClient.ts` only if the thrown error still omits `status`. No backend change.

## 7. Tests

Not re-run in this phase. Existing local `phase9RoleBasedAccess` already covers customer 403 on shop-owner routes and shop-owner `GET /api/v1/shops`. No production financial calls were made.

## 8. Production changes

None.

## 9. Deployment

A later frontend deploy is required only after the query guard above is implemented. The reCAPTCHA Enterprise console line is the Firebase JS SDK falling back to reCAPTCHA v2. It does not produce this 403. reCAPTCHA was not disabled. No SMS was sent.

## 10. reCAPTCHA note

`Failed to initialize reCAPTCHA Enterprise config. Triggering the reCAPTCHA v2 verification.` is fallback behavior. Phone sign-in on the website started working after `hisaab.hitasoft.com` was added as an authorized domain. No code change is recommended for that warning.
