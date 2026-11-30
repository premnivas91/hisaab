import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';

export interface DividerProps {
  orientation?: 'horizontal' | 'vertical';
  spacing?: number;
  label?: string;
  style?: ViewStyle;
}

export const Divider: React.FC<DividerProps> = ({
  orientation = 'horizontal',
  spacing: customSpacing,
  label,
  style,
}) => {
  const { colors, spacing, typography } = useTheme();
  const marginVal = customSpacing !== undefined ? customSpacing : spacing[16];

  if (orientation === 'vertical') {
    return (
      <View
        style={[
          styles.vertical,
          {
            backgroundColor: colors.divider,
            marginHorizontal: marginVal,
          },
          style,
        ]}
      />
    );
  }

  if (label) {
    return (
      <View style={[styles.labelWrapper, { marginVertical: marginVal }, style]}>
        <View style={[styles.line, { backgroundColor: colors.divider }]} />
        <Text
          style={[
            styles.label,
            {
              color: colors.textSecondary,
              fontSize: typography.caption.fontSize,
              marginHorizontal: spacing[8],
            },
          ]}
        >
          {label}
        </Text>
        <View style={[styles.line, { backgroundColor: colors.divider }]} />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.horizontal,
        {
          backgroundColor: colors.divider,
          marginVertical: marginVal,
        },
        style,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  horizontal: {
    height: 1,
    width: '100%',
  },
  vertical: {
    width: 1,
    height: '100%',
  },
  labelWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  line: {
    flex: 1,
    height: 1,
  },
  label: {
    fontWeight: '500',
    textTransform: 'uppercase',
  },
});
