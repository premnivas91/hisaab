# Hisaab customer search diagnostic

Date: 28 Nov 2026. No tokens or PINs are included.

## Result

The seller screenshot failed because the search box contained **770800** (6 digits). Lookup does not run until the number is a valid 10-digit Indian mobile. After `6989` was entered on the same Add Credit screen, production returned the registered customer and the app showed **Mahalaxmi** with the **Hisaab User** badge.

Linking and My Shops were not exercised. No credit or debit was submitted.

## What the device showed

Device: Samsung SM-M127G `RZ8R31P5SGD` (the previously requested `10BE8B22PZ000CS` was not attached). Installed package `com.hisaab`, versionName 1.0.0, debug build, Add Credit already open as the shop owner.

| Step | Screen | Evidence |
| --- | --- | --- |
| Incomplete number | Field `770800`. Message: “Enter 10 digits (e.g. 98765 43210) to register a new customer.” No Hisaab card. | `search-screen.png` at 13:43 |
| Full number | Field `7708006989`. Card: Mahalaxmi, `+91 77080 06989`, “Existing Hisaab User (Tap to link)”, badge **Hisaab User**. New-customer name field was not shown. | `search-full.png` at 13:44 |

That card is rendered only for `REGISTERED_UNLINKED` with a customer name. So the production lookup succeeded for the open shop. Logcat did not print the HTTP status, so the numeric status code was not captured.

The phone disconnected before the updated APK could be installed. The UX changes below are in source and in a newly built debug APK, and were not re-checked on the device.

## Request and response

Call made by the installed app when the 10th digit was entered:

`GET /api/v1/shops/{openShopId}/customers/lookup?phone=+917708006989`

`packages/ui` normalizes a 10-digit number with `normalizePhoneNumber` before the call (`7708006989` becomes `+917708006989`). The admin record stores `+917708006989`, and the backend looks up `User.mobile` with that same value.

| Field | Observed |
| --- | --- |
| HTTP status | Not logged. The card only renders after `success: true`. |
| `data.status` | `REGISTERED_UNLINKED` |
| Customer name | Mahalaxmi |
| Role | Customer account (incompatible-role warning was not shown; admin role is CUSTOMER) |
| `ALREADY_LINKED` | No. Admin stores linked: 0, and the UI offered “Tap to link” rather than “Already linked”. |
| Customer user id | Not shown in the UI and not copied into this report. |

Backend handler: `BACKEND/src/routes/customers.ts` `GET /:shopId/customers/lookup`. It requires the caller to own `shopId`, normalizes the phone, checks `ShopCustomer.customerPhone`, then `User.findOne({ mobile: normalizedPhone })`, then requires `roles` to include `CUSTOMER`.

## Why 770800 showed no customer

`isValidMobileNumber('770800')` is false (`packages/contracts` requires `^[6-9]\d{9}$`). The lookup query stays disabled. The old hint talked about registering a new customer even though lookup had not run. That is a UX failure, not a missing Mahalaxmi record, a `+91` mismatch, a role mismatch, or a stale bundle. The installed bundle already contained the lookup UI.

## Code changes

`packages/ui/src/components/QuickActionModal.tsx`

- Digit entry keeps at most 10 national digits.
- Lookup runs only after a 300ms debounce, and only when the field and the debounced value are the same `^[6-9]\d{9}$` number.
- Loading, error, found, incompatible-role, and not-found states are separate.
- “Add as a new customer” is shown only for `NOT_FOUND`.
- Credit and debit submit no longer invent a provisional customer from a bare mobile number.

`packages/ui/src/api/client.ts`

- In development builds, lookup logs HTTP status and the status enum only (`customer-lookup`), not the token or the phone.

New debug APK (not installed): `FRONTEND/android/app/build/outputs/apk/debug/app-debug.apk`, `BUILD SUCCESSFUL`. `adb install -r` did not run because no device was attached (`adb devices` empty, `waiting for device`).

## Not verified

- HTTP status code from a captured response.
- Tap-to-link and a single shop-customer row.
- Customer My Shops for 7708006989.
- The updated APK on a phone.
