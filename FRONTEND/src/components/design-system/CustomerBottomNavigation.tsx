import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { useLanguage } from '../../contexts/LanguageContext';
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
  const bottomInset = Math.max(insets.bottom, 10);

  const unselectedIconColor = isDark ? colors.textSecondary : colors.textSecondary;

  const tabs: TabDef[] = [
    { key: 'HOME', label: 'Home', icon: 'home' },
    { key: 'SHOPS', label: 'My Shops', icon: 'store' },
    { key: 'PENDING', label: 'Pending', icon: 'wallet', badge: pendingCount > 0 ? pendingCount : undefined },
    { key: 'HISTORY', label: 'History', icon: 'receipt' },
    { key: 'PROFILE', label: 'Profile', icon: 'users' },
    { key: 'SETTINGS', label: 'Settings', icon: 'settings' },
  ];

  return (
    <View
      style={[
        styles.navContainer,
        {
          backgroundColor: isDark ? colors.surface : colors.surfaceElevated,
          borderColor: colors.border,
          borderRadius: radius.card,
          bottom: bottomInset,
          ...shadows.lg,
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
            <View style={styles.iconWrapper}>
              <Icon
                name={tab.icon}
                size={18}
                color={isSelected ? colors.primary : unselectedIconColor}
              />
              {tab.badge !== undefined && (
                <View style={[styles.badge, { backgroundColor: colors.danger }]}>
                  <Text style={styles.badgeText}>
                    {tab.badge > 9 ? '9+' : tab.badge}
                  </Text>
                </View>
              )}
            </View>
            <Text
              style={[
                styles.navLabel,
                {
                  color: isSelected ? colors.primary : colors.textSecondary,
                  fontSize: 10,
                  fontWeight: isSelected ? '700' : '500',
                },
              ]}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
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
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderWidth: 1,
    paddingHorizontal: 4,
    zIndex: 100,
  },
  navTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    paddingVertical: 4,
  },
  iconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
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
