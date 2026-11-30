import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { AppEntry } from '@hisaab/ui';

export default function CustomerScreen() {
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Customer Khata Portal – Hisaab';
    }
  }, []);

  return <AppEntry initialMode="CUSTOMER" />;
}
