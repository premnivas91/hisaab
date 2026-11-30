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

export interface HisaabPrimaryButtonProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  iconPosition?: 'left' | 'right';
  fillMaxWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  size?: 'sm' | 'md' | 'lg';
  accessibilityLabel?: string;
}

export const HisaabPrimaryButton: React.FC<HisaabPrimaryButtonProps> = ({
  title,
  onPress,
  disabled = false,
  loading = false,
  icon,
  iconPosition = 'left',
  fillMaxWidth = true,
  style,
  textStyle,
  size = 'md',
  accessibilityLabel,
}) => {
  const { colors, typography, radius, shadows, spacing } = useTheme();

  const height = size === 'sm' ? 38 : size === 'lg' ? 52 : 48;
  const paddingH = size === 'sm' ? spacing.small : spacing.large;
  const fontSize = size === 'sm' ? typography.bodySmall.fontSize : typography.label.fontSize;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.button,
        {
          backgroundColor: colors.primary,
          borderRadius: radius.button,
          height,
          paddingHorizontal: paddingH,
          width: fillMaxWidth ? '100%' : undefined,
          ...shadows.sm,
        },
        (disabled || loading) && styles.disabled,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      activeOpacity={0.8}
    >
      {loading ? (
        <ActivityIndicator color="#FFFFFF" size="small" />
      ) : (
        <View style={styles.contentRow}>
          {icon && iconPosition === 'left' && (
            <Icon name={icon} size={size === 'sm' ? 14 : 16} color="#FFFFFF" style={styles.iconLeft} />
          )}
          <Text
            style={[
              styles.text,
              {
                fontSize,
                fontWeight: typography.label.fontWeight,
                color: '#FFFFFF',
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
            <Icon name={icon} size={size === 'sm' ? 14 : 16} color="#FFFFFF" style={styles.iconRight} />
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
