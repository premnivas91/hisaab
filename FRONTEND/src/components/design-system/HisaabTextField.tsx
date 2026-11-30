import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from '../primitives/Icon';

export interface HisaabTextFieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  required?: boolean;
  prefix?: string;
  prefixIcon?: IconName;
  suffixIcon?: IconName;
  onSuffixPress?: () => void;
  error?: string | null;
  helperText?: string;
  fillMaxWidth?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
}

export const HisaabTextField: React.FC<HisaabTextFieldProps> = ({
  label,
  required = false,
  prefix,
  prefixIcon,
  suffixIcon,
  onSuffixPress,
  error,
  helperText,
  fillMaxWidth = true,
  containerStyle,
  value,
  onChangeText,
  placeholder,
  editable = true,
  ...restProps
}) => {
  const { colors, typography, radius, spacing } = useTheme();
  const [isFocused, setIsFocused] = useState(false);

  const hasValue = !!value && value.length > 0;
  const showClear = editable && hasValue && onChangeText;

  const borderColor = error
    ? colors.danger
    : isFocused
    ? colors.primary
    : colors.border;

  return (
    <View style={[styles.wrapper, fillMaxWidth && styles.fillMaxWidth, containerStyle]}>
      {label && (
        <View style={styles.labelRow}>
          <Text
            style={[
              styles.labelText,
              {
                color: colors.textSecondary,
                fontSize: typography.bodySmall.fontSize,
              },
            ]}
          >
            {label}
            {required && <Text style={{ color: colors.primary }}> *</Text>}
          </Text>
        </View>
      )}

      <View
        style={[
          styles.inputContainer,
          {
            backgroundColor: editable ? colors.surface : colors.disabled,
            borderColor,
            borderRadius: radius.input,
          },
        ]}
      >
        {prefixIcon && (
          <View style={styles.prefixIconBox}>
            <Icon name={prefixIcon} size={16} color={colors.textSecondary} />
          </View>
        )}

        {prefix && (
          <View style={[styles.prefixBox, { borderRightColor: colors.border }]}>
            <Text
              style={[
                styles.prefixText,
                {
                  color: colors.text,
                  fontSize: typography.bodyLarge.fontSize,
                },
              ]}
            >
              {prefix}
            </Text>
          </View>
        )}

        <TextInput
          style={[
            styles.textInput,
            {
              color: colors.text,
              fontSize: typography.bodyLarge.fontSize,
            },
          ]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          editable={editable}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          accessibilityLabel={label || placeholder}
          accessibilityHint={error || undefined}
          {...restProps}
        />

        {showClear && !suffixIcon && (
          <TouchableOpacity
            onPress={() => onChangeText('')}
            style={styles.clearBtn}
            accessibilityRole="button"
            accessibilityLabel="Clear text"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Icon name="close" size={14} color={colors.textSecondary} />
          </TouchableOpacity>
        )}

        {suffixIcon && (
          <TouchableOpacity
            onPress={onSuffixPress}
            disabled={!onSuffixPress}
            style={styles.suffixBtn}
            accessibilityRole={onSuffixPress ? 'button' : 'none'}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Icon name={suffixIcon} size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      {error ? (
        <View style={styles.feedbackRow}>
          <Icon name="alert" size={12} color={colors.danger} style={{ marginRight: 4 }} />
          <Text
            style={[
              styles.errorText,
              {
                color: colors.danger,
                fontSize: typography.caption.fontSize,
              },
            ]}
          >
            {error}
          </Text>
        </View>
      ) : helperText ? (
        <Text
          style={[
            styles.helperText,
            {
              color: colors.textSecondary,
              fontSize: typography.caption.fontSize,
            },
          ]}
        >
          {helperText}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 12,
  },
  fillMaxWidth: {
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  labelText: {
    fontWeight: '600',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    minHeight: 48,
    overflow: 'hidden',
  },
  prefixIconBox: {
    paddingLeft: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  prefixBox: {
    paddingHorizontal: 12,
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
  },
  prefixText: {
    fontWeight: '700',
  },
  textInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontWeight: '500',
  },
  clearBtn: {
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  suffixBtn: {
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  errorText: {
    fontWeight: '600',
  },
  helperText: {
    marginTop: 4,
  },
});
