import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useAuth } from '../contexts/AuthContext';

export function BiometricUnlockView() {
  const { unlockWithBiometric, continueWithPin } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const unlock = async () => {
    setBusy(true);
    setError(null);
    const ok = await unlockWithBiometric();
    if (!ok) {
      setError('Unlock was cancelled or this session is no longer valid. Sign in with your PIN.');
    }
    setBusy(false);
  };

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Unlock Hisaab</Text>
      <Text style={styles.body}>
        Use the fingerprint, face, or device passcode already saved on this phone. Hisaab still checks your session with the server. Your PIN is not stored on the device.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TouchableOpacity style={styles.primary} onPress={unlock} disabled={busy}>
        {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Unlock</Text>}
      </TouchableOpacity>
      <TouchableOpacity style={styles.secondary} onPress={() => continueWithPin()} disabled={busy}>
        <Text style={styles.secondaryText}>Use PIN instead</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#FFFFFF' },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 12, color: '#111827' },
  body: { fontSize: 16, lineHeight: 24, color: '#4B5563', marginBottom: 20 },
  error: { color: '#B91C1C', marginBottom: 16 },
  primary: { backgroundColor: '#C8102E', borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  secondary: { marginTop: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: '#C8102E', fontWeight: '600', fontSize: 16 },
});
