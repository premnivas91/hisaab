import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { AppEntry, useAuth } from '@hisaab/ui';

export default function RetailerScreen() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const isShopOwner = user?.roles?.includes('SHOP_OWNER') || user?.accountType === 'SHOP_OWNER';

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Shop Owner Portal – Hisaab';
    }
  }, []);

  // Deep-link protection: pure customers are safely redirected to /customer
  useEffect(() => {
    if (!isLoading && user && !isShopOwner) {
      router.replace('/customer');
    }
  }, [user, isShopOwner, isLoading, router]);

  return <AppEntry initialMode="MERCHANT" />;
}
