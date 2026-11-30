import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  ViewStyle,
  TextStyle,
  StyleProp,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from '../primitives/Icon';

export type StatusBadgeVariant = 'success' | 'danger' | 'warning' | 'neutral' | 'primary';
export type StatusBadgeType = 'subtle' | 'solid' | 'outline';

export interface HisaabStatusBadgeProps {
  label: string;
  variant?: StatusBadgeVariant;
  type?: StatusBadgeType;
  icon?: IconName;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

export const HisaabStatusBadge: React.FC<HisaabStatusBadgeProps> = ({
  label,
  variant = 'neutral',
  type = 'subtle',
  icon,
  size = 'md',
  style,
  textStyle,
}) => {
  const { colors, typography, radius } = useTheme();

  // Color Mapping
  let baseColor = colors.textSecondary;
  let lightColor = colors.surfaceHighlight;

  if (variant === 'success') {
    baseColor = colors.success;
    lightColor = colors.successLight;
  } else if (variant === 'danger') {
    baseColor = colors.danger;
    lightColor = colors.dangerLight;
  } else if (variant === 'warning') {
    baseColor = colors.warning;
    lightColor = colors.warningLight;
  } else if (variant === 'primary') {
    baseColor = colors.primary;
    lightColor = colors.primaryLight;
  }

  let bg = lightColor;
  let textCol = baseColor;
  let borderColor = 'transparent';

  if (type === 'solid') {
    bg = baseColor;
    textCol = '#FFFFFF';
  } else if (type === 'outline') {
    bg = 'transparent';
    textCol = baseColor;
    borderColor = baseColor;
  }

  const isSmall = size === 'sm';

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: bg,
          borderColor,
          borderWidth: type === 'outline' ? 1 : 0,
          borderRadius: radius.badge,
          paddingHorizontal: isSmall ? 6 : 8,
          paddingVertical: isSmall ? 2 : 4,
        },
        style,
      ]}
    >
      {icon && (
        <Icon
          name={icon}
          size={isSmall ? 10 : 12}
          color={textCol}
          style={{ marginRight: 4 }}
        />
      )}
      <Text
        style={[
          styles.text,
          {
            color: textCol,
            fontSize: isSmall ? 10 : typography.caption.fontSize,
          },
          textStyle,
        ]}
        numberOfLines={1}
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
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
