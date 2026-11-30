import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const ENABLED_KEY = 'hisaab_biometric_enabled';
const USER_KEY = 'hisaab_biometric_user_id';

export type BiometricKind = 'fingerprint' | 'face' | 'iris' | 'device';

export interface BiometricAvailability {
  available: boolean;
  kinds: BiometricKind[];
  reason: string;
}

function isNativeApp(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

async function readFlag(key: string): Promise<string | null> {
  if (!isNativeApp()) return null;
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function getBiometricAvailability(): Promise<BiometricAvailability> {
  if (!isNativeApp()) {
    return {
      available: false,
      kinds: [],
      reason: 'Fingerprint and face unlock are available in the Android and iOS apps. This browser keeps using your PIN.',
    };
  }

  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const enrolled = hasHardware ? await LocalAuthentication.isEnrolledAsync() : false;
    const types = hasHardware ? await LocalAuthentication.supportedAuthenticationTypesAsync() : [];
    const kinds: BiometricKind[] = types.map((type) => {
      if (type === LocalAuthentication.AuthenticationType.FINGERPRINT) return 'fingerprint';
      if (type === LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) return 'face';
      if (type === LocalAuthentication.AuthenticationType.IRIS) return 'iris';
      return 'device';
    });

    if (!hasHardware) {
      return { available: false, kinds, reason: 'This device cannot use fingerprint or face unlock.' };
    }
    if (!enrolled) {
      return {
        available: false,
        kinds,
        reason: 'Add a fingerprint, face, or device passcode in the phone settings before turning this on.',
      };
    }
    return { available: true, kinds, reason: '' };
  } catch {
    return { available: false, kinds: [], reason: 'Biometric unlock could not be checked on this device.' };
  }
}

export async function promptDeviceAuth(promptMessage: string): Promise<boolean> {
  if (!isNativeApp()) return false;
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage,
    cancelLabel: 'Use PIN',
    fallbackLabel: 'Use device passcode',
    disableDeviceFallback: false,
  });
  return result.success === true;
}

export async function getBiometricUserId(): Promise<string | null> {
  const enabled = await readFlag(ENABLED_KEY);
  const userId = await readFlag(USER_KEY);
  if (enabled !== '1' || !userId) return null;
  return userId;
}

export async function isBiometricEnabledFor(userId?: string): Promise<boolean> {
  const stored = await getBiometricUserId();
  if (!stored) return false;
  if (userId && stored !== userId) return false;
  return true;
}

/** Records that this device may unlock the already issued session. The PIN is never stored. */
export async function enableBiometric(userId: string): Promise<boolean> {
  const availability = await getBiometricAvailability();
  if (!availability.available) return false;
  const confirmed = await promptDeviceAuth('Confirm biometric unlock for this Hisaab account');
  if (!confirmed) return false;
  await SecureStore.setItemAsync(ENABLED_KEY, '1');
  await SecureStore.setItemAsync(USER_KEY, userId);
  return true;
}

export async function disableBiometric(): Promise<void> {
  if (!isNativeApp()) return;
  await SecureStore.deleteItemAsync(ENABLED_KEY);
  await SecureStore.deleteItemAsync(USER_KEY);
}
