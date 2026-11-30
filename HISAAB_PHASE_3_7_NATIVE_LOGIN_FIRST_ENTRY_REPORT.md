# Hisaab Phase 3.7 — Native login-first entry

Date: 2026-11-26

## 1. Root cause

`FRONTEND/app/index.tsx` is the Expo Router entry for `/`. It always rendered `LandingPageView` (marketing page, website navigation, banners, and footer). Android and iOS launch on `/`, so the native apps showed the website. This was routing, not CSS. Login already lived in `AppEntry` (`FRONTEND/app/app.tsx` → `packages/ui` `AuthView`) and was only reached from `/app`, `/retailer`, or `/customer`.

## 2. Files changed

- `FRONTEND/app/index.tsx`

No API, Firebase, auth contract, database, or web landing component changes.

## 3. Platform-aware routing

On Android and iOS, `/` returns `<Redirect href="/app" />` before `LandingPageView` is rendered, so the marketing page does not flash.

`/app` is the existing `AppEntry`:

- Session still initializing: existing “Initializing Hisaab session…” state.
- No user, or an expired/invalid session (`AuthProvider` clears tokens and sets `user` to null): existing `AuthView` (mobile number, Security PIN, show/hide PIN, Sign In, Forgot PIN, Create an account, biometric unlock when already implemented).
- Valid session: existing role dashboard (customer, shop owner, or admin inside `AppEntry`).

Web still renders `WebLandingScreen` with the same SEO metadata, landing sections, and login links. `/retailer`, `/customer`, `/admin`, legal pages, and invite routes are unchanged. There is no second login implementation and no redirect from `/app` back to `/`.

## 4. Web regression

- `npx tsc --noEmit` in `FRONTEND`: pass.
- `npx expo config --type public`: pass. Platforms include ios, android, and web. Package `com.hisaab`. Scheme `hisaab`.
- `npx expo export --platform web`: pass. `/` static page is 86KB and still contains “Simple accounts”, “Get Started”, “Download Android App”, and “Open Shop Owner Portal”. `/retailer`, `/customer`, and `/admin` still export.
- Desktop “Shop Owner Login” is absent from the SSR HTML because the landing page keeps width at 0 until client mount (existing hydration guard). That behaviour was not changed.
- The production website was not redeployed. Live hydration in a browser was not re-run in this phase.

## 5. Android

- `gradlew.bat --no-daemon app:assembleDebug` (arm64-v8a): **BUILD SUCCESSFUL** in 2m 19s, exit 0.
- APK: `FRONTEND/android/app/build/outputs/apk/debug/app-debug.apk` (81,876,089 bytes, 26 Nov 2026 4:48 PM).
- Installed with `adb install -r` on Samsung `SM-M127G` (`RZ8R31P5SGD`): **Success**. No uninstall and no data wipe.
- Fresh launch of `com.hisaab/.MainActivity` showed the login screen: Hisaab, Welcome Back, mobile number, +91, Security PIN, Forgot PIN?, Sign In, Create an account. No marketing landing text. No fatal exception in logcat for this launch.
- A real mobile/PIN login, restart session restore, expired-session return, and the OTP recovery screens were not executed (no credentials submitted).

## 6. iOS

Same `Platform.OS === 'ios'` redirect as Android. There is no `FRONTEND/ios` native project, no Xcode toolchain on this Windows machine, and no iOS simulator or device. Physical iOS testing is pending. `expo config` lists `ios` as a platform and keeps the Face ID permission string for the existing app lock.

## 7. Authentication and session restoration

Unchanged. `AuthProvider` still restores the profile from stored tokens before `AppEntry` chooses login vs dashboard. Expired tokens still clear the session and leave `user` null, which shows `AuthView`. This path was not exercised with a live account in this phase.

## 8. Remaining issues

- Sign-in, session restore, Forgot PIN, and OTP recovery still need a device pass with a real account.
- iOS build and device test are pending.
- Web export confirms the landing page; the live site was not updated and hydration was not rechecked in a browser.
- No Play Store build was created.
