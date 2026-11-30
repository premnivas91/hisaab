import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { AdminPlatformScreen } from '@hisaab/ui';

export default function AdminScreen() {
  const router = useRouter();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Super Admin Platform – Hisaab | Hitasoft';
    }
  }, []);

  return (
    <AdminPlatformScreen
      onNavigateHome={() => router.push('/')}
      onNavigateRetailer={() => router.push('/retailer')}
      onNavigateCustomer={() => router.push('/customer')}
    />
  );
}
