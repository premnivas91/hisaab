export type LockTimeoutMs = 0 | 30000 | 60000 | 300000;

export interface AppLockPrefs {
  biometricEnabled: boolean;
  deviceCredentialEnabled: boolean;
  autoLock: boolean;
  timeoutMs: LockTimeoutMs;
  requireOnRestart: boolean;
  offerDismissed: boolean;
  /** User turned biometric unlock off. Do not turn it back on automatically. */
  userDisabledBiometric: boolean;
  /** True only after the refresh token was stored behind device authentication. */
  sessionProtected: boolean;
}

export const DEFAULT_LOCK_PREFS: AppLockPrefs = {
  biometricEnabled: false,
  deviceCredentialEnabled: false,
  autoLock: false,
  timeoutMs: 0,
  requireOnRestart: false,
  offerDismissed: false,
  userDisabledBiometric: false,
  sessionProtected: false,
};

export function lockScopeKey(userId: string, role: 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN'): string {
  return `${userId}_${role}`;
}

/** A stored preference is never treated as proof that the user authenticated. */
export function shouldLockOnResume(
  prefs: AppLockPrefs,
  backgroundedAt: number | null,
  now: number,
): boolean {
  if (!prefs.autoLock || !prefs.sessionProtected) return false;
  if (!prefs.biometricEnabled && !prefs.deviceCredentialEnabled) return false;
  if (backgroundedAt == null) return false;
  return now - backgroundedAt >= prefs.timeoutMs;
}

export function shouldLockOnColdStart(prefs: AppLockPrefs): boolean {
  if (!prefs.requireOnRestart || !prefs.sessionProtected) return false;
  return prefs.biometricEnabled || prefs.deviceCredentialEnabled;
}
