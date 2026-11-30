# HISAAB Phase 3.17 — Instant Indian Mobile Number Validation

Local implementation only. No production deployment, database change, Firebase change, or backend change.

## Files changed

- `packages/ui/src/auth/indianMobile.ts` — shared validator, sanitizer, and button predicates
- `packages/ui/src/auth/indianMobile.test.ts` — unit tests, including login/registration normalization regression
- `packages/ui/src/components/IndianMobileField.tsx` — shared auth phone field (keyboard, paste, hint, valid check)
- `packages/ui/src/components/AuthView.tsx` — login, registration, and forgot-PIN screens
- `packages/ui/tsconfig.json` — excludes `*.test.ts` from the UI typecheck project

No authentication API, Firebase config, reCAPTCHA, session, or challenge-engine code was changed.

## Screens updated

All three authentication phone entries live in `AuthView` and now use `IndianMobileField`:

- PIN login (`LOGIN`) — Sign In stays disabled until the mobile number is a valid Indian number and the PIN is 6 digits. Forgot PIN and Create account stay available.
- Registration phone step (`REGISTER_PHONE`) — Continue with OTP
- Forgot PIN (`FORGOT_PIN_PHONE`) — Send Verification Code

OTP steps (`REGISTER_OTP`, `FORGOT_PIN_OTP`) do not collect a new number. They still show the already verified E.164 value. PIN create/confirm and account-type steps were not given a phone field.

Customer, shop, and admin phone fields (ledger, store settings, admin portal) are outside authentication and were left unchanged.

## Validation rules

National number stored in the field:

1. Exactly 10 digits after normalization.
2. First digit must be 6, 7, 8, or 9.
3. Letters and symbols are stripped.
4. An 11th national digit is dropped and the extra-digit warning is shown.
5. `+91`, `0091`, a 12-digit `91` prefix, and a leading trunk `0` are removed before the 10-digit check.
6. A genuine 10-digit number that starts with `91` is kept (it is not treated as a country code).
7. The `+91` badge stays outside the input. `normalizePhoneNumber(national, '+91')` still produces `+91` plus those 10 digits for Firebase and the API.

## Before / after

Before: the field kept up to 10 digits and enabled Sign In / Continue / Send code whenever the length was 10, including numbers starting with 0–5. Feedback was a banner only after submit (`Please enter a valid 10-digit mobile number.`). Paste of `+91…` could not be normalized because `maxLength` was 10.

After: validation runs once the user types or leaves the field. An empty field is quiet on first open. Incomplete numbers show “Enter a 10-digit mobile number.” A bad first digit shows “Enter a valid Indian mobile number starting with 6, 7, 8 or 9.” A valid number turns the border green and shows a check icon. The hint row keeps a fixed minimum height so the layout does not jump. Red and green use light/dark pairs. The primary button enables only for a valid national number (login still also requires a 6-digit PIN and no lockout). Submit still calls the existing `normalizePhoneNumber` helper, so the backend receives `+91XXXXXXXXXX`.

If the stored 10 digits are already valid and the user types an 11th digit, that digit is discarded, the extra-digit warning is shown, and the button stays enabled because the value that would be submitted is still valid.

## Tests and results

Command:

`node --experimental-strip-types packages/ui/src/auth/indianMobile.test.ts`

Result: **passed** (`indian mobile validation tests passed`, exit 0).

Covered:

- empty input (silent before interaction, incomplete after interaction)
- 9-digit number
- valid numbers starting 6, 7, 8, and 9
- invalid starting digits `5` and `1`
- letters and symbols stripped
- 11-digit input blocked
- pasted formatted number
- `+91`, `91`, and `0091` normalization without prefixing the country code twice
- login button disabled for empty, short, bad prefix, short PIN, loading, and lockout
- login button enabled for a valid number plus 6-digit PIN
- continue/send disabled while loading and enabled for a valid number
- login and registration values still normalize to `+918123456789` and `+917123456789`

## TypeScript and build

- `npx tsc --noEmit -p apps/web/tsconfig.json` — **passed** (exit 0)
- `npx tsc --noEmit -p packages/ui/tsconfig.json` — **failed on pre-existing errors only**: `apps/client/src/services/firebase.web.ts` missing declarations for `firebase/app` and `firebase/auth` (TS7016). No errors in the new validator, field, or `AuthView` changes. The UI project typechecks that file because `AuthView` already imports the Firebase phone helper.
- `npx tsc --noEmit -p apps/client/tsconfig.json` — **same pre-existing TS7016 errors**. Not introduced by this phase.
- `npm --workspace=apps/web run build:web` (`expo export --platform web`) — **passed**. Web bundle exported to `apps/web/dist`.

## Backend note (not changed)

`apps/api/src/validators/index.ts` and `apps/api/src/utils/security.ts` already require a 10-digit Indian mobile starting with 6–9 and accept optional `+91` / `91` / leading `0`. The client normalizer in `firebaseConfig.ts` is broader E.164 and would still accept `+915…` if called directly. The auth screens now block that before `normalizePhoneNumber` runs. Backend rules were not modified.

## Remaining limitations

- Auth screen labels and these new messages are still hardcoded English, which matches the rest of `AuthView`. Tamil strings exist under `auth` in the locale files, but this screen does not call `t()` today.
- Cursor position is preserved for normal typing. Replacing a mid-string paste can move the caret to the end, which is the controlled `TextInput` behaviour.
- The extra-digit warning stays up until the next edit that is not over-length. The submitted value never exceeds 10 national digits.
- Admin, customer, and store phone fields were not part of this authentication pass.
- No device browser pass was run against a running dev server. Behaviour is covered by the unit tests and the production web export.

Stop here. Waiting for approval before any deployment.
