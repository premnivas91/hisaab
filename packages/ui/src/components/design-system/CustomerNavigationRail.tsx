import React, { useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { useLanguage } from '../../context/LanguageContext';
import { Icon, IconName } from '../primitives/Icon';
import { CustomerNavTab } from './CustomerBottomNavigation';

export interface CustomerNavigationRailProps {
  currentTab: CustomerNavTab;
  onTabChange: (tab: CustomerNavTab) => void;
  pendingCount?: number;
  isShopOwner?: boolean;
  onSwitchToShopMode?: () => void;
  style?: ViewStyle;
}

interface NavItemDef {
  key: CustomerNavTab;
  label: string;
  icon: IconName;
  badge?: number;
}

export const CustomerNavigationRail: React.FC<CustomerNavigationRailProps> = ({
  currentTab,
  onTabChange,
  pendingCount = 0,
  isShopOwner,
  onSwitchToShopMode,
  style,
}) => {
  const { colors, typography, radius, shadows, isDark } = useTheme();
  const { width } = useResponsive();
  const { t } = useLanguage();

  const [hoveredTab, setHoveredTab] = useState<string | null>(null);
  const [userCollapsed, setUserCollapsed] = useState<boolean | null>(null);
  const defaultExpanded = width >= 1200;
  const isExpanded = userCollapsed !== null ? !userCollapsed : defaultExpanded;

  const NAV_ITEMS: NavItemDef[] = [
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
        styles.railContainer,
        {
          width: isExpanded ? 240 : 76,
          backgroundColor: isDark ? colors.surface : colors.surfaceElevated,
          borderColor: colors.border,
          ...shadows.md,
        },
        style,
      ]}
    >
      {/* Brand Header */}
      <View style={[styles.headerContainer, { borderColor: colors.border }]}>
        <View style={styles.brandRow}>
          <View style={[styles.brandDot, { backgroundColor: colors.primary }]} />
          {isExpanded && (
            <View style={styles.brandTextGroup}>
              <Text style={[styles.brandTitle, { color: colors.primary }]}>Hisaab</Text>
              <Text style={[styles.brandSubtitle, { color: colors.textSecondary }]}>Customer Portal</Text>
            </View>
          )}
        </View>

        <TouchableOpacity
          style={[styles.collapseBtn, { backgroundColor: colors.surfaceHighlight }]}
          onPress={() => setUserCollapsed(!isExpanded)}
          accessibilityLabel={isExpanded ? 'Collapse navigation' : 'Expand navigation'}
        >
          <Icon
            name={isExpanded ? 'chevron-left' : 'chevron-right'}
            size={16}
            color={colors.textSecondary}
          />
        </TouchableOpacity>
      </View>

      {/* Navigation List */}
      <ScrollView
        style={styles.scrollList}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {NAV_ITEMS.map((item) => {
          const isSelected = currentTab === item.key;
          const isHovered = hoveredTab === item.key;

          let itemBg = 'transparent';
          if (isSelected) {
            itemBg = isDark ? colors.surfaceSecondary : colors.primaryLight;
          } else if (isHovered) {
            itemBg = colors.surfaceHighlight;
          }

          return (
            <TouchableOpacity
              key={item.key}
              style={[
                styles.navItem,
                {
                  backgroundColor: itemBg,
                  borderRadius: radius.md,
                  justifyContent: isExpanded ? 'flex-start' : 'center',
                },
              ]}
              onPress={() => onTabChange(item.key)}
              {...(Platform.OS === 'web'
                ? {
                    onMouseEnter: () => setHoveredTab(item.key),
                    onMouseLeave: () => setHoveredTab(null),
                  }
                : {}) as any}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={item.label}
              activeOpacity={0.7}
            >
              <View style={styles.iconContainer}>
                <Icon
                  name={item.icon}
                  size={20}
                  color={isSelected ? colors.primary : colors.textSecondary}
                />
                {item.badge !== undefined && (
                  <View style={[styles.badge, { backgroundColor: colors.danger }]}>
                    <Text style={styles.badgeText}>
                      {item.badge > 9 ? '9+' : item.badge}
                    </Text>
                  </View>
                )}
              </View>

              {isExpanded && (
                <Text
                  style={[
                    styles.navItemLabel,
                    {
                      color: isSelected ? colors.primary : colors.text,
                      fontWeight: isSelected ? '700' : '500',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Dual Mode Switch for Shop Owners */}
      {isShopOwner && onSwitchToShopMode && (
        <View style={{ padding: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
          <TouchableOpacity
            style={[
              styles.navItem,
              {
                backgroundColor: isDark ? colors.surfaceSecondary : colors.primaryLight,
                borderRadius: radius.md,
                justifyContent: isExpanded ? 'flex-start' : 'center',
                paddingHorizontal: isExpanded ? 14 : 10,
              },
            ]}
            onPress={onSwitchToShopMode}
            accessibilityRole="button"
            accessibilityLabel="Switch to Shop Management"
            activeOpacity={0.7}
          >
            <View style={styles.iconContainer}>
              <Icon name="store" size={18} color={colors.primary} />
            </View>
            {isExpanded && (
              <Text style={[styles.navItemLabel, { color: colors.primary, fontWeight: '700' }]}>
                Shop Management
              </Text>
            )}
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  railContainer: {
    height: '100%',
    borderRightWidth: 1,
    flexDirection: 'column',
    zIndex: 200,
  },
  headerContainer: {
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  brandTextGroup: {
    flexDirection: 'column',
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  brandSubtitle: {
    fontSize: 11,
    fontWeight: '500',
  },
  collapseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollList: {
    flex: 1,
  },
  scrollContent: {
    paddingVertical: 12,
    paddingHorizontal: 10,
    gap: 6,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  iconContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: 24,
    height: 24,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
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
  navItemLabel: {
    fontSize: 14,
  },
});
