import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import {
  applyIndianMobileEdit,
  indianMobileFeedback,
} from '../auth/indianMobile';
import { Icon } from './primitives/Icon';

interface IndianMobileFieldProps {
  label: string;
  value: string;
  onChangeValue: (nationalDigits: string) => void;
  countryCode: string;
  editable?: boolean;
  onFocus?: () => void;
  placeholder?: string;
}

/**
 * Shared authentication mobile input.
 * Stores only the national number. +91 is shown separately and is not part of the value.
 */
export function IndianMobileField({
  label,
  value,
  onChangeValue,
  countryCode,
  editable = true,
  onFocus,
  placeholder = '98765 43210',
}: IndianMobileFieldProps) {
  const { colors, isDark } = useTheme();
  const [interacted, setInteracted] = useState(false);
  const [rejectedExtra, setRejectedExtra] = useState(false);

  const feedback = indianMobileFeedback(value, { interacted, rejectedExtra });
  const errorColor = isDark ? '#FCA5A5' : '#DC2626';
  const validColor = isDark ? '#4ADE80' : '#15803D';
  const borderColor =
    feedback.tone === 'error' ? errorColor : feedback.tone === 'valid' ? validColor : colors.border;

  return (
    <View style={styles.inputGroup}>
      <Text style={[styles.inputLabel, { color: colors.text }]}>{label}</Text>
      <View style={[styles.phoneRow, { borderColor, backgroundColor: colors.background }]}>
        <View style={[styles.countryCodeBadge, { borderRightColor: colors.border }]}>
          <Text style={[styles.countryCodeText, { color: colors.text }]}>{countryCode}</Text>
        </View>
        <TextInput
          style={[styles.phoneInput, { color: colors.text }]}
          value={value}
          onChangeText={(raw) => {
            const next = applyIndianMobileEdit(raw);
            setRejectedExtra(next.rejectedExtra);
            onChangeValue(next.value);
          }}
          onBlur={() => setInteracted(true)}
          blurOnSubmit={false}
          onFocus={onFocus}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder || '#94A3B8'}
          keyboardType="phone-pad"
          inputMode="numeric"
          autoComplete="tel"
          textContentType="telephoneNumber"
          maxLength={16}
          editable={editable}
          accessibilityLabel={label}
        />
        {feedback.tone === 'valid' ? (
          <View style={styles.validMark} accessibilityLabel="Valid mobile number">
            <Icon name="check-circle" size={18} color={validColor} />
          </View>
        ) : null}
      </View>
      <View style={styles.hintSlot}>
        {feedback.tone === 'error' ? (
          <View style={styles.hintRow} accessibilityLiveRegion="polite">
            <Icon name="alert-circle" size={14} color={errorColor} />
            <Text style={[styles.hint, { color: errorColor }]}>{feedback.message}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  inputGroup: {
    marginBottom: 4,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  countryCodeBadge: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRightWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countryCodeText: {
    fontSize: 15,
    fontWeight: '700',
  },
  phoneInput: {
    flex: 1,
    height: 48,
    paddingHorizontal: 12,
    fontSize: 16,
    fontWeight: '500',
    ...(Platform.OS === 'web' ? { outlineWidth: 0 } : null),
  },
  validMark: {
    paddingRight: 12,
  },
  hintSlot: {
    minHeight: 22,
    marginTop: 4,
    marginBottom: 8,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  hint: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
});
