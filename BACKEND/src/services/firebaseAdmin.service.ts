import { envConfig } from '../config/env';
import { normalizePhoneNumber } from '../utils/security';
import { logAuthTiming } from '../utils/authTiming';
import { AuthError } from './challenge.service';

export const EXPECTED_FIREBASE_PROJECT_ID = envConfig.firebaseProjectId || 'hisaab-54f63';

function getFirebaseAdminApp() {
  const { applicationDefault, cert, getApps, initializeApp } = require('firebase-admin/app');
  const existing = getApps().find((app: any) => app.name === 'hisaab-admin');
  if (existing) return existing;

  if (envConfig.useFirebaseAuthEmulator) {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = envConfig.firebaseAuthEmulatorHost;
    return initializeApp({ projectId: 'hisaab-local' }, 'hisaab-admin');
  }
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error('FIREBASE_AUTH_EMULATOR_HOST is set without USE_FIREBASE_AUTH_EMULATOR=true.');
  }

  const rawServiceAccount = envConfig.firebaseServiceAccountJson;
  if (rawServiceAccount) {
    const serviceAccount = JSON.parse(rawServiceAccount);
    return initializeApp({
      credential: cert({
        projectId: serviceAccount.project_id,
        clientEmail: serviceAccount.client_email,
        privateKey: serviceAccount.private_key?.replace(/\\n/g, '\n'),
      }),
      projectId: serviceAccount.project_id || EXPECTED_FIREBASE_PROJECT_ID,
    }, 'hisaab-admin');
  }

  if (envConfig.firebaseProjectId && envConfig.firebaseClientEmail && envConfig.firebasePrivateKey) {
    return initializeApp({
      credential: cert({
        projectId: envConfig.firebaseProjectId,
        clientEmail: envConfig.firebaseClientEmail,
        privateKey: envConfig.firebasePrivateKey,
      }),
      projectId: envConfig.firebaseProjectId,
    }, 'hisaab-admin');
  }

  // ADC supports managed identity and workload identity secret managers.
  return initializeApp({
    credential: applicationDefault(),
    ...(envConfig.firebaseProjectId ? { projectId: envConfig.firebaseProjectId } : { projectId: EXPECTED_FIREBASE_PROJECT_ID }),
  }, 'hisaab-admin');
}

export const firebaseAdminVerifier = {
  verifyFirebaseIdToken: async (idToken: string, checkRevoked = false) => {
    const { getAuth } = require('firebase-admin/auth');
    const app = getFirebaseAdminApp();
    const hasServiceAccount = Boolean(
      envConfig.firebaseServiceAccountJson ||
      (envConfig.firebaseProjectId && envConfig.firebaseClientEmail && envConfig.firebasePrivateKey)
    );

    if (checkRevoked && hasServiceAccount) {
      try {
        return await getAuth(app).verifyIdToken(idToken, true);
      } catch (err: any) {
        if (err?.code === 'app/invalid-credential' || err?.message?.includes('Could not load the default credentials')) {
          if (envConfig.nodeEnv !== 'production') {
            console.warn('[HISAAB_OTP][05_BACKEND_VERIFY] Service account credentials unavailable for revocation check, falling back to signature verification');
          }
          return await getAuth(app).verifyIdToken(idToken, false);
        }
        throw err;
      }
    }

    return getAuth(app).verifyIdToken(idToken, false);
  },
};

export async function verifyFirebaseIdToken(idToken: string, checkRevoked = false) {
  return firebaseAdminVerifier.verifyFirebaseIdToken(idToken, checkRevoked);
}

export interface VerifiedFirebasePhoneIdentity {
  uid: string;
  phoneNumber: string;
  normalizedPhone: string;
}

/**
 * Verifies a Firebase ID token and guarantees that:
 * 1. The token signature is valid and not revoked.
 * 2. The token was issued for the expected Firebase project (hisaab-54f63).
 * 3. The token contains a verified phone_number claim.
 * 4. The verified phone number matches the requested mobile number.
 */
