export interface BreakpointValues {
  smallMobileMax: number;
  standardMobileMax: number;
  largeMobileMax: number;
  tabletMax: number;
  largeTabletMin: number;
  desktopMin: number;
  wideDesktopMin: number;
  mobileMax: number;
}

export const BREAKPOINTS: BreakpointValues = {
  smallMobileMax: 359,
  standardMobileMax: 392,
  largeMobileMax: 599,
  mobileMax: 767,
  tabletMax: 1199,
  largeTabletMin: 840,
  desktopMin: 1200,
  wideDesktopMin: 1440,
};

export const CONTENT_MAX_WIDTHS = {
  mobile: '100%',
  tablet: 760,
  largeTablet: 960,
  laptop: 1180,
  desktop: 1280,
  desktopWide: 1440,
  modal: 540,
  bottomSheet: 600,
} as const;

export type DeviceType = 'mobile' | 'tablet' | 'desktop';
export type WindowWidthSizeClass = 'compact' | 'medium' | 'expanded';

export function getDeviceType(windowWidth: number): DeviceType {
  if (windowWidth < 768) return 'mobile';
  if (windowWidth < BREAKPOINTS.desktopMin) return 'tablet';
  return 'desktop';
}

export function getWindowWidthSizeClass(windowWidth: number): WindowWidthSizeClass {
  if (windowWidth < 600) return 'compact';
  if (windowWidth < 840) return 'medium';
  return 'expanded';
}
