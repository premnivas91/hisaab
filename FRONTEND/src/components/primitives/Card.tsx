import React from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';

export type CardVariant = 'elevated' | 'outlined' | 'flat';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps {
  children: React.ReactNode;
  variant?: CardVariant;
  padding?: CardPadding;
  onPress?: () => void;
  style?: ViewStyle;
}

export const Card: React.FC<CardProps> = ({
  children,
  variant = 'elevated',
  padding = 'md',
  onPress,
  style,
}) => {
  const { colors, radius, spacing, shadows } = useTheme();

  const paddingValue = {
    none: 0,
    sm: spacing[8],
    md: spacing[16],
    lg: spacing[24],
  }[padding];

  const variantStyles = {
    elevated: {
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.border,
      borderWidth: 1,
      ...shadows.sm,
    },
    outlined: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1.5,
      ...shadows.none,
    },
    flat: {
      backgroundColor: colors.surfaceHighlight,
      borderColor: 'transparent',
      borderWidth: 0,
      ...shadows.none,
    },
  }[variant];

  const baseStyle: ViewStyle = {
    borderRadius: radius.lg,
    padding: paddingValue,
    ...variantStyles,
  };

  if (onPress) {
    return (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.8}
        style={[baseStyle, style]}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return <View style={[baseStyle, style]}>{children}</View>;
};
