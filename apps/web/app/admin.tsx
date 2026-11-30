import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { AdminPlatformScreen, useAuth } from '@hisaab/ui';

export default function AdminScreen() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const isAdmin = user?.roles?.includes('ADMIN') || false;

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Super Admin Platform – Hisaab | Hitasoft';
    }
  }, []);

  // Deep-link protection: non-admins are safely redirected to /
  useEffect(() => {
    if (!isLoading && user && !isAdmin) {
      router.replace('/');
    }
  }, [user, isAdmin, isLoading, router]);

  return (
    <AdminPlatformScreen
      onNavigateHome={() => router.push('/')}
      onNavigateRetailer={() => router.push('/retailer')}
      onNavigateCustomer={() => router.push('/customer')}
    />
  );
}
