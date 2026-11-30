import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { AppEntry } from '@hisaab/ui';

export default function CustomerScreen() {
  const router = useRouter();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Customer Khata Portal – Hisaab';
    }
  }, []);

  return <AppEntry initialMode="CUSTOMER" onNavigateHome={() => router.push('/')} />;
}
