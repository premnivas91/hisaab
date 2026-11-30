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
import { useTheme } from '../../contexts/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { useShop } from '../../contexts/ShopContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { Icon, IconName } from '../primitives/Icon';
import { BottomNavTab } from './HisaabBottomNavigation';

export interface HisaabNavigationRailProps {
  currentTab: BottomNavTab;
  onTabChange: (tab: BottomNavTab) => void;
  onAddTransaction: () => void;
  onSwitchToCustomerMode?: () => void;
  style?: ViewStyle;
}

interface NavItemDef {
  key: BottomNavTab;
  labelKey: string;
  defaultLabel: string;
  icon: IconName;
}

const NAV_ITEMS: NavItemDef[] = [
  { key: 'HOME', labelKey: 'nav.home', defaultLabel: 'Home', icon: 'home' },
  { key: 'CUSTOMERS', labelKey: 'nav.customers', defaultLabel: 'Customers', icon: 'users' },
  { key: 'TRANSACTIONS', labelKey: 'nav.ledger', defaultLabel: 'Ledger', icon: 'receipt' },
  { key: 'MORE', labelKey: 'nav.more', defaultLabel: 'Settings', icon: 'settings' },
];

export const HisaabNavigationRail: React.FC<HisaabNavigationRailProps> = ({
  currentTab,
  onTabChange,
  onAddTransaction,
  onSwitchToCustomerMode,
  style,
}) => {
  const { colors, typography, radius, shadows, isDark } = useTheme();
  const { width, insets } = useResponsive();
  const { selectedShop } = useShop();
  const { t } = useLanguage();

  // Hover state tracking for Web browser environments
  const [hoveredTab, setHoveredTab] = useState<string | null>(null);
  const [addBtnHovered, setAddBtnHovered] = useState(false);
  const [toggleHovered, setToggleHovered] = useState(false);

  // Manual user collapse/expand state
  // Default: expanded on laptop/desktop (>=1200px), compact on tablet (768px-1199px)
  const [userCollapsed, setUserCollapsed] = useState<boolean | null>(null);
  const defaultExpanded = width >= 1200;
  const isExpanded = userCollapsed !== null ? !userCollapsed : defaultExpanded;

  // Adaptive Sidebar Width:
  // - Large desktop (>= 1440px): 260px (or 80px when collapsed)
  // - Standard laptop (1200px – 1439px): 240px (or 80px when collapsed)
  // - Tablet (768px – 1199px): 80px (or 240px when expanded)
  const railWidth = isExpanded ? (width >= 1440 ? 260 : 240) : 80;

  const unselectedColor = isDark ? '#969392' : '#555555';
  const brandCrimson = '#AA001A';

  const webPointerStyle = Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {};

  return (
    <View
      style={[
        styles.sidebarWrapper,
        {
          width: railWidth,
          backgroundColor: isDark ? '#141414' : colors.surfaceElevated,
          borderRightColor: colors.border,
          borderRightWidth: 1,
          paddingTop: Math.max(insets.top, 14),
          paddingBottom: Math.max(insets.bottom, 12),
        },
        Platform.OS === 'web' && ({
          position: 'sticky',
          top: 0,
          left: 0,
          height: '100vh',
          maxHeight: '100vh',
          zIndex: 100,
        } as any),
        style,
      ]}
    >
      {/* 1. BRAND & LOGO SECTION */}
      <View
        style={[
          styles.brandHeader,
          {
            paddingHorizontal: isExpanded ? 16 : 8,
            justifyContent: isExpanded ? 'flex-start' : 'center',
          },
        ]}
      >
        <View
          style={[
            styles.brandEmblem,
            {
              backgroundColor: brandCrimson,
              borderRadius: radius.md,
            },
          ]}
        >
          <Text style={styles.brandEmblemText}>₹</Text>
        </View>

        {isExpanded && (
          <View style={styles.brandInfo}>
            <Text
              style={[
                styles.brandTitle,
                {
                  color: isDark ? '#CDCBCA' : colors.text,
                },
              ]}
              numberOfLines={1}
            >
              Hisaab
            </Text>
            <Text
              style={[
                styles.brandSubtitle,
                {
                  color: colors.textSecondary,
                },
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {selectedShop?.name || 'Financial Ledger'}
            </Text>
          </View>
        )}
      </View>

      {/* 2. PRIMARY "ADD ENTRY" ACTION BUTTON */}
      <View
        style={[
          styles.actionButtonContainer,
          {
            paddingHorizontal: isExpanded ? 14 : 10,
          },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.actionButton,
            {
              backgroundColor: addBtnHovered ? '#8E0015' : brandCrimson,
              borderRadius: isExpanded ? radius.md : radius.full,
              width: isExpanded ? '100%' : 46,
              height: 46,
              justifyContent: 'center',
              alignItems: 'center',
              ...shadows.sm,
            },
            webPointerStyle,
          ]}
          onPress={onAddTransaction}
          accessibilityRole="button"
          accessibilityLabel="Add credit or payment entry"
          activeOpacity={0.85}
          // @ts-ignore - Web DOM event
          onMouseEnter={() => setAddBtnHovered(true)}
          // @ts-ignore - Web DOM event
          onMouseLeave={() => setAddBtnHovered(false)}
          // @ts-ignore - Web Tooltip
          title="Add Entry (+)"
        >
          <Icon name="plus" size={18} color="#FFFFFF" style={isExpanded ? { marginRight: 8 } : undefined} />
          {isExpanded && (
            <Text style={[styles.actionButtonText, { fontSize: typography.label.fontSize }]}>
              {t('nav.add_entry')}
            </Text>
          )}
        </TouchableOpacity>
      </View>

      {/* 3. SCROLLABLE NAVIGATION ITEMS */}
      <ScrollView
        style={styles.menuScrollView}
        contentContainerStyle={styles.menuScrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.menuList}>
          {NAV_ITEMS.map((item) => {
            const isActive = currentTab === item.key;
            const isHovered = hoveredTab === item.key;
            const itemLabel = t(item.labelKey) || item.defaultLabel;

            return (
              <TouchableOpacity
                key={item.key}
                style={[
                  styles.navItem,
                  {
                    height: 46,
                    borderRadius: radius.md,
                    paddingHorizontal: isExpanded ? 14 : 0,
                    justifyContent: isExpanded ? 'flex-start' : 'center',
                    borderLeftWidth: 3,
                    borderLeftColor: isActive ? brandCrimson : 'transparent',
                    backgroundColor: isActive
                      ? isDark
                        ? '#261214'
                        : '#FFF0F2'
                      : isHovered
                      ? isDark
                        ? '#1C1C1C'
                        : '#F5F5F5'
                      : 'transparent',
                  },
                  webPointerStyle,
                ]}
                onPress={() => onTabChange(item.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={`${itemLabel} tab`}
                activeOpacity={0.75}
                // @ts-ignore - Web DOM event
                onMouseEnter={() => setHoveredTab(item.key)}
                // @ts-ignore - Web DOM event
                onMouseLeave={() => setHoveredTab(null)}
                // @ts-ignore - Web Tooltip
                title={itemLabel}
              >
                <Icon
                  name={item.icon}
                  size={19}
                  color={isActive ? brandCrimson : unselectedColor}
                  style={isExpanded ? { marginRight: 12 } : undefined}
                />
                {isExpanded && (
                  <Text
                    style={[
                      styles.navItemLabel,
                      {
                        color: isActive ? brandCrimson : unselectedColor,
                        fontSize: typography.bodyMedium.fontSize,
                        fontWeight: isActive ? '700' : '500',
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {itemLabel}
                  </Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* 4. FOOTER CONTROLS & COLLAPSE / EXPAND TOGGLE */}
      <View
        style={[
          styles.footerContainer,
          {
            borderTopColor: colors.border,
            borderTopWidth: 1,
            paddingHorizontal: isExpanded ? 12 : 8,
          },
        ]}
      >
        {/* Active Store Indicator (Expanded mode only) */}
        {isExpanded && selectedShop && (
          <View
            style={[
              styles.storeBadge,
              {
                backgroundColor: isDark ? '#1C1C1C' : colors.surfaceSecondary,
                borderColor: colors.border,
                borderRadius: radius.sm,
              },
            ]}
          >
            <Icon name="store" size={13} color={brandCrimson} style={{ marginRight: 6 }} />
            <Text
              style={[
                styles.storeBadgeText,
                { color: isDark ? '#CDCBCA' : colors.text },
              ]}
              numberOfLines={1}
            >
              {selectedShop.name}
            </Text>
          </View>
        )}

        {/* Dual-Mode Shortcut: My Purchases / Customer Mode */}
        {onSwitchToCustomerMode && (
          <TouchableOpacity
            style={[
              styles.toggleButton,
              {
                backgroundColor: isDark ? colors.surfaceSecondary : colors.surfaceHighlight,
                borderRadius: radius.md,
                justifyContent: isExpanded ? 'flex-start' : 'center',
                paddingHorizontal: isExpanded ? 10 : 0,
                marginBottom: 8,
              },
              webPointerStyle,
            ]}
            onPress={onSwitchToCustomerMode}
            accessibilityRole="button"
            accessibilityLabel="Switch to My Purchases"
            activeOpacity={0.7}
          >
            <Icon
              name="users"
              size={16}
              color={colors.primary}
              style={isExpanded ? { marginRight: 8 } : undefined}
            />
            {isExpanded && (
              <Text style={[styles.toggleButtonText, { color: colors.primary, fontWeight: '700' }]}>
                My Purchases
              </Text>
            )}
          </TouchableOpacity>
        )}

        {/* Collapse / Expand Toggle Button */}
        <TouchableOpacity
          style={[
            styles.toggleButton,
            {
              backgroundColor: toggleHovered
                ? isDark
                  ? '#222222'
                  : '#EEEEEE'
                : 'transparent',
              borderRadius: radius.md,
              justifyContent: isExpanded ? 'flex-start' : 'center',
              paddingHorizontal: isExpanded ? 10 : 0,
            },
            webPointerStyle,
          ]}
          onPress={() => setUserCollapsed(isExpanded ? true : false)}
          accessibilityRole="button"
          accessibilityLabel={isExpanded ? 'Collapse navigation sidebar' : 'Expand navigation sidebar'}
          activeOpacity={0.7}
          // @ts-ignore - Web DOM event
          onMouseEnter={() => setToggleHovered(true)}
          // @ts-ignore - Web DOM event
          onMouseLeave={() => setToggleHovered(false)}
          // @ts-ignore - Web Tooltip
          title={isExpanded ? 'Collapse Sidebar' : 'Expand Sidebar'}
        >
          <Icon
            name={isExpanded ? 'chevron-left' : 'chevron-right'}
            size={16}
            color={unselectedColor}
            style={isExpanded ? { marginRight: 8 } : undefined}
          />
          {isExpanded && (
            <Text style={[styles.toggleButtonText, { color: unselectedColor }]}>
              Collapse
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  sidebarWrapper: {
    height: '100%',
    flexDirection: 'column',
    alignItems: 'stretch',
    overflow: 'hidden',
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    marginBottom: 6,
  },
  brandEmblem: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  brandEmblemText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 24,
  },
  brandInfo: {
    marginLeft: 10,
    flex: 1,
    overflow: 'hidden',
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  brandSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  actionButtonContainer: {
    width: '100%',
    marginBottom: 16,
    alignItems: 'center',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  menuScrollView: {
    flex: 1,
    width: '100%',
  },
  menuScrollContent: {
    paddingVertical: 4,
  },
  menuList: {
    width: '100%',
    paddingHorizontal: 8,
    gap: 4,
  },
  navItem: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
  },
  navItemLabel: {
    letterSpacing: -0.1,
  },
  footerContainer: {
    width: '100%',
    paddingTop: 10,
    gap: 6,
    alignItems: 'stretch',
  },
  storeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
  },
  storeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },
  toggleButton: {
    width: '100%',
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
  },
  toggleButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
