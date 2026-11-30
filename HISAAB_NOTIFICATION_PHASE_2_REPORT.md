# Hisaab notification Phase 2 — inbox UI

Push notifications are not implemented and were not tested.

## Files

- `packages/ui/src/api/client.ts` — calls the Phase 1 notification APIs with the existing access token
- `packages/ui/src/notifications/inbox.ts` — filters, relative time, unread math, reference routing
- `packages/ui/src/notifications/inbox.test.ts`
- `packages/ui/src/components/NotificationCentre.tsx` — inbox screen
- `packages/ui/src/components/MoreSectionView.tsx` — bell row, unread badge, screen
- `packages/ui/src/components/CustomerPortalHomeView.tsx` — same screen from the customer profile

No admin notification model or auth changes. No new backend route.

## Behaviour

More → Notifications opens the inbox for a signed-in shop owner. Customers open it from their profile. The badge uses `GET /api/v1/notifications/unread-count`.

The screen lists newest notifications, filters by category on the loaded pages, and loads further pages with Load more. Pull to refresh reloads the first page. Tapping an unread row calls mark-read and, when `referenceType` and `referenceId` are present, opens transactions, customers, or the invitation screen. Mark all as read and delete update the list and the badge. Android hardware back closes the inbox. Empty, loading, and API error text are shown. Expired sessions use the existing API refresh path.

The inbox does not invent sample notifications.

## Tests and build

`node --experimental-strip-types packages/ui/src/notifications/inbox.test.ts` — **PASS**

Covered: category filter, empty filter, relative time, unread decrease, missing reference, payment and invitation destinations.

`npx tsc --noEmit -p apps/web/tsconfig.json` — **PASS**

Web export and Android APK were **not rebuilt**. There is no screenshot; the screen was not opened in a browser or on a phone.

## Remaining

- No live events write user notifications yet, so the inbox is empty until Phase 3 triggers exist.
- Category filter applies to loaded pages, not a server query.
- Unread badge on More is loaded once when the menu opens, then updated while the inbox is open.
- FCM and push delivery are still not implemented.
