import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from './Icon';

export type AlertVariant = 'success' | 'error' | 'warning' | 'info';

export interface AlertBannerProps {
  variant?: AlertVariant;
  title?: string;
  message: string;
  onClose?: () => void;
  action?: {
    label: string;
    onPress: () => void;
  };
  style?: ViewStyle;
}

export const AlertBanner: React.FC<AlertBannerProps> = ({
  variant = 'info',
  title,
  message,
  onClose,
  action,
  style,
}) => {
  const { colors, typography, radius, spacing } = useTheme();

  const getVariantStyles = () => {
    switch (variant) {
      case 'success':
        return {
          bg: colors.successLight,
          border: colors.success,
          text: colors.text,
          iconColor: colors.success,
          icon: 'check-circle' as IconName,
        };
      case 'error':
        return {
          bg: colors.dangerLight,
          border: colors.danger,
          text: colors.text,
          iconColor: colors.danger,
          icon: 'alert-circle' as IconName,
        };
      case 'warning':
        return {
          bg: colors.warningLight,
          border: colors.warning,
          text: colors.text,
          iconColor: colors.warning,
          icon: 'alert' as IconName,
        };
      case 'info':
      default:
        return {
          bg: colors.primaryLight,
          border: colors.primary,
          text: colors.text,
          iconColor: colors.primary,
          icon: 'info' as IconName,
        };
    }
  };

  const v = getVariantStyles();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: v.bg,
          borderColor: v.border,
          borderRadius: radius.md,
          padding: spacing[12],
        },
        style,
      ]}
    >
      <View style={styles.contentRow}>
        <Icon
          name={v.icon}
          size={18}
          color={v.iconColor}
          style={{ marginTop: 2, marginRight: spacing[8] }}
        />
        <View style={styles.textContainer}>
          {title && (
            <Text
              style={[
                styles.title,
                {
                  fontSize: typography.body.fontSize,
                  color: v.text,
                  fontWeight: '600',
                  marginBottom: 2,
                },
              ]}
            >
              {title}
            </Text>
          )}
          <Text
            style={[
              styles.message,
              {
                fontSize: typography.supporting.fontSize,
                lineHeight: typography.supporting.lineHeight,
                color: colors.textSecondary,
              },
            ]}
          >
            {message}
          </Text>
          {action && (
            <TouchableOpacity
              onPress={action.onPress}
              style={{ marginTop: spacing[4], alignSelf: 'flex-start' }}
            >
              <Text
                style={{
                  fontSize: typography.supporting.fontSize,
                  fontWeight: '700',
                  color: v.iconColor,
                  textDecorationLine: 'underline',
                }}
              >
                {action.label}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        {onClose && (
          <TouchableOpacity
            onPress={onClose}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={{ padding: spacing[4], marginLeft: spacing[4] }}
            accessibilityLabel="Dismiss alert"
          >
            <Icon name="close" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderLeftWidth: 4,
    borderTopWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    marginVertical: 6,
    width: '100%',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  textContainer: {
    flex: 1,
  },
  title: {},
  message: {},
});
