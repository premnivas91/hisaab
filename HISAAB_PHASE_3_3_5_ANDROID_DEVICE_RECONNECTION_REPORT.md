# Hisaab — Phase 3.3.5 Android device reconnection

**Date:** 2026-11-24  
**Installations or phone setting changes:** None

## 1. Detected devices

`adb devices -l` returned one device.

| Serial | Product | Model | Device name | Transport | ADB status |
|---|---|---|---|---|---|
| `10BE8B22PZ000CS` | `I2305i` | `I2305` | `I2305` | `10` | `device` |

No other phone was connected. The earlier `SM-M127G` (`RZ8R31P5SGD`) was not listed.

## 2. Confirmed identity

Properties were read from serial `10BE8B22PZ000CS`, not assumed from the serial alone.

| Property | Value |
|---|---|
| `ro.product.model` | `I2305` |
| `ro.product.manufacturer` | `vivo` |
| `ro.build.version.release` | `16` |
| `ro.build.version.sdk` | `36` |
| CPU ABI | `arm64-v8a` |

This is the expected I2305.

## 3. Android version and SDK

Android 16, SDK 36, 64-bit ARM.

## 4. ADB authorization

Status is `device`, which means USB debugging is authorized. It is not `unauthorized`, `offline`, or missing.

## 5. Readiness

| Check | Result |
|---|---|
| ADB connection | Pass |
| Harmless shell command `echo hisaab-adb-ok` | Returned `hisaab-adb-ok` |
| Package manager `pm path android` | Returned `package:/system/framework/framework-res.apk` |
| Ready for a future install command | Yes |

## 6. Connection issues

None on this check.

## 7. What was not done

No APK was installed or removed. No app data was cleared. Developer settings were not changed. The phone was not rebooted. Biometric tests were not run. Source code and dependencies were not modified. Nothing was deployed.

## Decision

The vivo I2305, serial `10BE8B22PZ000CS`, is ready for the next APK installation phase. Installation still needs a built `app-debug.apk` and a separate approval. The debug APK was not produced in the earlier Gradle phase.
