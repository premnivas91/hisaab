import { useMemo } from 'react';
import { StyleSheet, ViewStyle, TextStyle, ImageStyle } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { Theme } from '../theme/types';

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

export function useThemeStyles<T extends NamedStyles<T>>(
  styleFactory: (theme: Theme) => T
): T {
  const { theme } = useTheme();
  return useMemo(() => StyleSheet.create(styleFactory(theme)), [theme, styleFactory]);
}
