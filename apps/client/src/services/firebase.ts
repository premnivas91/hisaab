import { Platform } from 'react-native';

export {
  normalizePhoneNumber,
  getPhoneAuthErrorMessage,
  getPhoneAuthErrorCode,
  logPhoneAuthError,
  getFirebaseWebConfig,
} from './firebaseConfig';

export type VerificationCallbacks = {
  onAutoVerified?: () => void | Promise<void>;
  onVerificationError?: (error: unknown) => void;
};

export function consumeAutoVerificationCompleted(): boolean {
  if (Platform.OS === 'web') return false;
  return require('./firebase.native').consumeAutoVerificationCompleted();
}

export function clearPhoneVerificationSession(): void {
  if (Platform.OS === 'web') {
    return require('./firebase.web').clearPhoneVerificationSession();
  }
  return require('./firebase.native').clearPhoneVerificationSession();
}

export function sendPhoneVerificationCode(
  phoneNumber: string,
  forceResend = false,
  callbacks: VerificationCallbacks = {},
): Promise<string> {
  if (Platform.OS === 'web') {
    return require('./firebase.web').sendPhoneVerificationCode(phoneNumber, forceResend, callbacks);
  }
  return require('./firebase.native').sendPhoneVerificationCode(phoneNumber, forceResend, callbacks);
}

export function confirmPhoneVerificationCode(verificationId: string, code: string): Promise<any> {
  if (Platform.OS === 'web') {
    return require('./firebase.web').confirmPhoneVerificationCode(verificationId, code);
  }
  return require('./firebase.native').confirmPhoneVerificationCode(verificationId, code);
}

export function getFirebaseIdToken(forceRefresh = false): Promise<string> {
  if (Platform.OS === 'web') {
    return require('./firebase.web').getFirebaseIdToken(forceRefresh);
  }
  return require('./firebase.native').getFirebaseIdToken(forceRefresh);
}

export function getFirebaseAuth(): any {
  if (Platform.OS === 'web') {
    return require('./firebase.web').getFirebaseAuth();
  }
  return require('./firebase.native').getFirebaseAuth();
}

export function getFirebaseApp(): any {
  if (Platform.OS === 'web') {
    return require('./firebase.web').getFirebaseApp();
  }
  return require('./firebase.native').getFirebaseApp();
}
