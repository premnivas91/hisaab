import React, { useEffect, useState } from 'react';
import { View, Text, Switch, Platform } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { getBiometricAvailability } from '../services/biometricAuth';

export function BiometricSecurityToggle() {
  const { user, biometricEnabled, enableBiometricLogin, disableBiometricLogin } = useAuth();
  const [reason, setReason] = useState('');
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getBiometricAvailability().then((result) => {
      if (!active) return;
      setAvailable(result.available);
      setReason(result.reason);
    });
    return () => {
      active = false;
    };
  }, []);

  const onChange = async (next: boolean) => {
    if (!user || busy) return;
    setBusy(true);
    setMessage(null);
    const ok = next ? await enableBiometricLogin() : await disableBiometricLogin();
    if (!ok && next) {
      setMessage('Biometric unlock was not turned on. Confirm the device prompt, or keep using your PIN.');
    }
    setBusy(false);
  };

  return (
    <View style={{ marginTop: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={{ fontWeight: '700', fontSize: 15 }}>Biometric unlock</Text>
          <Text style={{ marginTop: 4, color: '#6B7280', fontSize: 13 }}>
            {Platform.OS === 'web'
              ? reason
              : 'After you sign in with your PIN, this phone can reopen the same session with fingerprint, face, or the device passcode.'}
          </Text>
        </View>
        <Switch
          value={biometricEnabled}
          onValueChange={onChange}
          disabled={!user || busy || !available}
        />
      </View>
      {!available && Platform.OS !== 'web' ? (
        <Text style={{ marginTop: 8, color: '#6B7280', fontSize: 13 }}>{reason}</Text>
      ) : null}
      {message ? <Text style={{ marginTop: 8, color: '#B91C1C', fontSize: 13 }}>{message}</Text> : null}
    </View>
  );
}
