import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';

export interface DeviceAuthCapability {
  supported: boolean;
  hardware: boolean;
  enrolled: boolean;
  fingerprint: boolean;
  face: boolean;
  deviceCredential: boolean;
  statusMessage: string;
}

export async function getDeviceAuthCapability(): Promise<DeviceAuthCapability> {
  if (Platform.OS === 'web') {
    return {
      supported: false,
      hardware: false,
      enrolled: false,
      fingerprint: false,
      face: false,
      deviceCredential: false,
      statusMessage: 'Biometric and device-lock sign-in are available in the Android and iOS app.',
    };
  }

  const [hardware, enrolled, types, level] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
    LocalAuthentication.supportedAuthenticationTypesAsync(),
    LocalAuthentication.getEnrolledLevelAsync(),
  ]);

  const fingerprint = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
  const face = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
  const deviceCredential = level !== LocalAuthentication.SecurityLevel.NONE;
  const supported = hardware || deviceCredential;

  let statusMessage = 'This device can unlock Hisaab with biometrics or the device lock.';
  if (!hardware && !deviceCredential) {
    statusMessage = 'This device has no biometric hardware and no device PIN, pattern, or password.';
  } else if (hardware && !enrolled) {
    statusMessage = 'Biometric hardware is available, but no fingerprint or face is enrolled. Set one up in system settings, or use the device PIN.';
  } else if (!hardware && deviceCredential) {
    statusMessage = 'No biometric hardware. Hisaab can use the device PIN, pattern, or password.';
  }

  return { supported, hardware, enrolled, fingerprint, face, deviceCredential, statusMessage };
}

export async function authenticateDevice(options: {
  allowBiometric: boolean;
  allowDeviceCredential: boolean;
}): Promise<{ success: boolean; error?: string; canceled?: boolean }> {
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: 'Unlock Hisaab',
    cancelLabel: 'Cancel',
    fallbackLabel: 'Use device PIN',
    disableDeviceFallback: !options.allowDeviceCredential,
    biometricsSecurityLevel: options.allowBiometric ? 'weak' : undefined,
  });

  if (result.success) return { success: true };
  const canceled = result.error === 'user_cancel' || result.error === 'system_cancel' || result.error === 'app_cancel';
  return {
    success: false,
    canceled,
    error: canceled ? 'Authentication canceled.' : 'Authentication was not accepted. You can try again or sign in with your PIN.',
  };
}
