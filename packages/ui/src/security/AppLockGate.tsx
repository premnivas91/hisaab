import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { tokenStorage } from '../storage/tokenStorage';
import { Icon } from '../components/primitives/Icon';
import { AppLockPrefs, shouldLockOnColdStart, shouldLockOnResume } from './appLockPolicy';
import { clearProtectedRefreshToken, loadLockPrefs, readProtectedRefreshToken, saveLockPrefs } from './appLockStorage';
import { authenticateDevice, getDeviceAuthCapability } from './deviceAuth';

type RoleScope = 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN';

export function AppLockGate({ role, children }: { role: RoleScope; children: React.ReactNode }) {
  const { user, logout, refreshProfile } = useAuth();
  const { colors, isDark } = useTheme();
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [offerOpen, setOfferOpen] = useState(false);
  const prefsRef = useRef<AppLockPrefs | null>(null);
  const backgroundedAt = useRef<number | null>(null);
  const unlocking = useRef(false);
  const userId = user?.id;

  const refreshPrefs = useCallback(async () => {
    if (!userId || Platform.OS === 'web') return null;
    const prefs = await loadLockPrefs(userId, role);
    prefsRef.current = prefs;
    return prefs;
  }, [userId, role]);

  const enableBiometric = useCallback(async (prefs: AppLockPrefs) => {
    if (!userId) return false;
    const refresh = await tokenStorage.getRefreshToken();
    if (!refresh) return false;
    try {
      const { protectRefreshToken } = await import('./appLockStorage');
      await protectRefreshToken(userId, role, refresh);
      const next = {
        ...prefs,
        biometricEnabled: true,
        autoLock: false,
        requireOnRestart: false,
        offerDismissed: true,
        userDisabledBiometric: false,
        sessionProtected: true,
      };
      await saveLockPrefs(userId, role, next);
      prefsRef.current = next;
      setOfferOpen(false);
      return true;
    } catch {
      const next = { ...prefs, offerDismissed: true };
      prefsRef.current = next;
      try {
        await saveLockPrefs(userId, role, next);
      } catch {
        // Preference key must stay valid; a failed write must not reopen the prompt forever.
      }
      setOfferOpen(false);
      return false;
    }
  }, [userId, role]);

  useEffect(() => {
    if (!userId || Platform.OS === 'web') return;
    let active = true;
    (async () => {
      const prefs = await refreshPrefs();
      if (!active || !prefs) return;
      if (shouldLockOnColdStart(prefs)) {
        const cap = await getDeviceAuthCapability();
        const biometricUsable = prefs.biometricEnabled && cap.enrolled;
        const deviceUsable = prefs.deviceCredentialEnabled && cap.deviceCredential;
        if (!biometricUsable && !deviceUsable) {
          const next = {
            ...prefs,
            biometricEnabled: false,
            deviceCredentialEnabled: false,
            autoLock: false,
            requireOnRestart: false,
            sessionProtected: false,
          };
          prefsRef.current = next;
          await saveLockPrefs(userId, role, next);
          return;
        }
        setLocked(true);
      } else if (!prefs.biometricEnabled && !prefs.userDisabledBiometric && !prefs.offerDismissed) {
        const cap = await getDeviceAuthCapability();
        if (!active) return;
        if (cap.hardware && cap.enrolled) {
          await enableBiometric(prefs);
        } else {
          const next = { ...prefs, offerDismissed: true };
          prefsRef.current = next;
          await saveLockPrefs(userId, role, next);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [userId, role, refreshPrefs, enableBiometric]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background' || next === 'inactive') {
        backgroundedAt.current = Date.now();
        return;
      }
      if (next !== 'active') return;
      const prefs = prefsRef.current;
      const started = backgroundedAt.current;
      backgroundedAt.current = null;
      if (prefs && shouldLockOnResume(prefs, started, Date.now())) setLocked(true);
    });
    return () => sub.remove();
  }, []);

  const releaseToPinLogin = async () => {
    setLocked(false);
    if (!userId) return;
    const prefs = prefsRef.current;
    if (prefs) {
      const next = {
        ...prefs,
        biometricEnabled: false,
        deviceCredentialEnabled: false,
        autoLock: false,
        requireOnRestart: false,
        sessionProtected: false,
      };
      prefsRef.current = next;
      try {
        await saveLockPrefs(userId, role, next);
      } catch {
        // Leaving the lock screen must not depend on a preference write.
      }
    }
    await clearProtectedRefreshToken(userId, role);
    await logout();
  };

  const unlock = async () => {
    if (!userId || unlocking.current) return;
    unlocking.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const prefs = prefsRef.current || (await refreshPrefs());
      if (!prefs) return;
      if (prefs.biometricEnabled) {
        try {
          const token = await readProtectedRefreshToken(userId, role);
          if (!token) {
            setMessage(null);
            await releaseToPinLogin();
            return;
          }
          await refreshProfile();
          const stillSignedIn = await tokenStorage.hasSession();
          if (!stillSignedIn) {
            setLocked(false);
            setMessage('This session expired. Sign in with your PIN.');
            return;
          }
          setLocked(false);
          return;
        } catch (err) {
          const text = err instanceof Error ? err.message : '';
          if (/cancel/i.test(text)) {
            setMessage('Authentication canceled. You can try again.');
            return;
          }
          const next = { ...prefs, biometricEnabled: false };
          prefsRef.current = next;
          await saveLockPrefs(userId, role, next);
          await clearProtectedRefreshToken(userId, role);
          setMessage('Biometrics changed on this device. Sign in with your PIN to turn biometric unlock back on.');
          await logout();
          return;
        }
      }
      const result = await authenticateDevice({
        allowBiometric: false,
        allowDeviceCredential: prefs.deviceCredentialEnabled,
      });
      if (result.success) setLocked(false);
      else setMessage(result.error || 'Try again.');
    } finally {
      unlocking.current = false;
      setBusy(false);
    }
  };

  const enableFromOffer = async () => {
    const prefs = (await refreshPrefs()) || prefsRef.current;
    if (!prefs) return;
    await enableBiometric(prefs);
  };

  const skipOffer = async () => {
    if (!userId) return;
    const prefs = prefsRef.current;
    if (prefs) {
      const next = { ...prefs, offerDismissed: true, userDisabledBiometric: true };
      prefsRef.current = next;
      try {
        await saveLockPrefs(userId, role, next);
      } catch {
        // Closing the prompt must not depend on a failed preference write.
      }
    }
    setOfferOpen(false);
  };

  return (
    <View style={{ flex: 1 }}>
      {locked ? null : children}
      <Modal visible={locked} animationType="fade" onRequestClose={() => undefined}>
        <View style={[styles.lock, { backgroundColor: colors.background }]}>
          <Icon name="shield" size={42} color={colors.primary} />
          <Text style={[styles.title, { color: colors.text }]}>Hisaab is locked</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            Confirm your fingerprint, face, or device PIN before balances and ledgers are shown.
          </Text>
          {message ? <Text style={[styles.body, { color: colors.danger }]}>{message}</Text> : null}
          <TouchableOpacity style={[styles.primary, { backgroundColor: colors.primary }]} onPress={unlock} disabled={busy}>
            <Text style={styles.primaryText}>{busy ? 'Waiting…' : 'Unlock'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={releaseToPinLogin}>
            <Text style={[styles.link, { color: colors.primary }]}>Use PIN login</Text>
          </TouchableOpacity>
        </View>
      </Modal>
      <Modal visible={offerOpen && !locked} transparent animationType="fade" onRequestClose={skipOffer}>
        <View style={styles.offerBackdrop}>
          <View style={[styles.offer, { backgroundColor: isDark ? colors.surface : '#FFFFFF' }]}>
            <Text style={[styles.title, { color: colors.text }]}>Enable biometric login?</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              Next time, unlock this account with fingerprint or face. Hisaab never stores your biometric data. You can skip and keep using your PIN.
            </Text>
            <TouchableOpacity style={[styles.primary, { backgroundColor: colors.primary }]} onPress={enableFromOffer}>
              <Text style={styles.primaryText}>Enable</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={skipOffer}>
              <Text style={[styles.link, { color: colors.textSecondary }]}>Not now</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  lock: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  title: { fontSize: 22, fontWeight: '700', marginTop: 16, textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 10 },
  primary: { marginTop: 22, borderRadius: 12, paddingHorizontal: 28, paddingVertical: 12 },
  primaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  link: { marginTop: 16, fontWeight: '600', fontSize: 15 },
  offerBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  offer: { borderRadius: 16, padding: 20 },
});
