import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  ViewStyle,
  TextStyle,
  StyleProp,
  View,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from '../primitives/Icon';

export interface HisaabSecondaryButtonProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  iconPosition?: 'left' | 'right';
  fillMaxWidth?: boolean;
  variant?: 'outline' | 'subtle' | 'dangerSubtle' | 'successSubtle';
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  size?: 'sm' | 'md' | 'lg';
  accessibilityLabel?: string;
}

export const HisaabSecondaryButton: React.FC<HisaabSecondaryButtonProps> = ({
  title,
  onPress,
  disabled = false,
  loading = false,
  icon,
  iconPosition = 'left',
  fillMaxWidth = true,
  variant = 'outline',
  style,
  textStyle,
  size = 'md',
  accessibilityLabel,
}) => {
  const { colors, typography, radius, spacing, isDark } = useTheme();

  const height = size === 'sm' ? 38 : size === 'lg' ? 52 : 48;
  const paddingH = size === 'sm' ? spacing.small : spacing.large;
  const fontSize = size === 'sm' ? typography.bodySmall.fontSize : typography.label.fontSize;

  const bg =
    variant === 'subtle'
      ? colors.surfaceHighlight
      : variant === 'dangerSubtle'
      ? colors.dangerLight
      : variant === 'successSubtle'
      ? colors.successLight
      : isDark
      ? colors.surfaceSecondary
      : 'transparent';

  const textColor =
    variant === 'dangerSubtle'
      ? colors.danger
      : variant === 'successSubtle'
      ? colors.success
      : colors.text;

  const borderColor =
    variant === 'outline'
      ? colors.border
      : variant === 'dangerSubtle'
      ? colors.dangerLight
      : variant === 'successSubtle'
      ? colors.successLight
      : colors.border;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.button,
        {
          backgroundColor: bg,
          borderColor,
          borderWidth: 1,
          borderRadius: radius.button,
          height,
          paddingHorizontal: paddingH,
          width: fillMaxWidth ? '100%' : undefined,
        },
        (disabled || loading) && styles.disabled,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      activeOpacity={0.75}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="small" />
      ) : (
        <View style={styles.contentRow}>
          {icon && iconPosition === 'left' && (
            <Icon name={icon} size={size === 'sm' ? 14 : 16} color={textColor} style={styles.iconLeft} />
          )}
          <Text
            style={[
              styles.text,
              {
                fontSize,
                fontWeight: typography.label.fontWeight,
                color: textColor,
              },
              textStyle,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            {title}
          </Text>
          {icon && iconPosition === 'right' && (
            <Icon name={icon} size={size === 'sm' ? 14 : 16} color={textColor} style={styles.iconRight} />
          )}
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 64,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  iconLeft: {
    marginRight: 8,
  },
  iconRight: {
    marginLeft: 8,
  },
  disabled: {
    opacity: 0.5,
  },
});
