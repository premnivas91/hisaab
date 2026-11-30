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
import { Icon } from '../primitives/Icon';

export type BottomNavTab = 'HOME' | 'CUSTOMERS' | 'TRANSACTIONS' | 'MORE';

export interface HisaabBottomNavigationProps {
  currentTab: BottomNavTab;
  onTabChange: (tab: BottomNavTab) => void;
  onAddTransaction: () => void;
  style?: ViewStyle;
}

export const HisaabBottomNavigation: React.FC<HisaabBottomNavigationProps> = ({
  currentTab,
  onTabChange,
  onAddTransaction,
  style,
}) => {
  const { colors, typography, radius, shadows, isDark } = useTheme();
  const { insets } = useResponsive();
  const { t } = useLanguage();
  const bottomInset = Math.max(insets.bottom, 10);

  const unselectedIconColor = isDark ? colors.text : colors.textSecondary;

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
      {/* 1. Home Tab */}
      <TouchableOpacity
        style={styles.navTab}
        onPress={() => onTabChange('HOME')}
        accessibilityRole="tab"
        accessibilityState={{ selected: currentTab === 'HOME' }}
        accessibilityLabel="Home tab"
        activeOpacity={0.7}
      >
        <Icon
          name="home"
          size={20}
          color={currentTab === 'HOME' ? colors.primary : unselectedIconColor}
        />
        <Text
          style={[
            styles.navLabel,
            {
              color: currentTab === 'HOME' ? colors.primary : colors.textSecondary,
              fontSize: typography.caption.fontSize,
            },
            currentTab === 'HOME' && styles.navLabelActive,
          ]}
          numberOfLines={2}
        >
          {t('nav.home')}
        </Text>
      </TouchableOpacity>

      {/* 2. Customers Tab */}
      <TouchableOpacity
        style={styles.navTab}
        onPress={() => onTabChange('CUSTOMERS')}
        accessibilityRole="tab"
        accessibilityState={{ selected: currentTab === 'CUSTOMERS' }}
        accessibilityLabel="Customers tab"
        activeOpacity={0.7}
      >
        <Icon
          name="users"
          size={20}
          color={currentTab === 'CUSTOMERS' ? colors.primary : unselectedIconColor}
        />
        <Text
          style={[
            styles.navLabel,
            {
              color: currentTab === 'CUSTOMERS' ? colors.primary : colors.textSecondary,
              fontSize: typography.caption.fontSize,
            },
            currentTab === 'CUSTOMERS' && styles.navLabelActive,
          ]}
          numberOfLines={2}
        >
          {t('nav.customers')}
        </Text>
      </TouchableOpacity>

      {/* 3. Center Slot for Floating Quick Add (+) Button */}
      <View style={styles.centerSlot}>
        <TouchableOpacity
          style={[
            styles.fabButton,
            {
              backgroundColor: colors.primary,
              borderColor: isDark ? colors.background : colors.surface,
              borderRadius: radius.full,
              ...shadows.md,
            },
          ]}
          onPress={onAddTransaction}
          accessibilityRole="button"
          accessibilityLabel="Add transaction"
          activeOpacity={0.85}
        >
          <Icon name="plus" size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* 4. Transactions Tab */}
      <TouchableOpacity
        style={styles.navTab}
        onPress={() => onTabChange('TRANSACTIONS')}
        accessibilityRole="tab"
        accessibilityState={{ selected: currentTab === 'TRANSACTIONS' }}
        accessibilityLabel="Transactions tab"
        activeOpacity={0.7}
      >
        <Icon
          name="receipt"
          size={20}
          color={currentTab === 'TRANSACTIONS' ? colors.primary : unselectedIconColor}
        />
        <Text
          style={[
            styles.navLabel,
            {
              color: currentTab === 'TRANSACTIONS' ? colors.primary : colors.textSecondary,
              fontSize: typography.caption.fontSize,
            },
            currentTab === 'TRANSACTIONS' && styles.navLabelActive,
          ]}
          numberOfLines={2}
        >
          {t('nav.ledger')}
        </Text>
      </TouchableOpacity>

      {/* 5. More / Settings Tab */}
      <TouchableOpacity
        style={styles.navTab}
        onPress={() => onTabChange('MORE')}
        accessibilityRole="tab"
        accessibilityState={{ selected: currentTab === 'MORE' }}
        accessibilityLabel="More settings tab"
        activeOpacity={0.7}
      >
        <Icon
          name="more"
          size={20}
          color={currentTab === 'MORE' ? colors.primary : unselectedIconColor}
        />
        <Text
          style={[
            styles.navLabel,
            {
              color: currentTab === 'MORE' ? colors.primary : colors.textSecondary,
              fontSize: typography.caption.fontSize,
            },
            currentTab === 'MORE' && styles.navLabelActive,
          ]}
          numberOfLines={2}
        >
          {t('nav.more')}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  navContainer: {
    position: 'absolute',
    left: 14,
    right: 14,
    minHeight: 64,
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    borderWidth: 1,
    zIndex: 999,
  },
  navTab: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    paddingHorizontal: 2,
  },
  centerSlot: {
    width: 52,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    marginTop: -8,
  },
  navLabel: {
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
    lineHeight: 12,
  },
  navLabelActive: {
    fontWeight: '800',
  },
});
