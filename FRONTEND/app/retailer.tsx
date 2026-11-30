import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { AppEntry } from '@hisaab/ui';

export default function RetailerScreen() {
  const router = useRouter();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Shop Owner Portal – Hisaab';
    }
  }, []);

  return <AppEntry initialMode="MERCHANT" onNavigateHome={() => router.push('/')} />;
}
