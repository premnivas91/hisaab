# Hisaab customer lookup — Phase 3 Android verification

Date: 28 Nov 2026 (local). No PINs or auth secrets are included.

## Result summary

| Step | Result | Evidence |
| --- | --- | --- |
| Source of the lookup fix | Present in app source after a packaging correction | See Phase 1 |
| TypeScript | Passed | `npx tsc --noEmit` in `FRONTEND`, exit 0 |
| Android build | Succeeded | `BUILD SUCCESSFUL in 2m` (final bundle rebuild) |
| APK contains lookup + production API | Verified in the packaged JS bundle | String counts below |
| Install on `10BE8B22PZ000CS` | Not done | That device was not attached |
| Physical lookup, linking, ledger, regression | Not done | No install, so no on-device evidence |

Build success is not installation success, and neither is production data verification. Those later phases were not run.

## Phase 1 — Source

1. `FRONTEND/src/components/QuickActionModal.tsx` calls `lookupShopCustomerByPhone` and renders the **Hisaab User** badge for `REGISTERED_UNLINKED`.
2. `FRONTEND/src/api/client.ts` exports `lookupShopCustomerByPhone` to `GET /api/v1/shops/{shopId}/customers/lookup`.
3. `FRONTEND/.env` sets `EXPO_PUBLIC_API_URL=https://hisaab.hitasoft.com`. `FRONTEND/.env.development` points at `http://127.0.0.1:3000` and is for local development only.
4. The Android application id in `FRONTEND/android/app/build.gradle` and `FRONTEND/app.json` is `com.hisaab`. `versionCode` is 1 and `versionName` is `1.0.0`. Those were not changed.
5. Frontend TypeScript check passed (`TSC_OK`).

Packaging correction required before a truthful APK check: `FRONTEND/app/retailer.tsx` and `FRONTEND/app/customer.tsx` load `AppEntry` from `@hisaab/ui` (`packages/ui`). That package’s `QuickActionModal` did not call the lookup, so the first debug APK (280,959,735 bytes, bundle `customers/lookup` count 0) did not contain the fix. The same lookup query, link mutation, and result UI already written under `FRONTEND/src` were added to:

- `packages/ui/src/api/client.ts` (`lookupShopCustomerByPhone`)
- `packages/ui/src/components/QuickActionModal.tsx`

Authentication, PIN login, Firebase config, and notifications were not changed. Application id, version, and signing files were not changed.

A global connectivity layer (separate warnings for no mobile data vs server downtime, no automatic mobile-data toggle, shared across login and both roles) was not implemented in this pass.

## Phase 2 — Build

Release signing is not configured. `release` and `debug` both use `signingConfigs.debug` (`FRONTEND/android/app/debug.keystore`). This artifact is a **debug APK**, not a release-signed APK.

The Gradle wrapper could not download `gradle-9.4.1` (10s connect timeout). The already cached Gradle 9.4.1 binary was used instead.

Final command (from `FRONTEND/android`), with `EXPO_PUBLIC_API_URL=https://hisaab.hitasoft.com` and `EXPO_PUBLIC_USE_FIREBASE_AUTH_EMULATOR=false` set in the shell so the debug bundle would not pick up the local emulator env file:

```
gradle :app:assembleDebug --no-daemon --console=plain
```

Gradle binary:

`%USERPROFILE%\.gradle\wrapper\dists\gradle-9.4.1-bin\arn2x92ynaizyzdaamcbpbhtj\gradle-9.4.1\bin\gradle.bat`

Result: **BUILD SUCCESSFUL in 2m**, exit 0. An earlier `assembleDebug` the same day also succeeded (`BUILD SUCCESSFUL in 31m 15s`) but its JS bundle was stale and did not contain `customers/lookup`. The stale `index.android.bundle` was deleted and the assemble above regenerated it.

| Field | Value |
| --- | --- |
| Path | `FRONTEND/android/app/build/outputs/apk/debug/app-debug.apk` |
| Build type | debug |
| Signing | existing debug keystore (`androiddebugkey`) |
| Package | `com.hisaab` |
| versionName / versionCode | 1.0.0 / 1 |
| Size | 280,959,735 bytes |
| File time | 28 Nov 2026 13:00:20 local |
| Bundle entry | `assets/index.android.bundle`, 3,265,944 bytes |

Strings inside that bundle:

| String | Count |
| --- | --- |
| `https://hisaab.hitasoft.com` | 1 |
| `http://127.0.0.1:3000` | 0 |
| `customers/lookup` | 1 |
| `Hisaab User` | 1 |
| `ALREADY_LINKED` | 1 |
| `REGISTERED_UNLINKED` | 1 |
| `hisaab-local` | 0 |

Host `https://hisaab.hitasoft.com/api/v1/health` returned HTTP 200 from this machine. That is host connectivity only. It does not prove the phone can reach the API.

## Phase 3 — Device

`adb devices -l` after restarting the adb server:

```
RZ8R31P5SGD    device    product:m12dd model:SM_M127G device:m12
```

Requested id `10BE8B22PZ000CS` was not listed. The APK was not installed. Installing on `RZ8R31P5SGD` would not satisfy the requested device check.

Not verified on a device: install, package name at runtime, launch, existing customer login, production API from the phone.

## Phases 4–7 — Not run

Stopped before shop-owner sign-in, Add Credit search for 7708006989, linking, My Shops, database relationship checks, and regression. There are no screenshots. There is no evidence for:

- customer name Mahalaxmi
- Hisaab User badge on device
- absence of + New Customer
- a single shop-customer relationship
- unchanged user id, profile, or ledger

No ledger writes were submitted. No database edits were attempted.

## Blockers

1. Physical device `10BE8B22PZ000CS` is not connected. The only attached device is Samsung SM-M127G `RZ8R31P5SGD`.
2. On-device lookup, linking, My Shops, data integrity, and regression remain unverified.
3. The debug APK is signed with the debug keystore. An in-place update will work only if the copy already on the phone was signed with that same debug key.
4. Connectivity warnings for disabled mobile data versus server downtime are not in this build.
