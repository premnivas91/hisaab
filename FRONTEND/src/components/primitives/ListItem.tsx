import React from 'react';
import {
  StyleSheet,
  Text,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Icon, IconName } from './Icon';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  leadingIcon?: IconName;
  leadingColor?: string;
  trailingText?: string;
  trailingSubtext?: string;
  trailingColor?: string;
  showChevron?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
  titleStyle?: TextStyle;
  subtitleStyle?: TextStyle;
}

export const ListItem: React.FC<ListItemProps> = ({
  title,
  subtitle,
  leadingIcon,
  leadingColor,
  trailingText,
  trailingSubtext,
  trailingColor,
  showChevron = true,
  onPress,
  style,
  titleStyle,
  subtitleStyle,
}) => {
  const { colors, typography, radius, spacing } = useTheme();

  const content = (
    <View
      style={[
        styles.row,
        {
          paddingVertical: spacing[12],
          paddingHorizontal: spacing[16],
          backgroundColor: colors.surface,
          borderRadius: radius.md,
          borderColor: colors.border,
          borderBottomWidth: StyleSheet.hairlineWidth,
        },
        style,
      ]}
    >
      {leadingIcon && (
        <View
          style={[
            styles.leadingContainer,
            {
              backgroundColor: leadingColor ? `${leadingColor}15` : colors.surfaceHighlight,
              borderRadius: radius.sm,
              marginRight: spacing[12],
            },
          ]}
        >
          <Icon
            name={leadingIcon}
            size={20}
            color={leadingColor || colors.primary}
          />
        </View>
      )}

      <View style={styles.centerContainer}>
        <Text
          style={[
            styles.title,
            {
              fontSize: typography.cardTitle.fontSize,
              fontWeight: '600',
              color: colors.text,
            },
            titleStyle,
          ]}
          numberOfLines={1}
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
                marginTop: 2,
              },
              subtitleStyle,
            ]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        )}
      </View>

      <View style={styles.trailingContainer}>
        {trailingText && (
          <Text
            style={[
              styles.trailingText,
              {
                fontSize: typography.body.fontSize,
                fontWeight: '600',
                color: trailingColor || colors.text,
              },
            ]}
          >
            {trailingText}
          </Text>
        )}
        {trailingSubtext && (
          <Text
            style={[
              styles.trailingSubtext,
              {
                fontSize: typography.caption.fontSize,
                color: colors.textSecondary,
                marginTop: 2,
              },
            ]}
          >
            {trailingSubtext}
          </Text>
        )}
        {showChevron && onPress && (
          <Icon
            name="chevron-right"
            size={18}
            color={colors.textSecondary}
            style={{ marginLeft: spacing[8] }}
          />
        )}
      </View>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
        {content}
      </TouchableOpacity>
    );
  }

  return content;
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  leadingContainer: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    letterSpacing: -0.1,
  },
  subtitle: {},
  trailingContainer: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  trailingText: {},
  trailingSubtext: {},
});
