# Firebase Phone Auth Android Release Checklist

## Verified in this repository

- Expo client application ID and Gradle `applicationId`: `com.hisaab.client`.
- `apps/client/android/app/google-services.json` selects project `hisaab-54f63`, project number `958582246692`, and Firebase Android app ID `1:958582246692:android:2eb21335465cd46829f7b1` for that package.
- Expo Android `googleServicesFile` points at the native app copy; the Google Services Gradle plugin processes it into `app/build/generated/res/processDebugGoogleServices/values/values.xml`.
- Expo SDK 58 config retains `expo-router` and `expo-secure-store`; native autolinking resolves Firebase App/Auth, SecureStore, and `expo-dev-client`.
- EAS development and production profiles use `https://api.hisaab.hitasoft.com/api/v1`. Production client API resolution rejects non-HTTPS or missing URLs.
- Production Gradle builds do not fall back to the debug key. Configure an upload signing key via EAS credentials or the `HISAAB_UPLOAD_*` Gradle environment variables.
- No Firebase test phone numbers or static OTP values are configured in the client production profile.

## Firebase Console and signing checks (not verifiable from this checkout)

1. In Firebase Console, open Authentication → Sign-in method and enable **Phone**.
2. In Authentication settings, set the SMS region policy to allow India (`IN`); keep other countries disabled unless intentionally supported.
3. In Project settings → Your apps → Android app `com.hisaab.client`, register SHA-1 and SHA-256 fingerprints for:
   - local debug key (`apps/client/android/app/debug.keystore`),
   - EAS development build signing certificate,
   - EAS/Play upload certificate, and
   - Play App Signing app-signing certificate from Play Console (distinct from the upload certificate).
4. After registering fingerprints, download the refreshed `google-services.json` for `com.hisaab.client` and replace both the root file and `apps/client/android/app/google-services.json` with the same file. Confirm the OAuth clients/fingerprints are present where needed.
5. Confirm Android Firebase Auth uses Play Integrity app verification in Play-distributed builds. Verify the configured fallback is reCAPTCHA for devices where Play Integrity cannot be used; test on Play internal track and a non-Play device. Do not disable app verification in production.
6. Ensure Firebase Admin uses workload identity/ADC or secret-manager injected credentials. Never commit a service-account key or put one in EAS client variables.
7. Remove any Firebase Console test phone numbers before production release. This repository has no test-number configuration.
8. Confirm the production API URL resolves to the intended live HTTPS API and that TLS is valid.

## Build commands

From `apps/client` after `eas login` and `eas build:configure`:

```powershell
npx eas build --platform android --profile development
npx eas build --platform android --profile production
```

These commands submit builds to EAS Build only; they do not publish to Play Store. Download and inspect the development APK before testing OTP delivery. Download the production AAB, verify its application ID/version/signing certificate, and upload it manually to Play Console when approved.

For a local debug install (not a production AAB):

```powershell
cd android
./gradlew.bat :app:assembleDebug
```

For local release AAB after configuring all four `HISAAB_UPLOAD_*` variables in a secure shell or CI secret store:

```powershell
cd android
./gradlew.bat :app:bundleRelease
```

## Current account/build blockers

- EAS CLI is available through `npx`, but this environment is not logged in to Expo, so cloud builds cannot be started here.
- No upload keystore or local upload signing variables are present. The release Gradle build intentionally has no debug-signing fallback.
- SHA fingerprints and Play App Signing certificate require access to local/EAS/Play signing material and Firebase Console.
- Phone provider, India SMS region policy, Play Integrity settings, and project quotas require Firebase Console access.
