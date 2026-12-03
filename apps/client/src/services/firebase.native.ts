import { getApp } from '@react-native-firebase/app';
import {
  PhoneAuthProvider,
  getAuth,
  signInWithCredential,
  verifyPhoneNumber,
} from '@react-native-firebase/auth';
import { normalizePhoneNumber } from './firebaseConfig';

export { getPhoneAuthErrorCode, getPhoneAuthErrorMessage, logPhoneAuthError, normalizePhoneNumber } from './firebaseConfig';

const SMS_AUTO_RETRIEVAL_TIMEOUT_SECONDS = 60;
let activeRequest = 0;
let autoVerificationCompleted = false;

/** True once per successful Android instant verification. Manual OTP stays available otherwise. */
export function consumeAutoVerificationCompleted(): boolean {
  const completed = autoVerificationCompleted;
  autoVerificationCompleted = false;
  return completed;
}

type VerificationSnapshot = {
  state: 'sent' | 'timeout' | 'verified' | 'error';
  verificationId: string;
  code: string | null;
  error: { code?: string; message?: string } | null;
};

export type VerificationCallbacks = {
  onAutoVerified?: () => void | Promise<void>;
  onVerificationError?: (error: unknown) => void;
};

/** Invalidate callbacks and IDs from a previous OTP request. */
export function clearPhoneVerificationSession() {
  activeRequest += 1;
}

export function getFirebaseAuth() {
  return getAuth(getApp());
}

/** Keep native SMS auto-retrieval within Firebase Android's 0–120 second limit. */
export function sendPhoneVerificationCode(
  phoneNumber: string,
  forceResend = false,
  callbacks: VerificationCallbacks = {},
): Promise<string> {
  const startTime = Date.now();
  if (
    !Number.isInteger(SMS_AUTO_RETRIEVAL_TIMEOUT_SECONDS) ||
    SMS_AUTO_RETRIEVAL_TIMEOUT_SECONDS < 0 ||
    SMS_AUTO_RETRIEVAL_TIMEOUT_SECONDS > 120
  ) {
    throw new Error('SMS auto-retrieval timeout must be between 0 and 120 seconds.');
  }

  const auth = getFirebaseAuth();
  const requestId = ++activeRequest;
  autoVerificationCompleted = false;
  const normalized = normalizePhoneNumber(phoneNumber);

  if (__DEV__) {
    console.log(`[HISAAB_OTP][01_SEND] Initiating SMS dispatch: Platform=android, forceResend=${forceResend}`);
  }

  const listener = verifyPhoneNumber(
    auth,
    normalized,
    SMS_AUTO_RETRIEVAL_TIMEOUT_SECONDS,
    forceResend,
  );

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const returnVerificationId = (snapshot: VerificationSnapshot) => {
      if (requestId !== activeRequest || settled || !snapshot.verificationId) return;
      settled = true;
      const elapsed = Date.now() - startTime;
      if (__DEV__) {
        console.log(`[HISAAB_OTP][01_SEND] SMS OTP dispatched: state=${snapshot.state}, hasVerificationId=true, elapsed=${elapsed}ms`);
      }
      resolve(snapshot.verificationId);
    };

    listener.on(
      'state_changed',
      (snapshot: VerificationSnapshot) => {
        if (requestId !== activeRequest) return;
        if (snapshot.state === 'sent' || snapshot.state === 'timeout') {
          // A retrieval timeout only stops automatic SMS detection. Manual OTP remains usable.
          returnVerificationId(snapshot);
        } else if (snapshot.state === 'verified' && snapshot.code) {
          void (async () => {
            try {
              if (requestId !== activeRequest) return;
              if (__DEV__) {
                console.log(`[HISAAB_OTP][02_CONFIRM] Auto-retrieval verified SMS code`);
              }
              const credential = PhoneAuthProvider.credential(snapshot.verificationId, snapshot.code!);
              const userCredential = await signInWithCredential(auth, credential);
              if (__DEV__) {
                const user = userCredential?.user;
                console.log(`[HISAAB_OTP][03_FIREBASE_USER] Auto-verified user: hasUid=${Boolean(user?.uid)}, hasPhone=${Boolean(user?.phoneNumber)}`);
              }
              await callbacks.onAutoVerified?.();
              autoVerificationCompleted = true;
              returnVerificationId(snapshot);
            } catch (error) {
              if (__DEV__) {
                console.warn(`[HISAAB_OTP][02_CONFIRM] Auto-verification sign-in failed:`, error);
              }
              callbacks.onVerificationError?.(error);
            }
          })();
        }
      },
      (error) => {
        if (requestId !== activeRequest) return;
        const elapsed = Date.now() - startTime;
        const errCode = (error as any)?.code || 'unknown';
        const errMsg = (error as any)?.message || 'Failed to dispatch SMS';
        if (__DEV__) {
          console.warn(`[HISAAB_OTP][01_SEND] SMS dispatch failed: code=${errCode}, message=${errMsg}, elapsed=${elapsed}ms`);
        }
        if (!settled) {
          settled = true;
          reject(error);
        } else {
          callbacks.onVerificationError?.(error);
        }
      },
    );
  });
}

