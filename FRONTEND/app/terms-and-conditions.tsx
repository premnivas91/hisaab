import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { LegalPageView, LegalPageType } from '@hisaab/ui';

export default function TermsAndConditionsScreen() {
  const router = useRouter();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Terms & Conditions – Hisaab | Hitasoft';
    }
  }, []);

  const handleNavigateType = (type: LegalPageType) => {
    const routeMap: Record<LegalPageType, string> = {
      privacy: '/privacy-policy',
      terms: '/terms-and-conditions',
      deletion: '/account-deletion',
      help: '/help-support',
    };
    const target = routeMap[type];
    if (target) {
      router.push(target as any);
    }
  };

  return (
    <LegalPageView
      type="terms"
      onNavigateHome={() => router.push('/')}
      onNavigateType={handleNavigateType}
    />
  );
}
