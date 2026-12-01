import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useAuth } from '../context/AuthContext';
import { AlertBanner } from './primitives/AlertBanner';
import { Icon } from './primitives/Icon';
import { KeyboardAwareScreen } from './layout/KeyboardAwareScreen';
import { migratePin } from '../api/client';
import { safeCaughtMessage } from '../api/userFacingError';

export interface PinMigrationViewProps {
  onComplete?: () => Promise<void> | void;
}

export function PinMigrationView({ onComplete }: PinMigrationViewProps) {
  const { user, refreshProfile, logout } = useAuth();
  const { colors, radius, shadows } = useTheme();
  const { insets, isMobile } = useResponsive();

  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleMigrate = async () => {
    if (loading) return;
    setErrorMsg(null);

    if (!/^\d{6}$/.test(pin)) {
      setErrorMsg('PIN must be exactly six numeric digits.');
      return;
    }

    if (pin !== confirmPin) {
      setErrorMsg('PIN and confirmation PIN do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await migratePin(pin, confirmPin);
      if (res.success) {
        setSuccessMsg('PIN set successfully! Loading your account...');
        if (onComplete) {
          await onComplete();
        } else {
          await refreshProfile();
        }
      } else {
        setErrorMsg(res.error?.message || 'Failed to enable PIN. Please try again.');
      }
    } catch (err: any) {
      setErrorMsg(safeCaughtMessage(err, 'Network error occurred. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const topInset = Math.max(insets.top, 16);
  const bottomInset = Math.max(insets.bottom, 16);

  return (
    <KeyboardAwareScreen
      style={[styles.screenContainer, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: topInset + (isMobile ? 16 : 40),
          paddingHorizontal: isMobile ? 16 : 24,
        },
      ]}
      centerContent={true}
      extraScrollHeight={isMobile ? 48 : 24}
      showsVerticalScrollIndicator={false}
    >
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.xl,
              ...shadows.md,
            },
          ]}
        >
          {/* Header Icon & Title */}
          <View style={styles.header}>
            <View style={[styles.iconCircle, { backgroundColor: colors.primary + '18' }]}>
              <Icon name="shield" size={32} color={colors.primary} />
            </View>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Set Up Your Hisaab PIN
            </Text>
            <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
              To protect your store and ledger data, configure a secure 6-digit PIN for future sign-ins.
            </Text>
          </View>

          {user?.mobile && (
            <View style={[styles.phoneBadge, { backgroundColor: colors.surfaceSecondary || '#F1F5F9' }]}>
              <Text style={[styles.phoneBadgeLabel, { color: colors.textSecondary }]}>
                Account Mobile: <Text style={{ fontWeight: '700', color: colors.text }}>{user.mobile}</Text>
              </Text>
            </View>
          )}

          {errorMsg && (
            <AlertBanner
              variant="error"
              message={errorMsg}
              onClose={() => setErrorMsg(null)}
              style={styles.banner}
            />
          )}

          {successMsg && (
            <AlertBanner
              variant="success"
              message={successMsg}
              style={styles.banner}
            />
          )}

          {/* New PIN Input */}
          <View style={styles.inputGroup}>
            <Text style={[styles.label, { color: colors.text }]}>New 6-Digit PIN</Text>
            <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
              <TextInput
                style={[styles.input, { color: colors.text }]}
                value={pin}
                onChangeText={(text) => {
                  setPin(text.replace(/\D/g, '').slice(0, 6));
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="••••••"
                placeholderTextColor={colors.placeholder || '#94A3B8'}
                keyboardType="numeric"
                secureTextEntry={!showPin}
                maxLength={6}
                editable={!loading}
              />
              <TouchableOpacity
                onPress={() => setShowPin(!showPin)}
                style={styles.eyeBtn}
                accessibilityLabel={showPin ? 'Hide PIN' : 'Show PIN'}
              >
                <Icon name={showPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Confirm PIN Input */}
          <View style={styles.inputGroup}>
            <Text style={[styles.label, { color: colors.text }]}>Confirm 6-Digit PIN</Text>
            <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
              <TextInput
                style={[styles.input, { color: colors.text }]}
                value={confirmPin}
                onChangeText={(text) => {
                  setConfirmPin(text.replace(/\D/g, '').slice(0, 6));
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="••••••"
                placeholderTextColor={colors.placeholder || '#94A3B8'}
                keyboardType="numeric"
                secureTextEntry={!showConfirmPin}
                maxLength={6}
                editable={!loading}
              />
              <TouchableOpacity
                onPress={() => setShowConfirmPin(!showConfirmPin)}
                style={styles.eyeBtn}
                accessibilityLabel={showConfirmPin ? 'Hide PIN' : 'Show PIN'}
              >
                <Icon name={showConfirmPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Submit Action Button */}
          <TouchableOpacity
            style={[
              styles.submitBtn,
              {
                backgroundColor: colors.primary,
                opacity: loading || pin.length !== 6 || confirmPin.length !== 6 ? 0.7 : 1,
              },
            ]}
            onPress={handleMigrate}
            disabled={loading || pin.length !== 6 || confirmPin.length !== 6}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.submitBtnText}>Enable PIN & Continue</Text>
            )}
          </TouchableOpacity>

          {/* Sign Out Link */}
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={logout}
            disabled={loading}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.textSecondary }]}>
              Sign out and return later
            </Text>
          </TouchableOpacity>
        </View>
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    padding: 24,
    borderWidth: 1,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  cardSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  phoneBadge: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 16,
  },
  phoneBadgeLabel: {
    fontSize: 13,
  },
  banner: {
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    height: 48,
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: 2,
  },
  eyeBtn: {
    padding: 8,
  },
  submitBtn: {
    height: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 12,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
  },
});
