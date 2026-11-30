import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  leftIcon?: IconName;
  rightIcon?: IconName;
  fullWidth?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

export const Button: React.FC<ButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  style,
  textStyle,
}) => {
  const { colors, typography, radius, spacing } = useTheme();

  // Size metrics
  const sizeStyles = {
    sm: {
      paddingVertical: spacing[8],
      paddingHorizontal: spacing[12],
      borderRadius: radius.sm,
      fontSize: 13,
      iconSize: 14,
    },
    md: {
      paddingVertical: spacing[12],
      paddingHorizontal: spacing[16],
      borderRadius: radius.md,
      fontSize: 15,
      iconSize: 18,
    },
    lg: {
      paddingVertical: spacing[16],
      paddingHorizontal: spacing[24],
      borderRadius: radius.lg,
      fontSize: 16,
      iconSize: 20,
    },
  }[size];

  // Variant styling
  const variantStyles = {
    primary: {
      backgroundColor: disabled ? colors.disabled : colors.primary,
      borderColor: 'transparent',
      textColor: disabled ? colors.disabledText : '#FFFFFF',
      iconColor: disabled ? colors.disabledText : '#FFFFFF',
    },
    secondary: {
      backgroundColor: disabled ? colors.disabled : colors.success,
      borderColor: 'transparent',
      textColor: disabled ? colors.disabledText : '#FFFFFF',
      iconColor: disabled ? colors.disabledText : '#FFFFFF',
    },
    outline: {
      backgroundColor: 'transparent',
      borderColor: disabled ? colors.disabled : colors.border,
      textColor: disabled ? colors.disabledText : colors.text,
      iconColor: disabled ? colors.disabledText : colors.text,
    },
    danger: {
      backgroundColor: disabled ? colors.disabled : colors.danger,
      borderColor: 'transparent',
      textColor: disabled ? colors.disabledText : '#FFFFFF',
      iconColor: disabled ? colors.disabledText : '#FFFFFF',
    },
    ghost: {
      backgroundColor: 'transparent',
      borderColor: 'transparent',
      textColor: disabled ? colors.disabledText : colors.primary,
      iconColor: disabled ? colors.disabledText : colors.primary,
    },
  }[variant];

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      style={[
        styles.base,
        {
          paddingVertical: sizeStyles.paddingVertical,
          paddingHorizontal: sizeStyles.paddingHorizontal,
          borderRadius: sizeStyles.borderRadius,
          backgroundColor: variantStyles.backgroundColor,
          borderColor: variantStyles.borderColor,
          borderWidth: variant === 'outline' ? 1.5 : 0,
          width: fullWidth ? '100%' : 'auto',
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={variantStyles.textColor} />
      ) : (
        <View style={styles.contentRow}>
          {leftIcon && (
            <Icon
              name={leftIcon}
              size={sizeStyles.iconSize}
              color={variantStyles.iconColor}
              style={{ marginRight: spacing[8] }}
            />
          )}
          <Text
            style={[
              styles.text,
              {
                fontSize: sizeStyles.fontSize,
                color: variantStyles.textColor,
                fontWeight: '600',
              },
              textStyle,
            ]}
          >
            {title}
          </Text>
          {rightIcon && (
            <Icon
              name={rightIcon}
              size={sizeStyles.iconSize}
              color={variantStyles.iconColor}
              style={{ marginLeft: spacing[8] }}
            />
          )}
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    textAlign: 'center',
  },
});
