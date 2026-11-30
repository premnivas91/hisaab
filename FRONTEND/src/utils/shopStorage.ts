import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const SELECTED_SHOP_KEY = 'hisaab_selected_shop_id';

class ShopStorage {
  private memSelectedShopId: string | null = null;

  async getSelectedShopId(): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage.getItem(SELECTED_SHOP_KEY);
        }
      } catch {
        // Fallback to memory
      }
      return this.memSelectedShopId;
    }
    try {
      return await SecureStore.getItemAsync(SELECTED_SHOP_KEY);
    } catch {
      return null;
    }
  }

  async setSelectedShopId(shopId: string | null): Promise<void> {
    this.memSelectedShopId = shopId;
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          if (shopId) {
            window.localStorage.setItem(SELECTED_SHOP_KEY, shopId);
          } else {
            window.localStorage.removeItem(SELECTED_SHOP_KEY);
          }
        }
      } catch {
        // Fallback to memory
      }
    } else {
      try {
        if (shopId) {
          await SecureStore.setItemAsync(SELECTED_SHOP_KEY, shopId);
        } else {
          await SecureStore.deleteItemAsync(SELECTED_SHOP_KEY);
        }
      } catch {
        // Ignore
      }
    }
  }
}

export const shopStorage = new ShopStorage();
