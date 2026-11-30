import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon } from '../primitives/Icon';

export interface HisaabSectionHeaderProps {
  title: string;
  subtitle?: string;
  count?: number | string;
  actionLabel?: string;
  onActionPress?: () => void;
  rightElement?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export const HisaabSectionHeader: React.FC<HisaabSectionHeaderProps> = ({
  title,
  subtitle,
  count,
  actionLabel,
  onActionPress,
  rightElement,
  style,
}) => {
  const { colors, typography, radius } = useTheme();

  return (
    <View style={[styles.headerContainer, style]}>
      <View style={styles.contentRow}>
        {/* Title and Count Badge */}
        <View style={styles.titleGroup}>
          <Text
            style={[
              styles.titleText,
              {
                color: colors.text,
                fontSize: typography.sectionHeading.fontSize,
                fontWeight: typography.sectionHeading.fontWeight,
              },
            ]}
          >
            {title}
          </Text>

          {count !== undefined && (
            <View
              style={[
                styles.countBadge,
                {
                  backgroundColor: colors.surfaceHighlight,
                  borderColor: colors.border,
                  borderRadius: radius.full,
                },
              ]}
            >
              <Text
                style={[
                  styles.countText,
                  {
                    color: colors.textSecondary,
                    fontSize: 11,
                  },
                ]}
              >
                {count}
              </Text>
            </View>
          )}
        </View>

        {/* Action Button or custom right element */}
        {rightElement ? (
          rightElement
        ) : actionLabel && onActionPress ? (
          <TouchableOpacity
            onPress={onActionPress}
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text
              style={[
                styles.actionText,
                {
                  color: colors.primary,
                  fontSize: typography.caption.fontSize,
                },
              ]}
            >
              {actionLabel}
            </Text>
            <Icon name="chevron-right" size={12} color={colors.primary} style={{ marginLeft: 2 }} />
          </TouchableOpacity>
        ) : null}
      </View>

      {subtitle && (
        <Text
          style={[
            styles.subtitleText,
            {
              color: colors.textSecondary,
              fontSize: typography.caption.fontSize,
            },
          ]}
        >
          {subtitle}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  headerContainer: {
    width: '100%',
    marginBottom: 12,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    flex: 1,
    minWidth: 120,
  },
  titleText: {
    letterSpacing: -0.2,
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
  },
  countText: {
    fontWeight: '700',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionText: {
    fontWeight: '700',
  },
  subtitleText: {
    marginTop: 3,
    fontWeight: '500',
  },
});
