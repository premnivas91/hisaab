import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { SupportedLanguageCode } from '../i18n/types';
import { DEFAULT_LANGUAGE_CODE, LANGUAGE_MAP } from '../i18n/languages';

const LANGUAGE_KEY = 'hisaab_selected_language';

class LanguageStorage {
  private memLanguage: SupportedLanguageCode = DEFAULT_LANGUAGE_CODE;

  async getLanguage(): Promise<SupportedLanguageCode> {
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const stored = window.localStorage.getItem(LANGUAGE_KEY) as SupportedLanguageCode | null;
          if (stored && LANGUAGE_MAP.has(stored)) {
            return stored;
          }
        }
      } catch {
        // Fallback to memory
      }
      return this.memLanguage;
    }

    try {
      const stored = (await SecureStore.getItemAsync(LANGUAGE_KEY)) as SupportedLanguageCode | null;
      if (stored && LANGUAGE_MAP.has(stored)) {
        return stored;
      }
      return DEFAULT_LANGUAGE_CODE;
    } catch {
      return DEFAULT_LANGUAGE_CODE;
    }
  }

  async setLanguage(code: SupportedLanguageCode): Promise<void> {
    if (!LANGUAGE_MAP.has(code)) return;
    this.memLanguage = code;

    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(LANGUAGE_KEY, code);
        }
      } catch {
        // Fallback to memory
      }
    } else {
      try {
        await SecureStore.setItemAsync(LANGUAGE_KEY, code);
      } catch {
        // Ignore secure storage failure
      }
    }
  }
}

export const languageStorage = new LanguageStorage();
