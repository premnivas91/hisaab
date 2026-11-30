import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from '../primitives/Icon';
import { HisaabPrimaryButton } from './HisaabPrimaryButton';

export interface HisaabEmptyStateProps {
  icon?: IconName;
  title: string;
  description: string;
  actionTitle?: string;
  onActionPress?: () => void;
  style?: ViewStyle;
}

export const HisaabEmptyState: React.FC<HisaabEmptyStateProps> = ({
  icon = 'info',
  title,
  description,
  actionTitle,
  onActionPress,
  style,
}) => {
  const { colors, typography, radius } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surfaceElevated,
          borderColor: colors.border,
          borderRadius: radius.card,
        },
        style,
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor: colors.surfaceHighlight,
            borderRadius: radius.full,
          },
        ]}
      >
        <Icon name={icon} size={30} color={colors.textSecondary} />
      </View>

      <Text
        style={[
          styles.title,
          {
            color: colors.text,
            fontSize: typography.cardHeading.fontSize,
          },
        ]}
      >
        {title}
      </Text>

      <Text
        style={[
          styles.description,
          {
            color: colors.textSecondary,
            fontSize: typography.bodySmall.fontSize,
          },
        ]}
      >
        {description}
      </Text>

      {actionTitle && onActionPress && (
        <View style={styles.actionBox}>
          <HisaabPrimaryButton
            title={actionTitle}
            onPress={onActionPress}
            size="sm"
            fillMaxWidth={false}
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    width: '100%',
  },
  iconCircle: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  description: {
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 320,
  },
  actionBox: {
    marginTop: 16,
  },
});