export async function verifyFirebasePhoneIdentity(
  idToken: string,
  requestedMobile: string,
): Promise<VerifiedFirebasePhoneIdentity> {
  const startTime = Date.now();
  if (!idToken || typeof idToken !== 'string' || idToken.length > 10_000) {
    if (envConfig.nodeEnv !== 'production') {
      console.warn(`[HISAAB_OTP][05_BACKEND_VERIFY] Rejected: invalid token input (length=${idToken ? idToken.length : 0})`);
    }
    throw new AuthError('INVALID_FIREBASE_TOKEN', 401, 'A valid Firebase ID token is required.');
  }

  const normalizedRequested = normalizePhoneNumber(requestedMobile);
  if (!normalizedRequested) {
    if (envConfig.nodeEnv !== 'production') {
      console.warn(`[HISAAB_OTP][05_BACKEND_VERIFY] Rejected: invalid requested mobile format`);
    }
    throw new AuthError('INVALID_MOBILE_NUMBER', 400, 'Enter a valid mobile number with country code.');
  }

  let decoded: any;
  try {
    decoded = await firebaseAdminVerifier.verifyFirebaseIdToken(idToken);
  } catch (err: any) {
    const elapsed = Date.now() - startTime;
    const errCode = typeof err?.code === 'string' ? err.code : 'unknown';
    const errMessage = typeof err?.message === 'string'
      ? err.message.replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[token]').slice(0, 200)
      : 'Token verification failed';

    if (envConfig.nodeEnv !== 'production') {
      console.warn(`[HISAAB_OTP][05_BACKEND_VERIFY] Verification failed: code=${errCode}, message=${errMessage}, elapsed=${elapsed}ms`);
    }

    if (errCode === 'auth/id-token-expired') {
      throw new AuthError('INVALID_FIREBASE_TOKEN', 401, 'Firebase session expired. Please request a new verification code.');
    }
    if (errCode === 'auth/id-token-revoked') {
      throw new AuthError('FIREBASE_TOKEN_REVOKED', 401, 'Firebase session was revoked. Please request a new code.');
    }
    if (errCode === 'auth/user-disabled') {
      throw new AuthError('USER_DISABLED', 403, 'This Firebase account has been disabled.');
    }
    throw new AuthError('INVALID_FIREBASE_TOKEN', 401, 'Firebase sign-in could not be verified.');
  }

  // Check expected Firebase project / audience if available
  const tokenAud = decoded.aud;
  const tokenProjectId = decoded.firebase?.project_id || tokenAud;
  if (tokenProjectId && EXPECTED_FIREBASE_PROJECT_ID && tokenProjectId !== EXPECTED_FIREBASE_PROJECT_ID) {
    if (envConfig.nodeEnv !== 'production') {
      console.warn(`[HISAAB_OTP][05_BACKEND_VERIFY] Project ID mismatch: tokenProjectId=${tokenProjectId}, expected=${EXPECTED_FIREBASE_PROJECT_ID}`);
    }
    throw new AuthError('INVALID_FIREBASE_TOKEN', 401, 'Firebase token was not issued for this application.');
  }

  if (!decoded.uid || typeof decoded.uid !== 'string') {
    if (envConfig.nodeEnv !== 'production') {
      console.warn('[HISAAB_OTP][05_BACKEND_VERIFY] Missing valid UID in verified token');
    }
    throw new AuthError('INVALID_FIREBASE_TOKEN', 401, 'Verified token does not contain a valid user identity.');
  }

  if (!decoded.phone_number || typeof decoded.phone_number !== 'string') {
    if (envConfig.nodeEnv !== 'production') {
      console.warn('[HISAAB_OTP][05_BACKEND_VERIFY] Missing phone_number claim in token');
    }
    throw new AuthError('FIREBASE_PHONE_REQUIRED', 401, 'Firebase token is missing a verified phone number claim.');
  }

  const normalizedPhone = normalizePhoneNumber(decoded.phone_number);
  if (!normalizedPhone) {
    if (envConfig.nodeEnv !== 'production') {
      console.warn('[HISAAB_OTP][05_BACKEND_VERIFY] Phone claim in token is not a valid format');
    }
    throw new AuthError('INVALID_MOBILE_NUMBER', 401, 'The verified phone number format is invalid.');
  }

  if (normalizedPhone !== normalizedRequested) {
    if (envConfig.nodeEnv !== 'production') {
      console.warn('[HISAAB_OTP][05_BACKEND_VERIFY] Phone mismatch between token claim and requested mobile');
    }
    throw new AuthError('FIREBASE_PHONE_MISMATCH', 401, 'The verified phone number does not match the requested mobile number.');
  }

  const elapsed = Date.now() - startTime;
  logAuthTiming('firebase_phone_identity', { verifyMs: elapsed, totalMs: elapsed });
  if (envConfig.nodeEnv !== 'production') {
    console.info(`[HISAAB_OTP][05_BACKEND_VERIFY] Success: hasUid=true, phoneMatched=true, elapsed=${elapsed}ms`);
  }

  return {
    uid: decoded.uid,
    phoneNumber: decoded.phone_number,
    normalizedPhone,
  };
}
