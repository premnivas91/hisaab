import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
  Platform,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { AlertBanner } from './primitives/AlertBanner';
import { Icon } from './primitives/Icon';
import { KeyboardAwareModal } from './layout/KeyboardAwareModal';
import { changePin } from '../api/client';
import { safeCaughtMessage } from '../api/userFacingError';

export interface ChangePinModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function ChangePinModal({ visible, onClose, onSuccess }: ChangePinModalProps) {
  const { colors, radius, shadows } = useTheme();
  const { t } = useLanguage();

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const resetForm = () => {
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async () => {
    if (loading) return;
    setErrorMsg(null);

    if (!/^\d{6}$/.test(currentPin)) {
      setErrorMsg('Current PIN must be exactly six numeric digits.');
      return;
    }

    if (!/^\d{6}$/.test(newPin)) {
      setErrorMsg('New PIN must be exactly six numeric digits.');
      return;
    }

    if (currentPin === newPin) {
      setErrorMsg('New PIN must be different from your current PIN.');
      return;
    }

    if (newPin !== confirmPin) {
      setErrorMsg('New PIN and confirmation PIN do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await changePin(currentPin, newPin);
      if (res.success) {
        setSuccessMsg('Security PIN changed successfully!');
        setTimeout(() => {
          handleClose();
          onSuccess?.();
        }, 1500);
      } else {
        setErrorMsg(res.error?.message || 'Failed to update PIN. Please verify your current PIN.');
      }
    } catch (err: any) {
      setErrorMsg(safeCaughtMessage(err, 'Network error occurred. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const isFormValid =
    currentPin.length === 6 &&
    newPin.length === 6 &&
    confirmPin.length === 6 &&
    !loading;

  return (
    <KeyboardAwareModal
      visible={visible}
      onClose={handleClose}
      cardStyle={{ padding: 24, maxWidth: 440 }}
    >
      <View style={{ width: '100%' }}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.titleGroup}>
              <Text style={[styles.title, { color: colors.text }]}>{t('settings.change_pin') || 'Change Security PIN'}</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                {t('settings.change_pin_desc') || 'Update the 6-digit PIN used to protect your Hisaab store and ledger.'}
              </Text>
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
              <Text style={[styles.closeBtnText, { color: colors.textSecondary }]}>✕</Text>
            </TouchableOpacity>
          </View>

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

          {/* Current PIN */}
          <View style={styles.inputGroup}>
            <Text style={[styles.label, { color: colors.text }]}>{t('common.edit') ? `${t('common.edit')} PIN` : 'Current PIN'}</Text>
            <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
              <TextInput
                style={[styles.input, { color: colors.text }]}
                value={currentPin}
                onChangeText={(t) => setCurrentPin(t.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                placeholderTextColor={colors.placeholder || '#94A3B8'}
                keyboardType="numeric"
                secureTextEntry={!showCurrentPin}
                maxLength={6}
                editable={!loading}
              />
              <TouchableOpacity onPress={() => setShowCurrentPin(!showCurrentPin)} style={styles.eyeBtn}>
                <Icon name={showCurrentPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* New PIN */}
          <View style={styles.inputGroup}>
            <Text style={[styles.label, { color: colors.text }]}>{t('settings.change_pin') || 'New 6-Digit PIN'}</Text>
            <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
              <TextInput
                style={[styles.input, { color: colors.text }]}
                value={newPin}
                onChangeText={(t) => setNewPin(t.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                placeholderTextColor={colors.placeholder || '#94A3B8'}
                keyboardType="numeric"
                secureTextEntry={!showNewPin}
                maxLength={6}
                editable={!loading}
              />
              <TouchableOpacity onPress={() => setShowNewPin(!showNewPin)} style={styles.eyeBtn}>
                <Icon name={showNewPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Confirm New PIN */}
          <View style={styles.inputGroup}>
            <Text style={[styles.label, { color: colors.text }]}>{t('common.confirm') ? `${t('common.confirm')} PIN` : 'Confirm New PIN'}</Text>
            <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
              <TextInput
                style={[styles.input, { color: colors.text }]}
                value={confirmPin}
                onChangeText={(t) => setConfirmPin(t.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                placeholderTextColor={colors.placeholder || '#94A3B8'}
                keyboardType="numeric"
                secureTextEntry={!showConfirmPin}
                maxLength={6}
                editable={!loading}
              />
              <TouchableOpacity onPress={() => setShowConfirmPin(!showConfirmPin)} style={styles.eyeBtn}>
                <Icon name={showConfirmPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Actions */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={[styles.cancelBtn, { borderColor: colors.border }]}
              onPress={handleClose}
              disabled={loading}
            >
              <Text style={[styles.cancelBtnText, { color: colors.text }]}>{t('common.cancel')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.submitBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: isFormValid ? 1 : 0.6,
                },
              ]}
              onPress={handleSubmit}
              disabled={!isFormValid}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.submitBtnText}>{t('common.save_changes') || 'Update PIN'}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
    </KeyboardAwareModal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    padding: 24,
    borderWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  titleGroup: {
    flex: 1,
    marginRight: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  closeBtn: {
    padding: 4,
  },
  closeBtnText: {
    fontSize: 18,
    fontWeight: '700',
  },
  banner: {
    marginBottom: 14,
  },
  inputGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    height: 44,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 2,
  },
  eyeBtn: {
    padding: 8,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 12,
  },
  cancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  submitBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
