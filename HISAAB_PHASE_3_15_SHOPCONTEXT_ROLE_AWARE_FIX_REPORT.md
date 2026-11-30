# Hisaab Phase 3.15 — ShopContext role-aware API fix

Date: 2026-11-26

Local only. No production deploy, no backend edit, no Atlas or Firebase change.

## 1. Root cause addressed

`ShopProvider` called `GET /api/v1/shops` for every signed-in user. That route requires `SHOP_OWNER`. Customers received 403. The thrown `Error` had no `status`, so React Query retried it.

## 2. Files changed

- `packages/ui/src/context/ShopContext.tsx`
- `packages/ui/src/context/shopQueryPolicy.ts` (helpers so the rules can be tested without React Native)
- `packages/ui/src/query/queryClient.ts`
- `packages/ui/src/context/ShopContext.role.test.ts`

## 3. Implementation

- The shops query is enabled only when `user.roles` includes `SHOP_OWNER`. `adminRole: SUPER_ADMIN` alone does not enable it.
- Customers and signed-out sessions get `shops: []`, `isLoading: false`, and a cleared selected shop. `refetchShops` does not call the API.
- The query key includes the user id, so one user’s shop list is not reused for another user.
- A shop owner with HTTP 200 and `[]` stays an empty list. A failed response is still thrown.
- `FORBIDDEN` becomes status 403, `UNAUTHORIZED` / `TOKEN_EXPIRED` / `SESSION_REVOKED` become 401, and `HTTP_404` becomes 404. `shouldRetryQuery` returns false for 401, 403, and 404. Other failures still retry while `failureCount < 2`.
- `GET /api/v1/customer/shops` was not changed. `requireShopOwner()` was not changed.

## 4. Tests

`packages/ui/src/context/ShopContext.role.test.ts` covers:

- Customer, signed-out, and admin-without-`SHOP_OWNER` do not qualify for the shop-owner fetch and see an empty list even if old shop data is passed in.
- A shop owner qualifies, and an empty array stays empty.
- 403, 401, and 404 are not retried. A 500 is retried once and then stops.
- Switching from shop owner to customer hides the previous shop list.

There is no React component test runner in `@hisaab/ui`. The customer ledger path was not edited.

## 5. Results

- Role test script: **passed** (`shopContext role tests passed`, exit 0).
- `packages/ui` `tsc --noEmit`: **failed** (exit 2) on pre-existing missing types for `firebase/app` and `firebase/auth` in `apps/client/src/services/firebase.web.ts`. No error was reported in `ShopContext.tsx` or `queryClient.ts`.
- `FRONTEND` `tsc --noEmit` then `expo export --platform web` with `NODE_ENV=production`: **passed**, exit 0.

## 6. Untouched

Backend routes, `requireShopOwner()`, production database, Firebase, reCAPTCHA, and the live server were not changed.

## 7. Limitations

The live site still has the old bundle until a frontend deploy is approved. A real 403 for a shop owner still surfaces as a query error and is not turned into an empty list.
