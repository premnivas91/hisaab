import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';

export interface LoadingIndicatorProps {
  size?: 'small' | 'large' | 'sm' | 'md' | 'lg';
  message?: string;
  fullScreen?: boolean;
  overlay?: boolean;
  color?: string;
  style?: ViewStyle;
}

export const LoadingIndicator: React.FC<LoadingIndicatorProps> = ({
  size = 'md',
  message,
  fullScreen = false,
  overlay = false,
  color,
  style,
}) => {
  const { colors, typography, spacing } = useTheme();

  const indicatorColor = color || colors.primary;

  const indicatorSize =
    size === 'sm' || size === 'small'
      ? 'small'
      : size === 'lg'
      ? 'large'
      : 'large';

  const content = (
    <View style={[styles.innerContainer, style]}>
      <ActivityIndicator size={indicatorSize} color={indicatorColor} />
      {message && (
        <Text
          style={[
            styles.message,
            {
              fontSize: typography.body.fontSize,
              color: colors.textSecondary,
              marginTop: spacing[12],
            },
          ]}
        >
          {message}
        </Text>
      )}
    </View>
  );

  if (overlay) {
    return (
      <View
        style={[
          styles.overlayContainer,
          { backgroundColor: colors.backdrop },
        ]}
      >
        <View
          style={[
            styles.overlayCard,
            {
              backgroundColor: colors.surfaceElevated,
              borderRadius: 16,
              padding: spacing[24],
            },
          ]}
        >
          {content}
        </View>
      </View>
    );
  }

  if (fullScreen) {
    return (
      <View
        style={[
          styles.fullScreenContainer,
          { backgroundColor: colors.background },
        ]}
      >
        {content}
      </View>
    );
  }

  return content;
};

const styles = StyleSheet.create({
  innerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  message: {
    textAlign: 'center',
    fontWeight: '500',
  },
  fullScreenContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
  overlayCard: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 160,
  },
});
