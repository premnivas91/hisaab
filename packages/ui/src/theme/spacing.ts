import { Platform } from 'react-native';
import { RadiusSystem, ShadowSystem, SpacingSystem } from './types';

/**
 * Hisaab Spacing Scale
 * Exact values specified in Phase 1: 4, 8, 12, 16, 20, 24, 32, 40.
 */
export const spacing: SpacingSystem = {
  4: 4,
  8: 8,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
  40: 40,

  // Phase 2 Spacing System
  extraSmall: 4,
  small: 8,
  medium: 12,
  large: 16,
  extraLarge: 20,
  xxl: 24,
  sectionSpacing: 32,

  // Named aliases
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  base: 16,
  lg: 20,
  xl: 24,
  xxxl: 40,
};

/**
 * Hisaab Border Radius System & Phase 2 Standard Shapes
 */
export const radius: RadiusSystem = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 9999,

  // Phase 2 Standard Shapes
  card: 16,
  button: 12,
  input: 12,
  dialog: 20,
  bottomSheet: 24,
  chip: 9999,
  badge: 9999,
};

/**
 * Cross-platform Shadow System
 */
export const createShadows = (isDark: boolean): ShadowSystem => {
  const shadowColor = isDark ? '#000000' : '#0F172A';

  return {
    none: {
      shadowColor: 'transparent',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
    sm: {
      shadowColor,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: isDark ? 0.35 : 0.05,
      shadowRadius: 2,
      elevation: 2,
    },
    md: {
      shadowColor,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0.45 : 0.08,
      shadowRadius: 6,
      elevation: 4,
    },
    lg: {
      shadowColor,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: isDark ? 0.55 : 0.12,
      shadowRadius: 16,
      elevation: 8,
    },
  };
};
