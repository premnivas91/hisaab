import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { AppLockPrefs, DEFAULT_LOCK_PREFS, lockScopeKey } from './appLockPolicy';

const PREFIX = 'hisaab_lock_prefs_';
const BIO_REFRESH_PREFIX = 'hisaab_bio_refresh_';

function prefsKey(userId: string, role: 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN') {
  return PREFIX + lockScopeKey(userId, role);
}

export function biometricRefreshKey(userId: string, role: 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN') {
  return BIO_REFRESH_PREFIX + lockScopeKey(userId, role);
}

export async function loadLockPrefs(
  userId: string,
  role: 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN',
): Promise<AppLockPrefs> {
  if (Platform.OS === 'web') return { ...DEFAULT_LOCK_PREFS, offerDismissed: true };
  try {
    const raw = await SecureStore.getItemAsync(prefsKey(userId, role));
    if (!raw) return { ...DEFAULT_LOCK_PREFS };
    const parsed = JSON.parse(raw) as Partial<AppLockPrefs>;
    return { ...DEFAULT_LOCK_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_LOCK_PREFS };
  }
}

export async function saveLockPrefs(
  userId: string,
  role: 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN',
  prefs: AppLockPrefs,
): Promise<void> {
  if (Platform.OS === 'web') return;
  await SecureStore.setItemAsync(prefsKey(userId, role), JSON.stringify(prefs));
}

export async function protectRefreshToken(
  userId: string,
  role: 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN',
  refreshToken: string,
): Promise<void> {
  await SecureStore.setItemAsync(biometricRefreshKey(userId, role), refreshToken, {
    requireAuthentication: true,
    authenticationPrompt: 'Confirm to protect your Hisaab session',
  });
}

export async function readProtectedRefreshToken(
  userId: string,
  role: 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN',
): Promise<string | null> {
  return SecureStore.getItemAsync(biometricRefreshKey(userId, role), {
    requireAuthentication: true,
    authenticationPrompt: 'Unlock Hisaab',
  });
}

export async function clearProtectedRefreshToken(
  userId: string,
  role: 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN',
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.deleteItemAsync(biometricRefreshKey(userId, role));
  } catch {
    // Already absent.
  }
}
