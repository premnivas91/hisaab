import React from 'react';
import { StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from './Icon';

export type BadgeVariant = 'primary' | 'success' | 'danger' | 'warning' | 'neutral';
export type BadgeType = 'subtle' | 'solid';
export type BadgeSize = 'sm' | 'md';

export interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
  type?: BadgeType;
  size?: BadgeSize;
  icon?: IconName;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

export const Badge: React.FC<BadgeProps> = ({
  label,
  variant = 'neutral',
  type = 'subtle',
  size = 'md',
  icon,
  style,
  textStyle,
}) => {
  const { colors, radius, spacing } = useTheme();

  const colorMap = {
    primary: {
      solidBg: colors.primary,
      solidText: '#FFFFFF',
      subtleBg: colors.primaryLight,
      subtleText: colors.primary,
    },
    success: {
      solidBg: colors.success,
      solidText: '#FFFFFF',
      subtleBg: colors.successLight,
      subtleText: colors.success,
    },
    danger: {
      solidBg: colors.danger,
      solidText: '#FFFFFF',
      subtleBg: colors.dangerLight,
      subtleText: colors.danger,
    },
    warning: {
      solidBg: colors.warning,
      solidText: '#172033',
      subtleBg: colors.warningLight,
      subtleText: colors.warning,
    },
    neutral: {
      solidBg: colors.border,
      solidText: colors.text,
      subtleBg: colors.surfaceHighlight,
      subtleText: colors.textSecondary,
    },
  }[variant];

  const sizeMetrics = {
    sm: {
      paddingVertical: spacing[4] / 2,
      paddingHorizontal: spacing[8],
      fontSize: 11,
      iconSize: 11,
    },
    md: {
      paddingVertical: spacing[4],
      paddingHorizontal: spacing[12],
      fontSize: 12,
      iconSize: 13,
    },
  }[size];

  const isSolid = type === 'solid';
  const backgroundColor = isSolid ? colorMap.solidBg : colorMap.subtleBg;
  const textColor = isSolid ? colorMap.solidText : colorMap.subtleText;

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor,
          paddingVertical: sizeMetrics.paddingVertical,
          paddingHorizontal: sizeMetrics.paddingHorizontal,
          borderRadius: radius.full,
        },
        style,
      ]}
    >
      {icon && (
        <Icon
          name={icon}
          size={sizeMetrics.iconSize}
          color={textColor}
          style={{ marginRight: spacing[4] }}
        />
      )}
      <Text
        style={[
          styles.text,
          {
            fontSize: sizeMetrics.fontSize,
            color: textColor,
            fontWeight: '600',
          },
          textStyle,
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  text: {
    letterSpacing: 0.1,
  },
});
