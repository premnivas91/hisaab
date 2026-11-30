import React from 'react';
import { StyleSheet, Text, TextStyle, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from './Icon';

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actionText?: string;
  actionIcon?: IconName;
  onActionPress?: () => void;
  style?: ViewStyle;
  titleStyle?: TextStyle;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  actionText,
  actionIcon,
  onActionPress,
  style,
  titleStyle,
}) => {
  const { colors, typography, spacing } = useTheme();

  return (
    <View style={[styles.container, { marginBottom: spacing[12] }, style]}>
      <View style={styles.textContainer}>
        <Text
          style={[
            styles.title,
            {
              fontSize: typography.sectionTitle.fontSize,
              lineHeight: typography.sectionTitle.lineHeight,
              fontWeight: typography.sectionTitle.fontWeight,
              color: colors.text,
            },
            titleStyle,
          ]}
        >
          {title}
        </Text>
        {subtitle && (
          <Text
            style={[
              styles.subtitle,
              {
                fontSize: typography.supporting.fontSize,
                color: colors.textSecondary,
                marginTop: spacing[4] / 2,
              },
            ]}
          >
            {subtitle}
          </Text>
        )}
      </View>

      {onActionPress && (actionText || actionIcon) && (
        <TouchableOpacity
          onPress={onActionPress}
          activeOpacity={0.7}
          style={styles.actionButton}
        >
          {actionText && (
            <Text
              style={[
                styles.actionText,
                {
                  fontSize: typography.supporting.fontSize,
                  color: colors.primary,
                  fontWeight: '600',
                  marginRight: actionIcon ? spacing[4] : 0,
                },
              ]}
            >
              {actionText}
            </Text>
          )}
          {actionIcon && (
            <Icon name={actionIcon} size={16} color={colors.primary} />
          )}
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  textContainer: {
    flex: 1,
  },
  title: {
    letterSpacing: -0.2,
  },
  subtitle: {
    letterSpacing: -0.1,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  actionText: {},
});
