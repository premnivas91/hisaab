import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from './Icon';

export interface InputProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  hint?: string;
  error?: string;
  prefix?: string;
  suffix?: string;
  leftIcon?: IconName;
  rightIcon?: IconName;
  onRightIconPress?: () => void;
  clearable?: boolean;
  required?: boolean;
  passwordToggle?: boolean;
  containerStyle?: ViewStyle;
  inputStyle?: TextStyle;
}

export const Input: React.FC<InputProps> = ({
  label,
  hint,
  error,
  prefix,
  suffix,
  leftIcon,
  rightIcon,
  onRightIconPress,
  clearable = false,
  required = false,
  passwordToggle = false,
  secureTextEntry,
  value,
  onChangeText,
  editable = true,
  placeholder,
  containerStyle,
  inputStyle,
  ...rest
}) => {
  const { colors, typography, radius, spacing } = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const [isSecure, setIsSecure] = useState(secureTextEntry ?? passwordToggle);

  const hasError = !!error;
  const showClear = clearable && !!value && editable;

  const borderColor = hasError
    ? colors.danger
    : isFocused
    ? colors.primary
    : colors.border;

  return (
    <View style={[styles.container, containerStyle]}>
      {label && (
        <View style={styles.labelRow}>
          <Text
            style={[
              styles.label,
              {
                fontSize: typography.supporting.fontSize,
                color: colors.text,
                fontWeight: '600',
                marginBottom: spacing[4],
              },
            ]}
          >
            {label}
            {required && <Text style={{ color: colors.danger }}> *</Text>}
          </Text>
        </View>
      )}

      <View
        style={[
          styles.inputWrapper,
          {
            backgroundColor: editable ? colors.surface : colors.disabled,
            borderColor,
            borderRadius: radius.md,
            paddingHorizontal: spacing[12],
          },
        ]}
      >
        {leftIcon && (
          <Icon
            name={leftIcon}
            size={18}
            color={isFocused ? colors.primary : colors.textSecondary}
            style={{ marginRight: spacing[8] }}
          />
        )}

        {prefix && (
          <Text
            style={[
              styles.prefixText,
              {
                fontSize: typography.body.fontSize,
                color: colors.textSecondary,
                marginRight: spacing[4],
                fontWeight: '600',
              },
            ]}
          >
            {prefix}
          </Text>
        )}

        <TextInput
          value={value}
          onChangeText={onChangeText}
          editable={editable}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          secureTextEntry={isSecure}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          accessibilityLabel={label || placeholder}
          accessibilityRole="none"
          style={[
            styles.textInput,
            {
              fontSize: typography.body.fontSize,
              color: colors.text,
              paddingVertical: spacing[12],
            },
            inputStyle,
          ]}
          {...rest}
        />

        {suffix && (
          <Text
            style={[
              styles.suffixText,
              {
                fontSize: typography.supporting.fontSize,
                color: colors.textSecondary,
                marginLeft: spacing[4],
              },
            ]}
          >
            {suffix}
          </Text>
        )}

        {showClear && (
          <TouchableOpacity
            onPress={() => onChangeText && onChangeText('')}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={{ padding: spacing[4] }}
            accessibilityLabel="Clear text"
          >
            <Icon name="close" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        )}

        {passwordToggle && (
          <TouchableOpacity
            onPress={() => setIsSecure(!isSecure)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={{ padding: spacing[4] }}
            accessibilityLabel={isSecure ? 'Show password' : 'Hide password'}
          >
            <Icon
              name={isSecure ? 'eye' : 'eye-off'}
              size={18}
              color={colors.textSecondary}
            />
          </TouchableOpacity>
        )}

        {rightIcon && !showClear && !passwordToggle && (
          <TouchableOpacity
            onPress={onRightIconPress}
            disabled={!onRightIconPress}
            style={{ padding: spacing[4] }}
          >
            <Icon name={rightIcon} size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      {error ? (
        <View style={styles.errorRow}>
          <Icon
            name="alert-circle"
            size={13}
            color={colors.danger}
            style={{ marginRight: 4, marginTop: 2 }}
          />
          <Text
            style={[
              styles.helperText,
              {
                fontSize: typography.caption.fontSize,
                color: colors.danger,
              },
            ]}
          >
            {error}
          </Text>
        </View>
      ) : hint ? (
        <Text
          style={[
            styles.helperText,
            {
              fontSize: typography.caption.fontSize,
              color: colors.textSecondary,
              marginTop: spacing[4],
            },
          ]}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
};

export interface FormGroupProps {
  children: React.ReactNode;
  style?: ViewStyle;
}

export const FormGroup: React.FC<FormGroupProps> = ({ children, style }) => {
  const { spacing } = useTheme();
  return <View style={[{ marginBottom: spacing[16] }, style]}>{children}</View>;
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: {
    letterSpacing: -0.1,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
  },
  textInput: {
    flex: 1,
    padding: 0,
  },
  prefixText: {},
  suffixText: {},
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  helperText: {
    letterSpacing: -0.1,
  },
});
