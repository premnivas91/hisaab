# Hisaab Phase 3.20 — Instant mobile validation on field blur

Local only. No production deploy and no Android build.

## Previous behavior

Phase 3.17 showed a warning as soon as the user typed, and the incomplete-number text was “Enter a 10-digit mobile number.” Moving from the mobile field to the PIN field did not have its own blur check. The warning could appear before the user left the field, and the copy did not match the requested sentence.

## Files modified

- `packages/ui/src/auth/indianMobile.ts`
- `packages/ui/src/auth/indianMobile.test.ts`
- `packages/ui/src/components/IndianMobileField.tsx`
- `packages/ui/src/components/AuthView.tsx`

Login, registration, and forgot PIN all use `IndianMobileField`. There is no separate web or Android login input.

## Blur validation

The shared `TextInput` sets a validated flag in `onBlur`. That is the React Native event fired when focus leaves the mobile field, including when the user taps the PIN field on web and on Android.

Until that blur, an incomplete number stays quiet. After blur:

- Fewer than 10 digits: “Enter a valid 10-digit mobile number.”
- First digit not 6, 7, 8, or 9: “Indian mobile numbers must start with 6, 7, 8 or 9.”
- An 11th national digit was rejected: “Mobile number must contain only 10 digits.”
- A valid 10-digit Indian number: no error. The green check remains.

The warning sits under the field with the existing alert icon, red text, and a reserved hint height. Further edits use the same validator. A valid number clears the warning on the next change. Digits are not padded or rewritten to force a valid number. `+91` / `91` / `0091` stripping is unchanged.

Sign In stays disabled until the mobile number is valid, the PIN is 6 digits, and the existing lockout and loading rules allow it.

## Web and Android

The field uses `TextInput` `onBlur` only. No browser-only API was added. Website and Android login both render `AuthView`, so they share this behavior.

Android device testing: **NOT TESTED**. No phone was installed or exercised.

## Tests

`node --experimental-strip-types packages/ui/src/auth/indianMobile.test.ts` — **PASS**

Covered: valid 10-digit number with no warning, 9-digit and 8-digit warnings after blur, 9-digit number quiet before blur, 11-digit excess warning after blur, invalid starting digit, 9 digits corrected to 10 valid digits clears the warning, invalid mobile keeps login disabled, valid mobile with a short PIN keeps login disabled, valid mobile and valid PIN keeps login enabled.

`packages/ui/src/context/ShopContext.role.test.ts` and `packages/ui/src/security/appLockPolicy.test.ts` — **not run**. Node’s type stripper cannot resolve their extension-less imports. Those files were not part of this change.

## Build

- `npx tsc --noEmit -p apps/web/tsconfig.json` — **PASS**
- `npm --workspace=apps/web run build:web` — **PASS**
- Bundle: `entry-775efdc5a1fe51498a095ac06abe20a3.js`
- The blur message “Enter a valid 10-digit mobile number.” is present in that bundle.

## Limitations

The new behavior is local only. Production web and the installed Android APK still have the previous frontend. An 11th digit is still dropped from the stored value; the excess-digit warning appears after the field blurs, then stays while that rejection flag is set. No Android device pass was done.
