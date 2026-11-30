import React from 'react';
import { StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from './Icon';

export type IconButtonVariant = 'ghost' | 'filled' | 'outline';
export type IconButtonSize = 'sm' | 'md' | 'lg';

export interface IconButtonProps {
  icon: IconName;
  onPress: () => void;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  color?: string;
  disabled?: boolean;
  shape?: 'circle' | 'square';
  accessibilityLabel?: string;
  style?: ViewStyle;
}

export const IconButton: React.FC<IconButtonProps> = ({
  icon,
  onPress,
  variant = 'ghost',
  size = 'md',
  color,
  disabled = false,
  shape = 'circle',
  accessibilityLabel,
  style,
}) => {
  const { colors, radius, spacing } = useTheme();

  const metrics = {
    sm: { dimension: 32, iconSize: 16, rad: radius.sm },
    md: { dimension: 40, iconSize: 20, rad: radius.md },
    lg: { dimension: 48, iconSize: 24, rad: radius.lg },
  }[size];

  const resolvedRadius = shape === 'circle' ? radius.full : metrics.rad;

  const variantStyles = {
    ghost: {
      backgroundColor: 'transparent',
      borderColor: 'transparent',
      borderWidth: 0,
      iconColor: color || colors.text,
    },
    filled: {
      backgroundColor: colors.surfaceHighlight,
      borderColor: 'transparent',
      borderWidth: 0,
      iconColor: color || colors.text,
    },
    outline: {
      backgroundColor: 'transparent',
      borderColor: colors.border,
      borderWidth: 1.5,
      iconColor: color || colors.text,
    },
  }[variant];

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.base,
        {
          width: metrics.dimension,
          height: metrics.dimension,
          borderRadius: resolvedRadius,
          backgroundColor: disabled ? colors.disabled : variantStyles.backgroundColor,
          borderColor: disabled ? colors.disabled : variantStyles.borderColor,
          borderWidth: variantStyles.borderWidth,
          opacity: disabled ? 0.6 : 1,
        },
        style,
      ]}
    >
      <Icon
        name={icon}
        size={metrics.iconSize}
        color={disabled ? colors.disabledText : variantStyles.iconColor}
      />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
