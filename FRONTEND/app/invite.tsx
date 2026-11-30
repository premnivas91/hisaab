import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { InvitationAcceptanceView } from '@hisaab/ui';

export default function InviteScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();

  return (
    <InvitationAcceptanceView
      initialToken={typeof params.token === 'string' ? params.token : ''}
      onAccepted={() => {
        router.replace('/');
      }}
      onCancel={() => {
        router.replace('/');
      }}
    />
  );
}
