# Hisaab — Phase 3.3.4 dependency and Gradle recovery

**Date:** 2026-11-24  
**Phase status:** **NOT FULLY VALIDATED**  
**Android validation:** **NOT COMPLETE**  
**APK:** **Not created**  
**Phone install:** **Not done.** Waiting for approval.

Expo SDK and React Native were not changed. No production deploy, Play upload, database change, or credential rotation.

---

## 1. Root cause of the npm installation failure

The workspace is real. Root `package.json` uses npm workspaces `apps/*` and `packages/*`. `FRONTEND/` is a separate app with its own lockfile. It is not a workspace member. `apps/web` and `FRONTEND` both use the name `@hisaab/web`, and `apps/api` and `BACKEND` both use `@hisaab/api`. That does not collide inside the workspace because `FRONTEND` and `BACKEND` are outside it.

The first root `npm install --ignore-scripts` exited **1**. The captured log contained only deprecation warnings (supertest, glob, inflight). It did not name a peer conflict, a missing workspace, or a bad script. No `--force` or `--legacy-peer-deps` was used, and `node_modules` was not deleted.

A second run, with the full log redirected, exited **0**: “changed 60 packages, and audited 927 packages.” The root lock now records `expo-secure-store` `~58.0.3`, matching the root `package.json` change from the previous phase. `apps/client` in that same lock still resolves `expo-secure-store` **14.0.1**. The Expo app under `FRONTEND` already has **58.0.3** in its own install.

The first failure is treated as an incomplete install against a lock that still said 14.0.1 while `package.json` said 58.0.3, with the npm error line not preserved. The retry completed without hiding peer dependencies.

---

## 2. Workspace dependency repair

No new packages were added. No TypeScript path mapping was added. Strict checking was not disabled.

What changed is the successful root install aligning the root lock with the SecureStore range already written in root `package.json`. Shared UI dependencies stay as peer dependencies of `@hisaab/ui`. After the root install, those libraries resolve by walking up from `packages/ui` to the root `node_modules`.

---

## 3. TypeScript results

**PASS.**

`npx tsc --project tsconfig.json --noEmit` in `FRONTEND` finished with exit code 0. npm wrote a warning to stderr; the TypeScript compiler itself reported no errors.

---

## 4. Gradle cache investigation

| Item | Result |
|---|---|
| Wrapper URL | `https://services.gradle.org/distributions/gradle-9.4.1-bin.zip` |
| Timeout in the wrapper file | 10000 ms |
| JDK | OpenJDK 21 |
| Android Gradle Plugin | Not changed |
| Cache folder | `%USERPROFILE%\.gradle\wrapper\dists\gradle-9.4.1-bin\arn2x92ynaizyzdaamcbpbhtj` |
| Extracted distribution | Present. `bin\gradle.bat` exists. 191 jars are in `lib`. |
| Zip before this phase | Missing. Only `gradle-9.4.1-bin.zip.ok` and `.lck` were present. The wrapper treats a missing zip as “must download,” even when the extracted folder is already there. `--offline` does not skip that wrapper download. |
| Zip restored this phase | The extracted 9.4.1 folder was packed back into `gradle-9.4.1-bin.zip` in that same cache folder. Size **137,924,357** bytes. Gradle version was not changed and nothing was downloaded. |

---

## 5. Offline build attempt

**FAIL.**

`gradlew.bat assembleDebug --offline` in `FRONTEND/android` still tried to download `gradle-9.4.1-bin.zip` and stopped with `SocketTimeoutException` after 10 seconds. It was not retried. Android library downloads were never reached, so no missing Maven artifact is known yet.

No APK file exists at `FRONTEND/android/app/build/outputs/apk/debug/app-debug.apk`.

---

## 6. APK verification

**Not generated.** Size, package id, and debug variant cannot be verified from a file.

---

## 7. Connected device

The earlier phone is not the one connected now.

| Item | Now |
|---|---|
| Serial | `RZ8R31P5SGD` |
| ADB status | `device` (authorized) |
| Model | `SM-M127G` |
| Android | `13` |

`10BE8B22PZ000CS` / `I2305` / Android 16 is **not** in `adb devices`. Nothing was installed and no phone setting was changed.

---

## 8. Biometric security regression review

No biometric code was edited in this phase.

The current `packages/ui` lock still matches the required behavior: the PIN is not stored, the refresh token is the value in SecureStore, unlock does not call login, the server profile refresh runs before the dashboard mounts, cancel and failure keep the lock, logout deletes the protected token, and the web app does not use device biometrics. This is a code review, not a phone test.

---

## 9. Exact remaining blockers

1. The Gradle wrapper still starts a network download of the 9.4.1 zip and times out, so the debug APK cannot be built.
2. `apps/client` remains on `expo-secure-store` 14.0.1 inside the root lock. The app being built is `FRONTEND`, which is on 58.0.3.
3. No physical biometric test has been run.

---

## 10. Recommended next phase

Get one successful `assembleDebug` after the wrapper can read a distribution zip it accepts. Do not change the Gradle, Android Gradle Plugin, Expo, or React Native versions to force that. When `app-debug.apk` exists and is non-zero, stop and ask before installing it on `SM-M127G`.

---

## Check summary

| Check | Status |
|---|---|
| Workspace structure verified | **PASS** |
| Root `npm install --ignore-scripts` (second run) | **PASS** |
| First root install | **FAIL** (exit 1, error line not captured) |
| TypeScript | **PASS** |
| Expo doctor | **NOT RUN** this phase |
| Frontend tests | **NOT RUN** (no test script) |
| ESLint | **NOT RUN** (no lint script) |
| Gradle offline APK | **FAIL** |
| Device detection | **PASS** |
| APK install and device biometric test | **NOT RUN** |
