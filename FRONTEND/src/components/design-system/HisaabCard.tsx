import React from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';

export interface HisaabCardProps {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  fillMaxWidth?: boolean;
  padding?: number;
  variant?: 'elevated' | 'outlined' | 'highlight';
  accessibilityLabel?: string;
}

export const HisaabCard: React.FC<HisaabCardProps> = ({
  children,
  onPress,
  style,
  fillMaxWidth = true,
  padding,
  variant = 'elevated',
  accessibilityLabel,
}) => {
  const { colors, radius, shadows, spacing } = useTheme();

  const cardPadding = padding !== undefined ? padding : spacing.large;

  const bg =
    variant === 'highlight'
      ? colors.surfaceHighlight
      : colors.surfaceElevated;

  const cardStyle: ViewStyle = {
    backgroundColor: bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: cardPadding,
    width: fillMaxWidth ? '100%' : undefined,
    ...(variant === 'elevated' ? shadows.sm : {}),
  };

  if (onPress) {
    return (
      <TouchableOpacity
        onPress={onPress}
        style={[cardStyle, style]}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        activeOpacity={0.75}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return <View style={[cardStyle, style]}>{children}</View>;
};
