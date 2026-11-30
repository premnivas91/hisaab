import { useEffect, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets, EdgeInsets } from 'react-native-safe-area-context';
import {
  BREAKPOINTS,
  CONTENT_MAX_WIDTHS,
  DeviceType,
  WindowWidthSizeClass,
  getDeviceType,
  getWindowWidthSizeClass,
} from '../theme/breakpoints';

export interface ResponsiveInfo {
  width: number;
  height: number;
  deviceType: DeviceType;
  windowSizeClass: WindowWidthSizeClass;
  isCompact: boolean;
  isMedium: boolean;
  isExpanded: boolean;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isSmallMobile: boolean;
  isStandardMobile: boolean;
  isLargeMobile: boolean;
  isNarrowScreen: boolean;
  isLargeTablet: boolean;
  isLaptop: boolean;
  isMobileNav: boolean;
  isTabletNav: boolean;
  isDesktopNav: boolean;
  isWideDesktopNav: boolean;
  showSidebar: boolean;
  isLandscape: boolean;
  insets: EdgeInsets;
  contentMaxWidth: number | string;
}

const DEFAULT_INSETS: EdgeInsets = { top: 0, bottom: 0, left: 0, right: 0 };

export function useResponsive(): ResponsiveInfo {
  const windowDims = useWindowDimensions();
  const [hasMounted, setHasMounted] = useState(Platform.OS !== 'web');

  useEffect(() => {
    if (Platform.OS === 'web') {
      setHasMounted(true);
    }
  }, []);

  const width = hasMounted ? windowDims.width : 0;
  const height = hasMounted ? windowDims.height : 0;
  const deviceType = getDeviceType(width);
  const windowSizeClass = getWindowWidthSizeClass(width);

  let insets: EdgeInsets = DEFAULT_INSETS;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    insets = useSafeAreaInsets();
  } catch {
    insets = DEFAULT_INSETS;
  }

  const isCompact = windowSizeClass === 'compact';
  const isMedium = windowSizeClass === 'medium';
  const isExpanded = windowSizeClass === 'expanded';

  const isSmallMobile = width < 360;
  const isStandardMobile = width >= 360 && width < 393;
  const isLargeMobile = width >= 393 && width < 600;
  const isNarrowScreen = width < 360;
  const isMobile = width < 600;
  const isTablet = width >= 600 && width < 1200;
  const isLargeTablet = width >= 840 && width < 1200;
  const isDesktop = width >= 1200;
  const isLaptop = width >= 1200 && width < 1440;
  const isMobileNav = width < 768;
  const isTabletNav = width >= 768 && width < 1200;
  const isDesktopNav = width >= 1200 && width < 1440;
  const isWideDesktopNav = width >= 1440;
  const showSidebar = width >= 768;
  const isLandscape = width > height;

  let contentMaxWidth: number | string = CONTENT_MAX_WIDTHS.mobile;
  if (width >= 1440) {
    contentMaxWidth = CONTENT_MAX_WIDTHS.desktopWide;
  } else if (width >= 1200) {
    contentMaxWidth = CONTENT_MAX_WIDTHS.laptop;
  } else if (width >= 768) {
    contentMaxWidth = CONTENT_MAX_WIDTHS.largeTablet;
  } else if (isTablet) {
    contentMaxWidth = CONTENT_MAX_WIDTHS.tablet;
  }

  return {
    width,
    height,
    deviceType,
    windowSizeClass,
    isCompact,
    isMedium,
    isExpanded,
    isMobile,
    isTablet,
    isDesktop,
    isSmallMobile,
    isStandardMobile,
    isLargeMobile,
    isNarrowScreen,
    isLargeTablet,
    isLaptop,
    isMobileNav,
    isTabletNav,
    isDesktopNav,
    isWideDesktopNav,
    showSidebar,
    isLandscape,
    insets,
    contentMaxWidth,
  };
}
