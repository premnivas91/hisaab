import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ViewStyle,
  Image,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { Icon } from '../primitives/Icon';

export interface HisaabTopBarProps {
  title?: string;
  subtitle?: string;
  phone?: string;
  onLogout?: () => void;
  onBack?: () => void;
  rightAction?: React.ReactNode;
  style?: ViewStyle;
}

export const HisaabTopBar: React.FC<HisaabTopBarProps> = ({
  title = 'Hisaab',
  subtitle,
  phone,
  onLogout,
  onBack,
  rightAction,
  style,
}) => {
  const { colors, typography, radius, spacing, shadows } = useTheme();
  const { insets, isMobile } = useResponsive();

  // Normalize phone number to single prefix
  const formattedPhone = phone
    ? phone.startsWith('+91')
      ? phone
      : `+91${phone}`
    : null;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
          borderBottomWidth: StyleSheet.hairlineWidth,
          paddingHorizontal: isMobile ? spacing.large : spacing.xxl,
          paddingTop: Math.max(insets.top, spacing.small),
          paddingBottom: spacing.medium,
          ...shadows.sm,
        },
        style,
      ]}
    >
      <View style={styles.contentRow}>
        {/* Left: Back button or Brand logo with title */}
        <View style={styles.leftGroup}>
          {onBack && (
            <TouchableOpacity
              onPress={onBack}
              style={[
                styles.backBtn,
                {
                  backgroundColor: colors.surfaceHighlight,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Icon name="chevron-left" size={16} color={colors.text} />
            </TouchableOpacity>
          )}

          <View style={styles.titleCol}>
            <View style={styles.titleRow}>
              {!onBack && (
                <Image
                  source={require('../../../assets/hisaab-icon.jpg')}
                  style={styles.brandMark}
                  accessibilityLabel="Hisaab"
                />
              )}
              <Text
                style={[
                  styles.titleText,
                  {
                    color: colors.text,
                    fontSize: typography.screenHeading.fontSize,
                    lineHeight: typography.screenHeading.lineHeight,
                    fontWeight: typography.screenHeading.fontWeight,
                  },
                ]}
                numberOfLines={1}
              >
                {title}
              </Text>
            </View>

            {subtitle ? (
              <Text
                style={[
                  styles.subtitleText,
                  {
                    color: colors.textSecondary,
                    fontSize: typography.caption.fontSize,
                  },
                ]}
                numberOfLines={1}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Right: Phone indicator, custom actions, logout */}
        <View style={styles.rightGroup}>
          {rightAction}

          {formattedPhone && (
            <View
              style={[
                styles.phoneBadge,
                {
                  backgroundColor: colors.surfaceHighlight,
                  borderColor: colors.border,
                  borderRadius: radius.full,
                },
              ]}
            >
              <Icon name="phone" size={11} color={colors.textSecondary} style={{ marginRight: 4 }} />
              <Text
                style={[
                  styles.phoneText,
                  {
                    color: colors.text,
                    fontSize: typography.caption.fontSize,
                  },
                ]}
                numberOfLines={1}
              >
                {formattedPhone}
              </Text>
            </View>
          )}

          {onLogout && (
            <TouchableOpacity
              onPress={onLogout}
              style={[
                styles.logoutBtn,
                {
                  backgroundColor: colors.dangerLight,
                  borderColor: colors.border,
                  borderRadius: radius.button,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.logoutText,
                  {
                    color: colors.danger,
                    fontSize: typography.caption.fontSize,
                  },
                ]}
              >
                Logout
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 140,
    gap: 8,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandMark: {
    width: 22,
    height: 22,
    borderRadius: 6,
  },
  titleText: {
    letterSpacing: -0.3,
  },
  subtitleText: {
    marginTop: 1,
    fontWeight: '500',
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    flexShrink: 0,
  },
  phoneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
  },
  phoneText: {
    fontWeight: '600',
  },
  logoutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
  },
  logoutText: {
    fontWeight: '700',
  },
});
