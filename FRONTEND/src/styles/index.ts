import { lightPalette, darkPalette } from './colors';
import { mobileTypography, desktopTypography } from './typography';
import { spacing, radius, createShadows } from './spacing';
import { Theme } from './types';

export * from './types';
export * from './colors';
export * from './typography';
export * from './spacing';
export * from './breakpoints';

/**
 * Resolved Light Theme
 */
export const lightTheme: Theme = {
  mode: 'light',
  colors: lightPalette,
  typography: mobileTypography,
  spacing,
  radius,
  shadows: createShadows(false),
};

/**
 * Resolved Dark Theme
 */
export const darkTheme: Theme = {
  mode: 'dark',
  colors: darkPalette,
  typography: mobileTypography,
  spacing,
  radius,
  shadows: createShadows(true),
};

/**
 * Backward-compatible THEME object.
 * Preserves existing import signature `import { THEME } from '@hisaab/ui'`
 * while upgrading colors to the new brand palette.
 */
export const THEME = {
  colors: lightPalette,
  typography: mobileTypography,
  spacing: {
    xs: spacing[4],
    sm: spacing[8],
    md: spacing[16],
    lg: spacing[24],
    xl: spacing[32],
  },
  borderRadius: {
    sm: radius.sm,
    md: radius.md,
    lg: radius.lg,
    full: radius.full,
  },
  radius,
  shadows: createShadows(false),
} as const;
