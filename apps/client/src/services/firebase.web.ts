import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  RecaptchaVerifier,
  setPersistence,
  signInWithPhoneNumber,
  type Auth,
  type ConfirmationResult,
} from 'firebase/auth';
import { getFirebaseWebConfig, normalizePhoneNumber, shouldUseFirebaseAuthEmulator } from './firebaseConfig';

export { getPhoneAuthErrorCode, getPhoneAuthErrorMessage, logPhoneAuthError, normalizePhoneNumber } from './firebaseConfig';

export type VerificationCallbacks = {
  onAutoVerified?: () => void | Promise<void>;
  onVerificationError?: (error: unknown) => void;
};

let authPromise: Promise<Auth> | null = null;
let webVerifier: RecaptchaVerifier | null = null;
const webConfirmationById = new Map<string, ConfirmationResult>();
const RECAPTCHA_CONTAINER_ID = 'hisaab-firebase-recaptcha';
let activeVerificationId: string | null = null;

function getOrInitializeFirebaseApp() {
  const { apiKey, authDomain, projectId, appId, messagingSenderId, storageBucket } = getFirebaseWebConfig();
  return getApps().length > 0
    ? getApp()
    : initializeApp({
        apiKey,
        authDomain,
        projectId,
        appId,
        messagingSenderId,
        storageBucket,
      });
}

export function getFirebaseApp() {
  return getOrInitializeFirebaseApp();
}

export function getFirebaseAuth(): Promise<Auth> {
  if (!authPromise) {
    authPromise = (async () => {
      const auth = getAuth(getOrInitializeFirebaseApp());
      if (shouldUseFirebaseAuthEmulator()) {
        const host = process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST;
        if (!host || host.includes('://')) {
          throw new Error('Set EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST for the local Auth Emulator.');
        }
        const { connectAuthEmulator } = require('firebase/auth') as typeof import('firebase/auth');
        connectAuthEmulator(auth, `http://${host}`, { disableWarnings: true });
        auth.settings.appVerificationDisabledForTesting = true;
      }
      await setPersistence(auth, browserLocalPersistence);
      return auth;
    })().catch((error) => {
      authPromise = null;
      throw error;
    });
  }
  return authPromise;
}

function mountFreshRecaptchaContainer(): HTMLElement {
  if (typeof document === 'undefined') {
    throw new Error('Phone verification requires a browser.');
  }
  document.getElementById(RECAPTCHA_CONTAINER_ID)?.remove();
  const container = document.createElement('div');
  container.id = RECAPTCHA_CONTAINER_ID;
  document.body.appendChild(container);
  return container;
}

function clearWebVerifier() {
  try {
    webVerifier?.clear();
  } catch {
    // The widget is already gone after a failed send.
  }
  webVerifier = null;
  if (typeof document !== 'undefined') {
    document.getElementById(RECAPTCHA_CONTAINER_ID)?.remove();
  }
}

/** Invalidate the current OTP session so an edited number cannot reuse its confirmation. */
export function clearPhoneVerificationSession() {
  activeVerificationId = null;
  webConfirmationById.clear();
  clearWebVerifier();
}

/** Send an SMS via Firebase Web Auth and reset/recreate reCAPTCHA for every request. */
export async function sendPhoneVerificationCode(
  phoneNumber: string,
  _forceResend = false,
  callbacks: VerificationCallbacks = {},
): Promise<string> {
  clearPhoneVerificationSession();

  const auth = await getFirebaseAuth();
  if (shouldUseFirebaseAuthEmulator()) {
    const confirmation = await signInWithPhoneNumber(auth, normalizePhoneNumber(phoneNumber), {
      type: 'recaptcha',
      verify: async () => 'emulator',
    });
    webConfirmationById.set(confirmation.verificationId, confirmation);
    activeVerificationId = confirmation.verificationId;
    return confirmation.verificationId;
  }
  let verifier: RecaptchaVerifier | null = null;
  // signInWithPhoneNumber renders the widget. Rendering it first consumes the token
  // and the SMS request then fails with auth/invalid-app-credential.
  verifier = new RecaptchaVerifier(auth, mountFreshRecaptchaContainer(), {
    size: 'invisible',
    callback: () => undefined,
    'expired-callback': () => {
      if (webVerifier === verifier) {
        clearWebVerifier();
        webConfirmationById.clear();
        callbacks.onVerificationError?.({ code: 'auth/recaptcha-expired' });
      }
    },
  });
  webVerifier = verifier;

  try {
    const confirmation = await signInWithPhoneNumber(
      auth,
      normalizePhoneNumber(phoneNumber),
      verifier,
    );
    webConfirmationById.set(confirmation.verificationId, confirmation);
    activeVerificationId = confirmation.verificationId;
    return confirmation.verificationId;
  } catch (error) {
    if (webVerifier === verifier) clearWebVerifier();
    throw error;
  }
}

export async function confirmPhoneVerificationCode(verificationId: string, code: string): Promise<any> {
  const cleanId = verificationId?.trim();
  const cleanCode = code?.trim().replace(/\D/g, '');
  const confirmation = activeVerificationId === cleanId
    ? webConfirmationById.get(cleanId)
    : undefined;
  if (!confirmation) throw { code: 'auth/session-expired' };

  try {
    const userCredential = await confirmation.confirm(cleanCode);
    clearPhoneVerificationSession();
    return userCredential;
  } catch (error) {
    // Incorrect codes should remain retryable; expired/invalid sessions are invalidated.
    const code = (error as { code?: string })?.code ?? '';
    if (code === 'auth/code-expired' || code === 'auth/session-expired' || code === 'auth/invalid-verification-id') {
      clearPhoneVerificationSession();
    }
    throw error;
  }
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string> {
  const auth = await getFirebaseAuth();
  const user = auth.currentUser;
  if (!user) throw new Error('Firebase did not find an active authenticated user.');
  const token = await user.getIdToken(forceRefresh);
  if (!token) throw new Error('Firebase did not provide an authenticated ID token.');
  return token;
}
