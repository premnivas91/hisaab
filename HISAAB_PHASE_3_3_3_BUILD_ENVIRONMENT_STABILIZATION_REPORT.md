# Hisaab — Phase 3.3.3 build environment stabilization

**Date:** 2026-11-24  
**Phase status:** **NOT FULLY VALIDATED**  
**Production readiness:** **NOT PRODUCTION READY**  
**APK installed on a phone:** No. Waiting for approval before any install.

---

## 1. Workspace and dependency audit

| Item | Finding |
|---|---|
| Package manager | npm. Root `package.json` declares workspaces `apps/*` and `packages/*`. |
| App that is being built | `FRONTEND/` (`@hisaab/web`). It is **not** one of those workspaces. It has its own `node_modules`. Entry is `expo-router/entry`. |
| Shared UI | `packages/ui` (`@hisaab/ui`). The Expo routes import this package. Dependency ownership for React and React Native is the app that installs them (`FRONTEND`), while the root manifest also lists Expo, React, and React Native for the workspace. |
| Lockfile | `FRONTEND/package-lock.json` was updated when `expo-secure-store` was installed. |
| Android project | `FRONTEND/android`, package `com.hisaab`, versionName `1.0.0`, versionCode `1`. |
| Expo SDK and React Native | Left at Expo 58.0.23 and React Native 0.88.0. Not upgraded. |

---

## 2. Expo compatibility results

`npx expo-doctor` in `FRONTEND` after the SecureStore install: **5 checks failed**. The previous major mismatch for `expo-secure-store` is gone.

| Package | Action |
|---|---|
| `expo-secure-store` | **PASS.** Installed `58.0.3`, which matches SDK 58. `requireAuthentication` is still in the type definitions, so the existing biometric storage calls remain valid. |
| `expo-local-authentication` | Already on the 58.0.x line. Not changed. |
| `expo`, `expo-constants`, `expo-linking`, `expo-router`, `expo-status-bar`, `react-native` | Doctor still wants newer patch versions inside SDK 58 (for example Expo `58.0.26` and React Native `0.88.1`). **Not changed.** That would be an SDK/runtime bump and needs approval. |

Other doctor failures that were not changed: `.expo/` is not in gitignore, and the Metro config overrides `disableHierarchicalLookup`.

---

## 3. TypeScript errors and fixes

**FAIL.** Strict mode was not turned off. `skipLibCheck` was not added. No `any` types were added to hide errors.

What was tried:

- A `paths` wildcard in `FRONTEND/tsconfig.json` was added so shared files would use `FRONTEND/node_modules`. It made module resolution worse (`react` resolved to JavaScript without its types). That change was **reverted**.
- `npm install --ignore-scripts` at the repository root, which is where the workspace already declares React and React Native, **failed with exit code 1**. The log showed only deprecation warnings, not a package error line. It was not run again.

`npx tsc --project tsconfig.json` in `FRONTEND` still fails. Shared UI files live under `packages/ui` and Node looks upward to the repo root, which does not have a completed `node_modules`. It does not look sideways into `FRONTEND/node_modules`. That is why the shared package appears to have no libraries of its own.

---

## 4. JDK, Android SDK, and Gradle

| Tool | Status |
|---|---|
| JDK | OpenJDK 21 |
| Android SDK | Present. `ANDROID_HOME` is the local Android SDK. |
| Gradle wrapper | `FRONTEND/android/gradle/wrapper/gradle-wrapper.properties` requests Gradle **9.4.1**. The version was not changed. |
| Cache | `~/.gradle/wrapper/dists/gradle-9.4.1-bin/arn2x92ynaizyzdaamcbpbhtj` contains an extracted `gradle-9.4.1` directory plus `gradle-9.4.1-bin.zip.ok`. The zip file itself is not in that folder. |
| Download | **FAIL.** `gradlew.bat assembleDebug --offline` still tried to download `https://services.gradle.org/distributions/gradle-9.4.1-bin.zip` and stopped after the wrapper’s 10 second timeout (`SocketTimeoutException`). Not retried. |

---

## 5. APK build result

**FAIL.** No debug APK exists.

Checked path: `FRONTEND/android/app/build/outputs/apk/debug/app-debug.apk`  
File size: not applicable.

---

## 6. Connected device

| Item | Result |
|---|---|
| ADB | `10BE8B22PZ000CS` status `device` (authorized) |
| Model | `I2305` |
| Product | `I2305i` |
| Android version | `16` |
| APK installed | **No.** Waiting for approval. |

---

## 7. Biometric security regression

Reviewed `packages/ui/src/security` (the code the Expo app loads). No security check was weakened to help the build.

| Check | Result |
|---|---|
| PIN stored locally | **No.** SecureStore holds preferences and a refresh token only. |
| Biometrics create a new server login | **No.** Unlock does not call PIN or OTP login. |
| Server session checked | **Yes.** After the phone accepts unlock, `refreshProfile()` runs. A dead session does not open the ledger. |
| Dashboard while locked | **Not mounted.** Children render only when `locked` is false. |
| Cancel or failed auth | Lock stays up. |
| Logout | Deletes the protected refresh token. |
| PIN fallback | “Use PIN login” clears the protected token and logs out so the PIN screen can be used. |
| Browser | Device auth stays unsupported on web. |

This is a code review. It is **not** a pass on a physical phone.

---

## 8. Commands and results

| Command | Result |
|---|---|
| `npm install expo-secure-store@~58.0.3` in `FRONTEND` | **PASS.** Installed 58.0.3. |
| `npm install --ignore-scripts` at the repo root | **FAIL.** Exit 1. |
| `npx tsc --project tsconfig.json` in `FRONTEND` | **FAIL.** |
| `npx expo-doctor` in `FRONTEND` | **FAIL.** 5 checks. SecureStore major mismatch cleared. |
| `gradlew.bat assembleDebug --offline` | **FAIL.** Gradle download timeout. |
| `adb devices -l` and `getprop` | **PASS** for detection only. |
| Backend tests | **NOT RUN.** Backend files were not changed. |
| Frontend tests | **NOT RUN.** No test script. |
| ESLint | **NOT RUN.** No lint script. |
| `expo export --platform web` | **NOT RUN.** |

---

## 9. Summary

| Area | Status |
|---|---|
| Workspace audit | **PASS** |
| SecureStore aligned to SDK 58 | **PASS** |
| Expo SDK / React Native left unchanged | **PASS** |
| Remaining Expo patch drift | **FAIL** (not changed; needs approval) |
| TypeScript | **FAIL** |
| Root dependency install | **FAIL** |
| Gradle / APK | **FAIL** |
| Device detection | **PASS** |
| Device install and biometric test | **NOT RUN** |
| Web export | **NOT RUN** |
| Production deploy | **NOT RUN** |

---

## 10. Remaining blockers and next phase

1. Gradle 9.4.1 is cached as an extracted folder, but this wrapper still tries to download the zip and times out. The APK cannot be built until that download succeeds. The Gradle version was not changed.
2. TypeScript stays failed until the root workspace install completes or the shared package is given a supported way to see the app’s libraries.
3. Expo patch updates inside SDK 58 were not applied.

**Next phase:** when the network can fetch Gradle 9.4.1, build the debug APK and stop. Do not install it until you approve installation on the connected `I2305`.

No production deploy, Play upload, database change, or credential rotation was done.
