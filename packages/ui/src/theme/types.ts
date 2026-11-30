import { TextStyle, ViewStyle } from 'react-native';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ColorPalette {
  // Brand Colors (Phase 1 Specifications)
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primaryPressed?: string;
  background: string;
  surface: string;
  surfaceSecondary: string;
  text: string;
  textSecondary: string;
  success: string;
  successLight: string;
  danger: string;
  dangerLight: string;
  warning: string;
  warningLight: string;
  border: string;

  // Additional Surface & Elevated Tokens
  surfaceElevated: string;
  surfaceHighlight: string;
  backdrop: string;
  divider: string;
  placeholder: string;
  disabled: string;
  disabledText: string;

  // Backward-Compatible Material/V1 Theme Keys
  primaryContainer: string;
  onPrimary: string;
  secondary: string;
  secondaryContainer: string;
  onSecondary: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerLowest: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  error: string;
}

export interface TypographyToken {
  fontSize: number;
  lineHeight: number;
  fontWeight: TextStyle['fontWeight'];
  letterSpacing?: number;
}

export interface TypographySystem {
  display: TypographyToken;
  pageTitle: TypographyToken;
  sectionTitle: TypographyToken;
  cardTitle: TypographyToken;
  body: TypographyToken;
  supporting: TypographyToken;
  caption: TypographyToken;

  // Phase 2 Centralized Typography System
  displayLarge: TypographyToken;
  screenHeading: TypographyToken;
  sectionHeading: TypographyToken;
  cardHeading: TypographyToken;
  bodyLarge: TypographyToken;
  bodyMedium: TypographyToken;
  bodySmall: TypographyToken;
  label: TypographyToken;
  currencyAmount: TypographyToken;

  // Backward-compatible V1 typography keys
  displayLg: TypographyToken;
  headlineLg: TypographyToken;
  headlineSm: TypographyToken;
  bodyLg: TypographyToken;
  bodyMd: TypographyToken;
  bodySm: TypographyToken;
  labelMd: TypographyToken;
}

export interface SpacingSystem {
  4: number;
  8: number;
  12: number;
  16: number;
  20: number;
  24: number;
  32: number;
  40: number;

  // Phase 2 Spacing System
  extraSmall: number;
  small: number;
  medium: number;
  large: number;
  extraLarge: number;
  xxl: number;
  sectionSpacing: number;

  // Named scale aliases
  xxs: number;
  xs: number;
  sm: number;
  md: number;
  base: number;
  lg: number;
  xl: number;
  xxxl: number;
}

export interface RadiusSystem {
  none: number;
  xs: number;
  sm: number;
  md: number;
  lg: number;
  xl: number;
  xxl: number;
  full: number;

  // Phase 2 Standard Shapes
  card: number;
  button: number;
  input: number;
  dialog: number;
  bottomSheet: number;
  chip: number;
  badge: number;
}

export interface ShadowToken {
  shadowColor: string;
  shadowOffset: { width: number; height: number };
  shadowOpacity: number;
  shadowRadius: number;
  elevation: number;
}

export interface ShadowSystem {
  none: ViewStyle;
  sm: ViewStyle;
  md: ViewStyle;
  lg: ViewStyle;
}

export interface Theme {
  mode: 'light' | 'dark';
  colors: ColorPalette;
  typography: TypographySystem;
  spacing: SpacingSystem;
  radius: RadiusSystem;
  shadows: ShadowSystem;
}
