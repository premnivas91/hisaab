import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'hisaab_access_token';
const REFRESH_TOKEN_KEY = 'hisaab_refresh_token';
const WEB_SESSION_KEY = 'hisaab_session_present';

/**
 * Platform-appropriate secure storage abstraction.
 * - Mobile (Android/iOS): Uses Hardware-backed KeyStore/Keychain via expo-secure-store.
 * - Web: Backend-issued HttpOnly cookies; localStorage holds only a non-secret session marker.
 */
class TokenStorage {
  private memAccessToken: string | null = null;
  private memRefreshToken: string | null = null;

  async getAccessToken(): Promise<string | null> {
    if (Platform.OS === 'web') {
      // Web requests authenticate with the backend's HttpOnly access cookie.
      return null;
    }
    return await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
  }

  async getRefreshToken(): Promise<string | null> {
    if (Platform.OS === 'web') {
      // Refresh credentials remain in the backend's HttpOnly cookie.
      return null;
    }
    return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  }

  async setTokens(accessToken: string, refreshToken: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          // The backend sets these JWTs as HttpOnly cookies. This marker contains no credential
          // and only tells startup whether it is worth restoring the cookie-backed session.
          window.localStorage.setItem(WEB_SESSION_KEY, '1');
          window.localStorage.removeItem(ACCESS_TOKEN_KEY);
          window.localStorage.removeItem(REFRESH_TOKEN_KEY);
        }
      } catch {
        // Cookie auth still works for this browser tab even when storage is unavailable.
      }
    } else {
      this.memAccessToken = accessToken;
      this.memRefreshToken = refreshToken;
      await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
    }
  }

  async clearTokens(): Promise<void> {
    this.memAccessToken = null;
    this.memRefreshToken = null;

    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(WEB_SESSION_KEY);
          window.localStorage.removeItem(ACCESS_TOKEN_KEY);
          window.localStorage.removeItem(REFRESH_TOKEN_KEY);
        }
      } catch {
        // Fallback to memory
      }
    } else {
      await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    }
  }

  async hasSession(): Promise<boolean> {
    if (Platform.OS === 'web') {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return false;
        if (window.localStorage.getItem(WEB_SESSION_KEY) === '1') return true;
        // Migrate older web builds that persisted bearer JWTs in localStorage. Their backend
        // HttpOnly cookies remain the actual credentials; remove the old copies immediately.
        const hadLegacySession = Boolean(
          window.localStorage.getItem(ACCESS_TOKEN_KEY) || window.localStorage.getItem(REFRESH_TOKEN_KEY),
        );
        if (hadLegacySession) {
          window.localStorage.removeItem(ACCESS_TOKEN_KEY);
          window.localStorage.removeItem(REFRESH_TOKEN_KEY);
          window.localStorage.setItem(WEB_SESSION_KEY, '1');
        }
        return hadLegacySession;
      } catch {
        return false;
      }
    }
    return Boolean(await this.getAccessToken() || await this.getRefreshToken());
  }
}

export const tokenStorage = new TokenStorage();
