import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'hisaab_access_token';
const REFRESH_TOKEN_KEY = 'hisaab_refresh_token';

class TokenStorage {
  private memAccessToken: string | null = null;
  private memRefreshToken: string | null = null;

  async getAccessToken(): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage.getItem(ACCESS_TOKEN_KEY) || this.memAccessToken;
        }
      } catch {
        // Fallback
      }
      return this.memAccessToken;
    }
    return await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
  }

  async getRefreshToken(): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage.getItem(REFRESH_TOKEN_KEY) || this.memRefreshToken;
        }
      } catch {
        // Fallback
      }
      return this.memRefreshToken;
    }
    return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  }

  async setTokens(accessToken: string, refreshToken: string): Promise<void> {
    this.memAccessToken = accessToken;
    this.memRefreshToken = refreshToken;

    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
          window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
        }
      } catch {
        // Fallback
      }
    } else {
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
          window.localStorage.removeItem(ACCESS_TOKEN_KEY);
          window.localStorage.removeItem(REFRESH_TOKEN_KEY);
        }
      } catch {
        // Fallback
      }
    } else {
      await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    }
  }
}

export const tokenStorage = new TokenStorage();
