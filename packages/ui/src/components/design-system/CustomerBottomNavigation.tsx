import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { useLanguage } from '../../context/LanguageContext';
import { Icon, IconName } from '../primitives/Icon';

export type CustomerNavTab = 'HOME' | 'SHOPS' | 'PENDING' | 'HISTORY' | 'PROFILE' | 'SETTINGS';

export interface CustomerBottomNavigationProps {
  currentTab: CustomerNavTab;
  onTabChange: (tab: CustomerNavTab) => void;
  pendingCount?: number;
  style?: ViewStyle;
}

interface TabDef {
  key: CustomerNavTab;
  label: string;
  icon: IconName;
  badge?: number;
}

export const CustomerBottomNavigation: React.FC<CustomerBottomNavigationProps> = ({
  currentTab,
  onTabChange,
  pendingCount = 0,
  style,
}) => {
  const { colors, typography, radius, shadows, isDark } = useTheme();
  const { insets } = useResponsive();
  const { t } = useLanguage();
  const bottomInset = Math.max(insets.bottom, 10);

  const unselectedIconColor = isDark ? colors.textSecondary : colors.textSecondary;

  const tabs: TabDef[] = [
    { key: 'HOME', label: t('nav.home') || 'Home', icon: 'home' },
    { key: 'SHOPS', label: t('nav.shops') || 'My Shops', icon: 'store' },
    { key: 'PENDING', label: t('nav.pending') || 'Pending', icon: 'wallet', badge: pendingCount > 0 ? pendingCount : undefined },
    { key: 'HISTORY', label: t('nav.history') || 'History', icon: 'receipt' },
    { key: 'PROFILE', label: t('nav.profile') || 'Profile', icon: 'users' },
    { key: 'SETTINGS', label: t('nav.settings') || 'Settings', icon: 'settings' },
  ];

  return (
    <View
      style={[
        styles.navContainer,
        {
          backgroundColor: isDark ? colors.surface : colors.surfaceElevated,
          borderColor: colors.border,
          borderRadius: 28,
          bottom: bottomInset,
          ...shadows.md,
        },
        style,
      ]}
    >
      {tabs.map((tab) => {
        const isSelected = currentTab === tab.key;
        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.navTab}
            onPress={() => onTabChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={`${tab.label} tab`}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.iconWrapper,
                isSelected && {
                  backgroundColor: isDark ? 'rgba(200, 16, 46, 0.16)' : '#FFF1F2',
                  borderRadius: 14,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  width: undefined,
                  height: undefined,
                  minWidth: 52,
                },
              ]}
            >
              <Icon
                name={tab.icon}
                size={18}
                color={isSelected ? colors.primary : unselectedIconColor}
              />
              <Text
                style={[
                  styles.navLabel,
                  {
                    color: isSelected ? colors.primary : colors.textSecondary,
                    fontSize: 10,
                    fontWeight: isSelected ? '800' : '600',
                    lineHeight: 12,
                    marginTop: 2,
                  },
                ]}
              >
                {tab.label}
              </Text>
              {tab.badge !== undefined && (
                <View style={[styles.badge, { backgroundColor: colors.danger }]}>
                  <Text style={styles.badgeText}>
                    {tab.badge > 9 ? '9+' : tab.badge}
                  </Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  navContainer: {
    position: 'absolute',
    left: 12,
    right: 12,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderWidth: 0,
    paddingHorizontal: 6,
    paddingVertical: 8,
    zIndex: 100,
  },
  navTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    paddingVertical: 4,
    minWidth: 0,
    paddingHorizontal: 1,
  },
  iconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: 38,
    height: 26,
    borderRadius: 13,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  navLabel: {
    marginTop: 2,
    textAlign: 'center',
  },
});
