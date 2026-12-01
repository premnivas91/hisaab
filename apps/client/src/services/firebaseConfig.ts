const E164_PATTERN = /^\+[1-9]\d{7,14}$/;

/** Normalize national numbers (India by default) or explicit international E.164 input. */
export function normalizePhoneNumber(input: string, countryCode = '+91'): string {
  const trimmed = input.trim();
  const digits = trimmed.replace(/\D/g, '');

  if (trimmed.startsWith('+')) {
    const normalized = `+${digits}`;
    if (E164_PATTERN.test(normalized)) return normalized;
    throw new Error('Enter a valid phone number with its country code.');
  }

  const countryDigits = countryCode.replace(/\D/g, '');
  if (!countryDigits) throw new Error('Choose a valid country calling code.');

  const normalized = `+${countryDigits}${digits.replace(/^0+/, '')}`;
  if (!E164_PATTERN.test(normalized)) {
    throw new Error('Enter a valid phone number with its country code.');
  }
  return normalized;
}

export function getPhoneAuthErrorMessage(error: unknown): string {
  const code = getPhoneAuthErrorCode(error);
  switch (code) {
    case 'auth/invalid-phone-number':
    case 'auth/missing-phone-number':
      return 'That phone number is invalid. Check the number and country code.';
    case 'auth/invalid-verification-code':
      return 'That verification code is incorrect. Check it and try again.';
    case 'auth/code-expired':
    case 'auth/session-expired':
    case 'auth/invalid-verification-id':
    case 'auth/missing-verification-id':
      return 'This verification code has expired. Request a new code and try again.';
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded':
      return 'Too many attempts. Please wait a while before trying again.';
    case 'auth/network-request-failed':
      return 'Could not connect. Check your internet connection and try again.';
    case 'auth/app-not-authorized':
    case 'auth/unauthorized-domain':
      return 'Phone sign-in is not enabled for this site. Add this domain in Firebase Authentication and try again.';
    case 'auth/operation-not-allowed':
      return 'Phone sign-in is not enabled for this app. Contact support or try again later.';
    case 'auth/captcha-check-failed':
    case 'auth/invalid-recaptcha-token':
    case 'auth/recaptcha-expired':
    case 'auth/missing-client-identifier':
    case 'auth/invalid-app-credential':
    case 'auth/app-verification-failed':
    case 'auth/missing-app-credential':
      return 'Phone verification could not be completed. Refresh the page or reinstall the app, then try again.';
    default: {
      const message = (error as { message?: unknown })?.message;
      if (
        !code &&
        typeof message === 'string' &&
        message.trim() &&
        !/https?:\/\/|\/api\/|firebase/i.test(message)
      ) {
        return message.trim();
      }
      return 'We could not verify this number right now. Please try again.';
    }
  }
}

export function getPhoneAuthErrorCode(error: unknown): string {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' ? code : '';
}

/** Log only Firebase's error code and a sanitized message; never OTP, token, or phone data. */
export function logPhoneAuthError(error: unknown, context: 'send' | 'verify' | 'auto-verify'): void {
  if (!__DEV__) return;
  const code = getPhoneAuthErrorCode(error) || 'unknown';
  const message = (error as { message?: unknown })?.message;
  const safeMessage = typeof message === 'string'
    ? message.replace(/\+?\d{7,15}/g, '[number]').replace(/\b\d{6}\b/g, '[code]').slice(0, 240)
    : 'No Firebase error message provided.';
  console.warn(`[Firebase Phone Auth:${context}] ${code}: ${safeMessage}`);
}

/** True only for an explicit local dev flag. Production bundles keep __DEV__ false. */
export function shouldUseFirebaseAuthEmulator(): boolean {
  return Boolean(__DEV__) && process.env.EXPO_PUBLIC_USE_FIREBASE_AUTH_EMULATOR === 'true';
}

/** Public Firebase Web app settings only. Never place Admin credentials here. */
export function getFirebaseWebConfig() {
  if (shouldUseFirebaseAuthEmulator()) {
    const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) {
      throw new Error('Local Auth Emulator requires EXPO_PUBLIC_FIREBASE_PROJECT_ID.');
    }
    return {
      apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'local-emulator',
      authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'local',
      projectId,
      appId: process.env.EXPO_PUBLIC_FIREBASE_WEB_APP_ID || 'local',
      messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || 'local',
      storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    };
  }
  const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  const appId = process.env.EXPO_PUBLIC_FIREBASE_WEB_APP_ID;
  const messagingSenderId = process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID;
  const storageBucket = process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET;

  if (!apiKey || !authDomain || !projectId || !appId || !messagingSenderId) {
    throw new Error('Web phone sign-in is not configured. Add the complete Firebase Web app configuration.');
  }

  return { apiKey, authDomain, projectId, appId, messagingSenderId, storageBucket };
}
