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
    { key: 'HISTORY', label: t('nav.history') || 'History', icon: 'receipt' },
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
                  borderRadius: 16,
                },
              ]}
            >
              <Icon
                name={tab.icon}
                size={20}
                color={isSelected ? colors.primary : unselectedIconColor}
              />
              <Text
                style={[
                  styles.navLabel,
                  {
                    color: isSelected ? colors.primary : colors.textSecondary,
                    fontWeight: isSelected ? '800' : '600',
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
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-around',
    borderWidth: 0,
    paddingHorizontal: 4,
    paddingVertical: 6,
    zIndex: 100,
  },
  navTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    paddingHorizontal: 2,
  },
  iconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    minHeight: 58,
    paddingHorizontal: 2,
    paddingVertical: 6,
    borderRadius: 16,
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
    marginTop: 4,
    textAlign: 'center',
    fontSize: 10,
    lineHeight: 12,
    width: '100%',
  },
});
