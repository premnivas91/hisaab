import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const LAST_ACTIVE_MODE_KEY = 'hisaab_last_active_mode';

export type AppActiveMode = 'CUSTOMER' | 'SHOP_OWNER';

class ModeStorage {
  private memMode: AppActiveMode | null = null;

  async getLastActiveMode(): Promise<AppActiveMode | null> {
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const stored = window.localStorage.getItem(LAST_ACTIVE_MODE_KEY);
          if (stored === 'CUSTOMER' || stored === 'SHOP_OWNER') {
            return stored;
          }
        }
      } catch {
        // Fallback to memory
      }
      return this.memMode;
    }

    try {
      const stored = await SecureStore.getItemAsync(LAST_ACTIVE_MODE_KEY);
      if (stored === 'CUSTOMER' || stored === 'SHOP_OWNER') {
        return stored;
      }
    } catch {
      // Ignore
    }
    return this.memMode;
  }

  async setLastActiveMode(mode: AppActiveMode): Promise<void> {
    this.memMode = mode;
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(LAST_ACTIVE_MODE_KEY, mode);
        }
      } catch {
        // Fallback to memory
      }
    } else {
      try {
        await SecureStore.setItemAsync(LAST_ACTIVE_MODE_KEY, mode);
      } catch {
        // Ignore
      }
    }
  }

  async clearLastActiveMode(): Promise<void> {
    this.memMode = null;
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(LAST_ACTIVE_MODE_KEY);
        }
      } catch {
        // Fallback to memory
      }
    } else {
      try {
        await SecureStore.deleteItemAsync(LAST_ACTIVE_MODE_KEY);
      } catch {
        // Ignore
      }
    }
  }
}

export const modeStorage = new ModeStorage();
