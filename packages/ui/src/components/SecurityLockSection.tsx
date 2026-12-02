import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { tokenStorage } from '../storage/tokenStorage';
import { Icon } from './primitives/Icon';
import { AppLockPrefs, DEFAULT_LOCK_PREFS, LockTimeoutMs } from '../security/appLockPolicy';
import {
  clearProtectedRefreshToken,
  loadLockPrefs,
  protectRefreshToken,
  saveLockPrefs,
} from '../security/appLockStorage';
import { DeviceAuthCapability, authenticateDevice, getDeviceAuthCapability } from '../security/deviceAuth';

const TIMEOUTS: { label: string; value: LockTimeoutMs }[] = [
  { label: 'Immediately', value: 0 },
  { label: '30 seconds', value: 30000 },
  { label: '1 minute', value: 60000 },
  { label: '5 minutes', value: 300000 },
];

export function SecurityLockSection({
  role,
  onLogoutAll,
  logoutAllLoading,
}: {
  role: 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN';
  onLogoutAll?: () => void;
  logoutAllLoading?: boolean;
}) {
  const { user } = useAuth();
  const { colors, isDark } = useTheme();
  const [prefs, setPrefs] = useState<AppLockPrefs>(DEFAULT_LOCK_PREFS);
  const [cap, setCap] = useState<DeviceAuthCapability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    (async () => {
      const [nextPrefs, nextCap] = await Promise.all([
        loadLockPrefs(userId, role),
        getDeviceAuthCapability(),
      ]);
      if (!active) return;
      if (nextPrefs.biometricEnabled && !nextCap.enrolled) {
        nextPrefs.biometricEnabled = false;
        nextPrefs.autoLock = false;
        nextPrefs.requireOnRestart = false;
        nextPrefs.sessionProtected = false;
        await saveLockPrefs(userId, role, nextPrefs);
        await clearProtectedRefreshToken(userId, role);
      }
      setPrefs(nextPrefs);
      setCap(nextCap);
    })();
    return () => {
      active = false;
    };
  }, [userId, role]);

  const update = async (patch: Partial<AppLockPrefs>) => {
    if (!userId) return;
    setError(null);
    const next = {
      ...prefs,
      ...patch,
      offerDismissed: true,
      userDisabledBiometric: patch.biometricEnabled === false ? true : prefs.userDisabledBiometric,
    };
    if (patch.requireOnRestart === true) {
      const fresh = cap || (await getDeviceAuthCapability());
      const canBiometric = Boolean(fresh.hardware && fresh.enrolled);
      const canDevice = Boolean(fresh.deviceCredential);
      if (!canBiometric && !canDevice) {
        setError('Add a fingerprint, face, PIN, or pattern in system settings before turning on restart lock.');
        return;
      }
      const auth = await authenticateDevice({
        allowBiometric: canBiometric,
        allowDeviceCredential: canDevice,
      });
      if (!auth.success) {
        setError(auth.error || 'Confirm fingerprint, face, or device PIN to turn on restart lock.');
        return;
      }
      const refresh = await tokenStorage.getRefreshToken();
      if (!refresh) {
        setError('Sign in again before enabling app lock.');
        return;
      }
      try {
        await protectRefreshToken(userId, role, refresh);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not protect this session.');
        return;
      }
      next.biometricEnabled = canBiometric;
      next.deviceCredentialEnabled = canDevice;
      next.sessionProtected = true;
      next.requireOnRestart = true;
      next.userDisabledBiometric = !canBiometric;
    }
    if (patch.requireOnRestart === false) {
      next.requireOnRestart = false;
    }
    if (patch.biometricEnabled === true) {
      const refresh = await tokenStorage.getRefreshToken();
      if (!refresh) {
        setError('Sign in again before enabling biometric unlock.');
        return;
      }
      try {
        await protectRefreshToken(userId, role, refresh);
        next.sessionProtected = true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not protect this session.');
        return;
      }
    }
    if (patch.biometricEnabled === false) {
      next.sessionProtected = false;
      await clearProtectedRefreshToken(userId, role);
    }
    setPrefs(next);
    await saveLockPrefs(userId, role, next);
  };

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>App lock</Text>
        <Text style={{ color: colors.textSecondary }}>
          Fingerprint, face, and device-PIN lock are available in the Android and iOS app.
        </Text>
      </View>
    );
  }

  const showBiometric = Boolean(cap?.hardware);
  const showDevice = Boolean(cap?.deviceCredential);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.row}>
        <Icon name="shield" size={18} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text, marginLeft: 8 }]}>App lock</Text>
      </View>
      <Text style={[styles.sub, { color: colors.textSecondary }]}>{cap?.statusMessage || 'Checking this device…'}</Text>
      {!cap ? <ActivityIndicator color={colors.primary} /> : null}
      {error ? <Text style={{ color: colors.danger, marginTop: 8 }}>{error}</Text> : null}

      {showBiometric && (
        <Row
          icon="shield"
          label="Enable biometric login"
          detail={cap?.enrolled ? 'Fingerprint or face enrolled on this device.' : 'Enroll a fingerprint or face in system settings first.'}
          value={prefs.biometricEnabled}
          disabled={!cap?.enrolled}
          onChange={(v) => update({ biometricEnabled: v })}
          colors={colors}
        />
      )}
      {showDevice && (
        <Row
          icon="phone"
          label="Enable device credential login"
          detail="Use this device PIN, pattern, or password."
          value={prefs.deviceCredentialEnabled}
          onChange={(v) => update({ deviceCredentialEnabled: v })}
          colors={colors}
        />
      )}
      {(showBiometric || showDevice) && (
        <>
          <Row
            icon="shield"
            label="Automatic app lock"
            detail="Lock when you leave Hisaab."
            value={prefs.autoLock}
            onChange={(v) => update({ autoLock: v })}
            colors={colors}
          />
          <Text style={[styles.sub, { color: colors.text, marginTop: 12 }]}>Auto-lock timeout</Text>
          <View style={styles.chips}>
            {TIMEOUTS.map((item) => {
              const selected = prefs.timeoutMs === item.value;
              return (
                <TouchableOpacity
                  key={item.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => update({ timeoutMs: item.value })}
                  style={[
                    styles.chip,
                    selected
                      ? {
                          backgroundColor: colors.primary,
                          borderColor: colors.primary,
                          shadowColor: colors.primary,
                          shadowOpacity: 0.28,
                          shadowRadius: 6,
                          shadowOffset: { width: 0, height: 2 },
                          elevation: 3,
                        }
                      : {
                          backgroundColor: isDark ? colors.surfaceHighlight : '#F4F4F5',
                          borderColor: isDark ? colors.border : '#D4D4D8',
                        },
                  ]}
                >
                  <Text
                    style={{
                      color: selected ? '#FFFFFF' : colors.text,
                      fontWeight: '700',
                      textAlign: 'center',
                      fontSize: 13,
                      lineHeight: 18,
                    }}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Row
            icon="settings"
            label="Require authentication after app restart"
            detail="Confirm fingerprint, face, or device PIN, then ask again whenever Hisaab is opened."
            value={prefs.requireOnRestart}
            onChange={(v) => update({ requireOnRestart: v })}
            colors={colors}
          />
        </>
      )}
      {onLogoutAll ? (
        <TouchableOpacity onPress={onLogoutAll} disabled={logoutAllLoading} style={{ marginTop: 16 }}>
          <Text style={{ color: colors.danger, fontWeight: '700' }}>
            {logoutAllLoading ? 'Signing out…' : 'Logout all sessions'}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function Row({
  icon,
  label,
  detail,
  value,
  disabled,
  onChange,
  colors,
}: {
  icon?: 'shield' | 'settings' | 'phone';
  label: string;
  detail: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
  colors: { text: string; textSecondary: string; primary: string };
}) {
  return (
    <View style={styles.switchRow}>
      {icon ? <Icon name={icon} size={18} color={colors.primary} /> : null}
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{label}</Text>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>{detail}</Text>
      </View>
      <Switch value={value} disabled={disabled} onValueChange={onChange} trackColor={{ true: colors.primary }} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '700' },
  sub: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: {
    flexGrow: 1,
    flexBasis: '47%',
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
