import { Platform } from 'react-native';
import { TypographySystem } from './types';

export const FONT_STACK = Platform.select({
  ios: 'System',
  android: 'Roboto',
  web: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  default: 'System',
});

/**
 * Hisaab Mobile Typography Scale (Phase 1 Baseline)
 */
export const mobileTypography: TypographySystem = {
  display: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  pageTitle: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  sectionTitle: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
  },
  supporting: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
  },

  // Phase 2 Centralized Typography System (Mobile Scale)
  displayLarge: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  screenHeading: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  sectionHeading: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  cardHeading: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  bodyLarge: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
  },
  bodyMedium: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
  },
  bodySmall: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  currencyAmount: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: -0.5,
  },

  // Backward-compatible V1 theme mapping
  displayLg: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
  },
  headlineLg: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '600',
  },
  headlineSm: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '600',
  },
  bodyLg: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
  },
  bodyMd: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
  },
  bodySm: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  labelMd: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
};

/**
 * Hisaab Desktop Typography Scale (Scaled proportionally for larger viewports)
 */
export const desktopTypography: TypographySystem = {
  display: {
    fontSize: 36,
    lineHeight: 44,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  pageTitle: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  sectionTitle: {
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  cardTitle: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '600',
  },
  body: {
    fontSize: 15,
    lineHeight: 24,
    fontWeight: '400',
  },
  supporting: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
  },

  // Phase 2 Centralized Typography System (Desktop Scale)
  displayLarge: {
    fontSize: 36,
    lineHeight: 44,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  screenHeading: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  sectionHeading: {
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  cardHeading: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '600',
  },
  bodyLarge: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '400',
  },
  bodyMedium: {
    fontSize: 15,
    lineHeight: 24,
    fontWeight: '400',
  },
  bodySmall: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  currencyAmount: {
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '800',
    letterSpacing: -0.6,
  },

  // Backward-compatible V1 theme mapping
  displayLg: {
    fontSize: 36,
    lineHeight: 44,
    fontWeight: '700',
  },
  headlineLg: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '600',
  },
  headlineSm: {
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '600',
  },
  bodyLg: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '400',
  },
  bodyMd: {
    fontSize: 15,
    lineHeight: 24,
    fontWeight: '400',
  },
  bodySm: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  labelMd: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
};
