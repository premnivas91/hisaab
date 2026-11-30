import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { useResponsive } from '../../hooks/useResponsive';
import { useTheme } from '../../contexts/ThemeContext';

export interface ResponsiveContainerProps {
  children: React.ReactNode;
  maxWidth?: number | string;
  disablePadding?: boolean;
  style?: ViewStyle;
}

export const ResponsiveContainer: React.FC<ResponsiveContainerProps> = ({
  children,
  maxWidth,
  disablePadding = false,
  style,
}) => {
  const { contentMaxWidth, isMobile, isTablet } = useResponsive();
  const { spacing } = useTheme();

  const resolvedMaxWidth = maxWidth !== undefined ? maxWidth : contentMaxWidth;

  const horizontalPadding = disablePadding
    ? 0
    : isMobile
    ? spacing[16]
    : isTablet
    ? spacing[24]
    : spacing[32];

  return (
    <View style={styles.outerWrapper}>
      <View
        style={[
          styles.innerContainer,
          {
            maxWidth: resolvedMaxWidth,
            paddingHorizontal: horizontalPadding,
          },
          style,
        ]}
      >
        {children}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrapper: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  innerContainer: {
    width: '100%',
  },
});