export async function confirmPhoneVerificationCode(verificationId: string, code: string): Promise<any> {
  const startTime = Date.now();
  const cleanId = verificationId?.trim();
  const cleanCode = code?.trim().replace(/\D/g, '');

  if (!cleanId) {
    if (__DEV__) {
      console.warn(`[HISAAB_OTP][02_CONFIRM] Confirmation rejected: missing verificationId`);
    }
    throw { code: 'auth/invalid-verification-id', message: 'Verification session expired. Request a new verification code.' };
  }

  if (!cleanCode || cleanCode.length !== 6) {
    if (__DEV__) {
      console.warn(`[HISAAB_OTP][02_CONFIRM] Confirmation rejected: code length is ${cleanCode?.length ?? 0}`);
    }
    throw { code: 'auth/invalid-verification-code', message: 'Enter a valid 6-digit verification code.' };
  }

  if (__DEV__) {
    console.log(`[HISAAB_OTP][02_CONFIRM] Confirming OTP: Platform=android, hasVerificationId=true`);
  }

  try {
    const credential = PhoneAuthProvider.credential(cleanId, cleanCode);
    const userCredential = await signInWithCredential(getFirebaseAuth(), credential);
    const elapsed = Date.now() - startTime;

    if (__DEV__) {
      console.log(`[HISAAB_OTP][02_CONFIRM] Confirmation succeeded: elapsed=${elapsed}ms`);
    }

    const user = userCredential?.user;
    if (!user) {
      if (__DEV__) {
        console.warn(`[HISAAB_OTP][03_FIREBASE_USER] User check failed: user record null`);
      }
      throw { code: 'auth/user-not-found', message: 'Authenticated user record was not returned by Firebase.' };
    }

    if (__DEV__) {
      console.log(`[HISAAB_OTP][03_FIREBASE_USER] Acquired Firebase user: hasUid=${Boolean(user.uid)}, hasPhone=${Boolean(user.phoneNumber)}, isAnonymous=${user.isAnonymous}`);
    }

    return userCredential;
  } catch (error: any) {
    const elapsed = Date.now() - startTime;
    const errCode = (error as any)?.code || 'unknown';
    const errMsg = (error as any)?.message || 'OTP confirmation failed';
    if (__DEV__) {
      console.warn(`[HISAAB_OTP][02_CONFIRM] Confirmation failed: code=${errCode}, message=${errMsg}, elapsed=${elapsed}ms`);
    }
    throw error;
  }
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string> {
  const startTime = Date.now();
  const auth = getFirebaseAuth();
  const user = auth.currentUser;

  if (!user) {
    if (__DEV__) {
      console.warn(`[HISAAB_OTP][04_ID_TOKEN] Token acquisition failed: no current user`);
    }
    throw { code: 'auth/no-current-user', message: 'Firebase did not find an active authenticated user.' };
  }

  try {
    const token = await user.getIdToken(forceRefresh);
    const elapsed = Date.now() - startTime;
    if (!token) {
      if (__DEV__) {
        console.warn(`[HISAAB_OTP][04_ID_TOKEN] Token acquisition failed: empty token returned`);
      }
      throw { code: 'auth/null-id-token', message: 'Firebase did not provide an authenticated ID token.' };
    }

    if (__DEV__) {
      console.log(`[HISAAB_OTP][04_ID_TOKEN] ID token acquired: length=${token.length}, elapsed=${elapsed}ms`);
    }
    return token;
  } catch (error: any) {
    const elapsed = Date.now() - startTime;
    if (__DEV__) {
      console.warn(`[HISAAB_OTP][04_ID_TOKEN] Token acquisition error: code=${error?.code || 'unknown'}, elapsed=${elapsed}ms`);
    }
    throw error;
  }
}

export function getFirebaseApp() {
  return getApp();
}
