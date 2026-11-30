import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'hisaab_access_token';
const REFRESH_TOKEN_KEY = 'hisaab_refresh_token';

/**
 * Platform-appropriate secure storage abstraction.
 * - Mobile (Android/iOS): Uses Hardware-backed KeyStore/Keychain via expo-secure-store.
 * - Web: In-memory session fallback with automatic cookie sync.
 */
class TokenStorage {
  private memAccessToken: string | null = null;
  private memRefreshToken: string | null = null;

  async getAccessToken(): Promise<string | null> {
    if (Platform.OS === 'web') {
      return this.memAccessToken;
    }
    return await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
  }

  async getRefreshToken(): Promise<string | null> {
    if (Platform.OS === 'web') {
      return this.memRefreshToken;
    }
    return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  }

  async setTokens(accessToken: string, refreshToken: string): Promise<void> {
    this.memAccessToken = accessToken;
    this.memRefreshToken = refreshToken;

    if (Platform.OS !== 'web') {
      await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
    }
  }

  async clearTokens(): Promise<void> {
    this.memAccessToken = null;
    this.memRefreshToken = null;

    if (Platform.OS !== 'web') {
      await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    }
  }
}

export const tokenStorage = new TokenStorage();
