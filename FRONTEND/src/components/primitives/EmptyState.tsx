import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Button } from './Button';
import { Icon, IconName } from './Icon';

export interface EmptyStateAction {
  label: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'outline';
}

export interface EmptyStateProps {
  icon?: IconName;
  title: string;
  description?: string;
  action?: EmptyStateAction;
  secondaryAction?: {
    label: string;
    onPress: () => void;
  };
  style?: ViewStyle;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = 'inbox',
  title,
  description,
  action,
  secondaryAction,
  style,
}) => {
  const { colors, typography, radius, spacing } = useTheme();

  return (
    <View style={[styles.container, { padding: spacing[32] }, style]}>
      {/* Icon Bubble */}
      <View
        style={[
          styles.iconBubble,
          {
            backgroundColor: colors.primaryLight,
            borderRadius: radius.full,
            marginBottom: spacing[16],
          },
        ]}
      >
        <Icon name={icon} size={32} color={colors.primary} />
      </View>

      {/* Title & Description */}
      <Text
        style={[
          styles.title,
          {
            fontSize: typography.sectionTitle.fontSize,
            lineHeight: typography.sectionTitle.lineHeight,
            color: colors.text,
            marginBottom: spacing[8],
          },
        ]}
      >
        {title}
      </Text>

      {description && (
        <Text
          style={[
            styles.description,
            {
              fontSize: typography.body.fontSize,
              lineHeight: typography.body.lineHeight,
              color: colors.textSecondary,
              marginBottom: spacing[20],
            },
          ]}
        >
          {description}
        </Text>
      )}

      {/* Action Buttons */}
      {action && (
        <Button
          title={action.label}
          onPress={action.onPress}
          variant={action.variant || 'primary'}
          leftIcon={action.icon}
          style={styles.primaryActionButton}
        />
      )}

      {secondaryAction && (
        <Button
          title={secondaryAction.label}
          onPress={secondaryAction.onPress}
          variant="ghost"
          style={{ marginTop: spacing[8] }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  iconBubble: {
    width: 68,
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontWeight: '700',
    textAlign: 'center',
  },
  description: {
    textAlign: 'center',
    maxWidth: 340,
  },
  primaryActionButton: {
    minWidth: 160,
  },
});
