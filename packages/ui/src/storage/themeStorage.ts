import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { ThemeMode } from '../theme/types';

const THEME_MODE_KEY = 'hisaab_theme_mode';

class ThemeStorage {
  private memThemeMode: ThemeMode = 'system';
  private isAvailable: boolean | null = null;

  /**
   * Safely checks whether SecureStore native module is available
   * without throwing unhandled native module exceptions.
   */
  private async checkAvailability(): Promise<boolean> {
    if (this.isAvailable !== null) return this.isAvailable;
    if (Platform.OS === 'web') {
      this.isAvailable = false;
      return false;
    }
    try {
      if (typeof SecureStore.isAvailableAsync === 'function') {
        this.isAvailable = await SecureStore.isAvailableAsync();
        return this.isAvailable;
      }
      this.isAvailable = true;
      return true;
    } catch {
      this.isAvailable = false;
      return false;
    }
  }

  async getThemeMode(): Promise<ThemeMode> {
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const stored = window.localStorage.getItem(THEME_MODE_KEY);
          if (stored === 'light' || stored === 'dark' || stored === 'system') {
            return stored;
          }
        }
      } catch {
        // Fallback to memory
      }
      return this.memThemeMode;
    }

    try {
      const available = await this.checkAvailability();
      if (!available) {
        return this.memThemeMode;
      }
      const stored = await SecureStore.getItemAsync(THEME_MODE_KEY);
      if (stored === 'light' || stored === 'dark' || stored === 'system') {
        this.memThemeMode = stored;
        return stored;
      }
      return 'system';
    } catch {
      return this.memThemeMode || 'system';
    }
  }

  async setThemeMode(mode: ThemeMode): Promise<void> {
    this.memThemeMode = mode;
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(THEME_MODE_KEY, mode);
        }
      } catch {
        // Fallback to memory
      }
    } else {
      try {
        const available = await this.checkAvailability();
        if (available) {
          await SecureStore.setItemAsync(THEME_MODE_KEY, mode);
        }
      } catch {
        // Fallback to memory
      }
    }
  }
}

export const themeStorage = new ThemeStorage();
