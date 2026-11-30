import { ColorPalette } from './types';

/**
 * Hisaab Centralized Brand Palette
 * Strictly adheres to Phase 1 Design System specifications.
 */
export const lightPalette: ColorPalette = {
  // Required Brand Colors
  primary: '#C8102E',
  primaryDark: '#A30B25',
  primaryLight: '#FFF0F2',
  primaryPressed: '#A30B25',
  background: '#F5F7FB',
  surface: '#FFFFFF',
  surfaceSecondary: '#F1F5F9',
  text: '#172033',
  textSecondary: '#718096',
  success: '#079669',
  successLight: '#E8F8F1',
  danger: '#DC3545',
  dangerLight: '#FFF0F1',
  warning: '#F4B740',
  warningLight: '#FEF9EE',
  border: '#E8ECF2',

  // Surface & Elevated Tokens
  surfaceElevated: '#FFFFFF',
  surfaceHighlight: '#F8FAFC',
  backdrop: 'rgba(23, 32, 51, 0.48)',
  divider: '#E8ECF2',
  placeholder: '#A0AEC0',
  disabled: '#EDF2F7',
  disabledText: '#A0AEC0',

  // Backward-Compatible V1 Theme Aliases
  primaryContainer: '#C8102E',
  onPrimary: '#FFFFFF',
  secondary: '#079669',
  secondaryContainer: '#E8F8F1',
  onSecondary: '#FFFFFF',
  surfaceContainer: '#F5F7FB',
  surfaceContainerHigh: '#E8ECF2',
  surfaceContainerLowest: '#FFFFFF',
  onSurface: '#172033',
  onSurfaceVariant: '#718096',
  outline: '#E8ECF2',
  outlineVariant: '#E2E8F0',
  error: '#DC3545',
};

export const darkPalette: ColorPalette = {
  // Official Hisaab Dark Mode Palette (Obsidian / Chrome Silver / Laser Crimson)
  primary: '#D41514', // Laser Crimson Red
  primaryDark: '#AC1010', // Laser Crimson Pressed
  primaryLight: '#260B0C', // Subtle Laser Crimson Surface
  primaryPressed: '#AC1010',
  background: '#080808', // Obsidian
  surface: '#141414', // Surface
  surfaceSecondary: '#1C1C1C', // Secondary Surface
  surfaceElevated: '#242424', // Elevated Surface
  surfaceHighlight: '#1C1C1C', // Secondary Surface
  text: '#CDCBCA', // Chrome Silver Primary Text
  textSecondary: '#969392', // Secondary Text
  disabledText: '#666666', // Disabled Text
  disabled: '#1C1C1C', // Disabled Surface
  border: '#303030', // Border
  divider: '#303030', // Divider
  placeholder: '#969392', // Placeholder Text
  backdrop: 'rgba(0, 0, 0, 0.85)',
  success: '#20B981', // Success Green
  successLight: '#0A261C', // Subtle Green Surface
  danger: '#D41514', // Error / Laser Crimson
  dangerLight: '#260B0C', // Subtle Laser Crimson Surface
  warning: '#F59E0B', // Gold / Warning
  warningLight: '#2D1F08', // Subtle Gold Surface

  // Backward-Compatible Material/V1 Theme Keys
  primaryContainer: '#260B0C',
  onPrimary: '#FFFFFF',
  secondary: '#20B981',
  secondaryContainer: '#0A261C',
  onSecondary: '#FFFFFF',
  surfaceContainer: '#141414',
  surfaceContainerHigh: '#242424',
  surfaceContainerLowest: '#080808',
  onSurface: '#CDCBCA',
  onSurfaceVariant: '#969392',
  outline: '#303030',
  outlineVariant: '#303030',
  error: '#D41514',
};
