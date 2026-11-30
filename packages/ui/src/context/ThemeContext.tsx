import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { Theme, ThemeMode, ColorPalette, TypographySystem, SpacingSystem, RadiusSystem, ShadowSystem } from '../theme/types';
import { lightPalette, darkPalette } from '../theme/colors';
import { mobileTypography, desktopTypography } from '../theme/typography';
import { spacing, radius, createShadows } from '../theme/spacing';
import { themeStorage } from '../storage/themeStorage';
import { useResponsive } from '../hooks/useResponsive';

interface ThemeContextValue {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  isDark: boolean;
  theme: Theme;
  colors: ColorPalette;
  typography: TypographySystem;
  spacing: SpacingSystem;
  radius: RadiusSystem;
  shadows: ShadowSystem;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  children: React.ReactNode;
  initialMode?: ThemeMode;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({ children, initialMode = 'system' }) => {
  const rawSystemColorScheme = useColorScheme();
  const [hasMounted, setHasMounted] = useState(Platform.OS !== 'web');
  useEffect(() => {
    if (Platform.OS === 'web') {
      setHasMounted(true);
    }
  }, []);
  const systemColorScheme = hasMounted ? rawSystemColorScheme : 'light';
  const { isDesktop } = useResponsive();
  const [themeMode, setThemeModeState] = useState<ThemeMode>(initialMode);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    themeStorage.getThemeMode()
      .then((saved) => {
        if (mounted && saved) {
          setThemeModeState(saved);
        }
      })
      .catch((err) => {
        console.warn('Failed to load theme preference:', err);
      })
      .finally(() => {
        if (mounted) {
          setIsLoaded(true);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const setThemeMode = (mode: ThemeMode) => {
    setThemeModeState(mode);
    themeStorage.setThemeMode(mode).catch((err) => {
      console.warn('Failed to persist theme preference:', err);
    });
  };

  const isDark = useMemo(() => {
    if (themeMode === 'dark') return true;
    if (themeMode === 'light') return false;
    return systemColorScheme === 'dark';
  }, [themeMode, systemColorScheme]);

  const toggleTheme = () => {
    setThemeMode(isDark ? 'light' : 'dark');
  };

  const theme: Theme = useMemo(() => {
    const colors = isDark ? darkPalette : lightPalette;
    const typography = isDesktop ? desktopTypography : mobileTypography;
    const shadows = createShadows(isDark);

    return {
      mode: isDark ? 'dark' : 'light',
      colors,
      typography,
      spacing,
      radius,
      shadows,
    };
  }, [isDark, isDesktop]);

  const value: ThemeContextValue = useMemo(
    () => ({
      themeMode,
      setThemeMode,
      toggleTheme,
      isDark,
      theme,
      colors: theme.colors,
      typography: theme.typography,
      spacing: theme.spacing,
      radius: theme.radius,
      shadows: theme.shadows,
    }),
    [themeMode, isDark, theme]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}

export function useThemeColors(): ColorPalette {
  return useTheme().colors;
}

export function useIsDark(): boolean {
  return useTheme().isDark;
}
