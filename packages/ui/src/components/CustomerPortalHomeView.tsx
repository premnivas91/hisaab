import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  TextInput,
  Alert,
  Modal,
  Platform,
  BackHandler,
  Linking,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { APP_CONFIG } from '@hisaab/config';
import { useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../query/queryKeys';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useKeyboard } from '../hooks/useKeyboard';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { fetchCustomerShops, fetchCustomerStatement, updateProfile, upgradeToShopOwner } from '../api/client';
import { CustomerNavTab } from './design-system/CustomerBottomNavigation';
import { Icon } from './primitives/Icon';
import { AlertBanner } from './primitives/AlertBanner';
import { ConfirmDialog } from './primitives/ConfirmDialog';
import { FeedbackSupportModal } from './FeedbackSupportModal';
import { SecurityLockSection } from './SecurityLockSection';
import { SUPPORTED_LANGUAGES } from '../i18n/languages';
import { SupportedLanguageCode } from '../i18n/types';

const appIcon = require('../../assets/hisaab-icon.jpg');

function publicSiteOrigin(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // The configured API URL is not a valid absolute URL.
    }
  }
  return 'https://hisaab.hitasoft.com';
}

export interface CustomerPortalHomeViewProps {
  currentTab?: CustomerNavTab;
  onTabChange?: (tab: CustomerNavTab) => void;
  onOpenInvitation: () => void;
  onUpgradeSuccess?: () => void;
  isShopOwner?: boolean;
  onSwitchToShopMode?: () => void;
}

export function CustomerPortalHomeView({
  currentTab = 'HOME',
  onTabChange,
  onOpenInvitation,
  onUpgradeSuccess,
  isShopOwner,
  onSwitchToShopMode,
}: CustomerPortalHomeViewProps) {
  const { colors, isDark, radius, typography, spacing, shadows, setThemeMode, themeMode } = useTheme();
  const { insets, isMedium, isExpanded, isSmallMobile, isMobile, height } = useResponsive();
  const { isKeyboardVisible, keyboardHeight } = useKeyboard();
  const { t, currentLanguage, setLanguage } = useLanguage();
  const router = useRouter();
  const appVersion =
    Platform.OS === 'web'
      ? Constants.expoConfig?.version
      : Constants.nativeAppVersion || Constants.expoConfig?.version;

  const openInApp = (path: '/help-support' | '/privacy-policy' | '/terms-and-conditions') => {
    if (Platform.OS === 'web') {
      router.push(path as never);
      return;
    }
    if (path === '/help-support') {
      router.push(path as never);
      return;
    }
    const url = `${publicSiteOrigin()}${path}`;
    Linking.openURL(url).catch(() => {
      Alert.alert('Unable to open link', url);
    });
  };
  const { user, refreshUser, logout } = useAuth();
  const queryClient = useQueryClient();

  const bottomInset = Math.max(insets.bottom, 16);

  // Statement drilldown state
  const [selectedRelId, setSelectedRelId] = useState<string | null>(null);
  const [shopDepth, setShopDepth] = useState<'list' | 'detail' | 'tx'>('list');
  const [statementFilter, setStatementFilter] = useState<'ALL' | 'CREDITS' | 'PAYMENTS'>('ALL');

  // Search states
  const [shopsSearch, setShopsSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'CREDITS' | 'PAYMENTS'>('ALL');
  const [historyRange, setHistoryRange] = useState<'ALL' | '7' | '30' | '365'>('ALL');
  const [historyPage, setHistoryPage] = useState(1);

  // Profile Edit State
  const [editName, setEditName] = useState(user?.name || '');
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSuccess, setNameSuccess] = useState<string | null>(null);

  // Shop Owner Upgrade State
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeStoreName, setUpgradeStoreName] = useState('');
  const [upgradeCategory, setUpgradeCategory] = useState('Kirana & Grocery');
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [isUpgrading, setIsUpgrading] = useState(false);

  // Logout confirmation modal state
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  // Full 22 languages modal state
  const [isAllLanguagesModalOpen, setIsAllLanguagesModalOpen] = useState(false);
  const [langSearch, setLangSearch] = useState('');

  // Feedback & Support state
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [feedbackInitialTab, setFeedbackInitialTab] = useState<'FORM' | 'HISTORY'>('FORM');

  const filteredAllLanguages = useMemo(() => {
    if (!langSearch.trim()) return SUPPORTED_LANGUAGES;
    const q = langSearch.trim().toLowerCase();
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q) ||
        l.script.toLowerCase().includes(q)
    );
  }, [langSearch]);

  // 1. Fetch all linked shops
  const {
    data: customerData,
    isLoading: shopsLoading,
    error: shopsError,
    refetch: refetchShops,
    isRefetching: shopsRefetching,
  } = useQuery({
    queryKey: queryKeys.customerShops,
    queryFn: async () => {
      const res = await fetchCustomerShops();
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
  });

  // 2. Fetch specific statement if selected
  const {
    data: statementData,
    isLoading: statementLoading,
    error: statementError,
    refetch: refetchStatement,
  } = useQuery({
    queryKey: queryKeys.customerStatement(selectedRelId || ''),
    queryFn: async () => {
      if (!selectedRelId) return null;
      const res = await fetchCustomerStatement(selectedRelId);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: !!selectedRelId,
  });

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (currentTab !== 'SHOPS' || !selectedRelId) return false;
      if (shopDepth === 'tx') {
        setShopDepth('detail');
        return true;
      }
      setShopDepth('list');
      setSelectedRelId(null);
      return true;
    });
    return () => sub.remove();
  }, [currentTab, selectedRelId, shopDepth]);

  // Relationships list
  const relationships = useMemo(() => customerData?.relationships || [], [customerData]);

  const historyQueries = useQueries({
    queries: relationships.map((rel) => ({
      queryKey: [...queryKeys.customerStatement(rel.shopCustomerId), 'history'],
      queryFn: async () => {
        const res = await fetchCustomerStatement(rel.shopCustomerId);
        if (!res.success) throw new Error(res.error.message);
        return { shopName: rel.shopName, shopCustomerId: rel.shopCustomerId, data: res.data };
      },
      enabled: currentTab === 'HISTORY',
    })),
  });
  const totalOutstanding = (customerData?.totalOutstandingRupees || 0).toFixed(2);
  const totalPendingNumber = customerData?.totalOutstandingRupees || 0;

  // Filtered shops
  const filteredRelationships = useMemo(() => {
    if (!shopsSearch.trim()) return relationships;
    const q = shopsSearch.toLowerCase();
    return relationships.filter(
      (r) =>
        r.shopName.toLowerCase().includes(q) ||
        (r.shopPhone && r.shopPhone.includes(q))
    );
  }, [relationships, shopsSearch]);

  // Pending only shops
  const pendingRelationships = useMemo(() => {
    return relationships.filter((r) => r.outstandingBalanceMinor > 0);
  }, [relationships]);

  const allHistory = useMemo(() => {
    const seen = new Set<string>();
    const rows: Array<{
      key: string;
      shopName: string;
      type: 'CREDIT' | 'PAYMENT';
      amountMinor: number;
      date: string;
      desc: string;
    }> = [];
    historyQueries.forEach((query) => {
      const payload = query.data;
      if (!payload) return;
      payload.data.credits.forEach((c) => {
        const key = `CREDIT-${c.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        rows.push({
          key,
          shopName: payload.shopName,
          type: 'CREDIT',
          amountMinor: c.amountMinor,
          date: c.effectiveDate,
          desc: c.description || 'Purchase',
        });
      });
      payload.data.payments.forEach((p) => {
        const key = `PAYMENT-${p.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        rows.push({
          key,
          shopName: payload.shopName,
          type: 'PAYMENT',
          amountMinor: p.amountMinor,
          date: p.paymentDate,
          desc: `Payment received (${p.paymentMethod || 'CASH'})`,
        });
      });
    });
    rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const q = historySearch.trim().toLowerCase();
    const cutoff =
      historyRange === 'ALL' ? 0 : Date.now() - Number(historyRange) * 24 * 60 * 60 * 1000;
    return rows.filter((row) => {
      if (historyFilter === 'CREDITS' && row.type !== 'CREDIT') return false;
      if (historyFilter === 'PAYMENTS' && row.type !== 'PAYMENT') return false;
      if (cutoff && new Date(row.date).getTime() < cutoff) return false;
      if (!q) return true;
      return row.shopName.toLowerCase().includes(q) || row.desc.toLowerCase().includes(q);
    });
  }, [historyQueries, historySearch, historyFilter, historyRange]);

  // Combined statement transactions for single selected shop
  const combinedStatementTx = useMemo(() => {
    if (!statementData) return [];
    const list: Array<{
      id: string;
      type: 'CREDIT' | 'PAYMENT';
      amountMinor: number;
      date: string;
      desc?: string;
      status: string;
    }> = [];

    statementData.credits.forEach((c) => {
      list.push({
        id: c.id,
        type: 'CREDIT',
        amountMinor: c.amountMinor,
        date: c.effectiveDate,
        desc: c.description || 'Credit Given',
        status: c.status,
      });
    });

    statementData.payments.forEach((p) => {
      list.push({
        id: p.id,
        type: 'PAYMENT',
        amountMinor: p.amountMinor,
        date: p.paymentDate,
        desc: `Payment (${p.paymentMethod || 'CASH'})`,
        status: p.status,
      });
    });

    list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    if (statementFilter === 'CREDITS') return list.filter((t) => t.type === 'CREDIT');
    if (statementFilter === 'PAYMENTS') return list.filter((t) => t.type === 'PAYMENT');
    return list;
  }, [statementData, statementFilter]);

  // Handle Profile Name Update
  const handleSaveName = async () => {
    if (!editName.trim() || editName.trim().length < 2) {
      setNameError('Name must be at least 2 characters long.');
      return;
    }
    setNameError(null);
    try {
      const res = await updateProfile({ name: editName.trim() });
      if (res.success) {
        setNameSuccess('Profile name updated successfully.');
        setIsEditingName(false);
        refreshUser();
        setTimeout(() => setNameSuccess(null), 3000);
      } else {
        setNameError(res.error.message || 'Failed to update name.');
      }
    } catch (err: any) {
      setNameError(err.message || 'Failed to update name.');
    }
  };

  // Handle Upgrade to Shop Owner
  const handleUpgrade = async () => {
    if (!upgradeStoreName.trim() || upgradeStoreName.trim().length < 2) {
      setUpgradeError('Shop name must be at least 2 characters long.');
      return;
    }
    setUpgradeError(null);
    setIsUpgrading(true);
    try {
      const res = await upgradeToShopOwner({
        shopName: upgradeStoreName.trim(),
      });
      if (res.success) {
        setShowUpgradeModal(false);
        await refreshUser();
        if (onUpgradeSuccess) onUpgradeSuccess();
      } else {
        setUpgradeError(res.error.message || 'Failed to upgrade account.');
      }
    } catch (err: any) {
      setUpgradeError(err.message || 'Failed to upgrade account.');
    } finally {
      setIsUpgrading(false);
    }
  };

  // Loading state for initial shop fetch
  if (shopsLoading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Loading your customer portal...
        </Text>
      </View>
    );
  }

  // Error state for initial shop fetch
  if (shopsError) {
    return (
      <View style={styles.centerContainer}>
        <Text style={[styles.errorText, { color: colors.danger }]}>
          {shopsError instanceof Error ? shopsError.message : 'Failed to load customer accounts'}
        </Text>
        <TouchableOpacity style={[styles.retryBtn, { backgroundColor: colors.primary }]} onPress={() => refetchShops()}>
          <Text style={styles.retryBtnText}>{t('common.retry')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // -------------------------------------------------------------
  // STATEMENT DETAIL VIEW (When customer clicks into a shop)
  // -------------------------------------------------------------
  const renderStatement = () => {
    if (!selectedRelId) return null;
    if (!statementData) {
      return (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      );
    }
    const openStatement = true;
    if (openStatement && statementData) {
    const bal = statementData.balance;
    const outstanding = (bal.outstandingBalanceMinor / 100).toFixed(2);
    const totalCredit = (bal.totalCreditMinor / 100).toFixed(2);
    const totalPaid = (bal.totalPaidMinor / 100).toFixed(2);

    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.statementHeader, { borderBottomColor: colors.border }]}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: colors.surfaceHighlight }]}
            onPress={() => {
              if (shopDepth === 'tx') {
                setShopDepth('detail');
                return;
              }
              setShopDepth('list');
              setSelectedRelId(null);
            }}
          >
            <Icon name="chevron-left" size={16} color={colors.primary} />
            <Text style={[styles.backBtnText, { color: colors.primary }]}>
              {shopDepth === 'tx' ? 'Shop' : 'My Shops'}
            </Text>
          </TouchableOpacity>
          <View style={{ flex: 1, marginHorizontal: 8 }}>
            <Text style={[styles.statementTitle, { color: colors.text }]} numberOfLines={1}>
              {statementData.shop.name}
            </Text>
            {statementData.shop.phone && (
              <Text style={[styles.statementSubtitle, { color: colors.textSecondary }]}>
                {statementData.shop.phone}
              </Text>
            )}
          </View>
        </View>

        {/* Balance Summary Card */}
        <View
          style={[
            styles.statementCard,
            {
              backgroundColor: isDark ? colors.surface : '#FFF5F5',
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.statementBalLabel, { color: colors.textSecondary }]}>
            Amount Due to this Store
          </Text>
          <Text style={[styles.statementBalValue, { color: colors.primary }]}>
            ₹{outstanding}
          </Text>
          <View style={styles.statementBreakdownRow}>
            <View style={styles.statementBreakdownCol}>
              <Text style={[styles.breakdownSubLabel, { color: colors.textSecondary }]}>Total Credits Taken</Text>
              <Text style={[styles.breakdownSubVal, { color: colors.danger }]}>₹{totalCredit}</Text>
            </View>
            <View style={styles.statementBreakdownCol}>
              <Text style={[styles.breakdownSubLabel, { color: colors.textSecondary }]}>Total Payments Settled</Text>
              <Text style={[styles.breakdownSubVal, { color: colors.success }]}>₹{totalPaid}</Text>
            </View>
          </View>
        </View>

        {shopDepth !== 'tx' ? (
          <TouchableOpacity
            style={[styles.addShopBtn, { backgroundColor: colors.primary, alignSelf: 'flex-start', marginHorizontal: 16, marginBottom: 12 }]}
            onPress={() => setShopDepth('tx')}
          >
            <Text style={styles.addShopBtnText}>View transactions</Text>
          </TouchableOpacity>
        ) : null}

        {shopDepth === 'tx' ? (
        <>
        {/* Filter Pills */}
        <View style={styles.filterRow}>
          {(['ALL', 'CREDITS', 'PAYMENTS'] as const).map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[
                styles.filterPill,
                {
                  backgroundColor: statementFilter === tab ? colors.primary : colors.surfaceHighlight,
                  borderColor: colors.border,
                },
              ]}
              onPress={() => setStatementFilter(tab)}
            >
              <Text
                style={[
                  styles.filterPillText,
                  { color: statementFilter === tab ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                {tab === 'ALL' ? 'All Bills' : tab === 'CREDITS' ? 'Credits Taken' : 'Payments Settled'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {statementLoading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : combinedStatementTx.length === 0 ? (
          <View style={[styles.emptyState, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No transactions found</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              There are no bills or payment entries recorded under this filter.
            </Text>
          </View>
        ) : (
          <FlatList
            data={combinedStatementTx}
            keyExtractor={(item) => `${item.type}-${item.id}`}
            contentContainerStyle={[styles.listContainer, { paddingBottom: bottomInset + 32 }]}
            renderItem={({ item }) => {
              const isCredit = item.type === 'CREDIT';
              const amtFormatted = (item.amountMinor / 100).toFixed(2);
              return (
                <View style={[styles.txRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={[styles.txIconWrapper, { backgroundColor: isCredit ? '#FFF0F2' : '#E8F8F1' }]}>
                    <Icon
                      name={isCredit ? 'credit' : 'payment'}
                      size={18}
                      color={isCredit ? colors.danger : colors.success}
                    />
                  </View>
                  <View style={styles.txDetails}>
                    <Text style={[styles.txDesc, { color: colors.text }]}>{item.desc}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <View
                        style={{
                          backgroundColor: isCredit
                            ? (isDark ? '#3D151A' : '#FFF0F2')
                            : (isDark ? '#0E3326' : '#E8F8F1'),
                          borderRadius: 4,
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                        }}
                      >
                        <Text
                          style={{
                            color: isCredit ? colors.danger : colors.success,
                            fontSize: 10,
                            fontWeight: '700',
                          }}
                        >
                          {isCredit ? 'CREDIT' : 'PAYMENT'}
                        </Text>
                      </View>
                      <Text style={[styles.txDate, { color: colors.textSecondary }]}>
                        {new Date(item.date).toLocaleDateString()}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.txAmountCol}>
                    <Text
                      style={[
                        styles.txAmount,
                        { color: isCredit ? colors.danger : colors.success },
                      ]}
                    >
                      {isCredit ? `+ ₹${amtFormatted}` : `- ₹${amtFormatted}`}
                    </Text>
                    <Text style={[styles.txStatus, { color: colors.textSecondary }]}>{item.status}</Text>
                  </View>
                </View>
              );
            }}
          />
        )}
        </>
        ) : null}
      </View>
    );
    }
    return null;
  };

  // -------------------------------------------------------------
  // 1. HOME DASHBOARD
  // -------------------------------------------------------------
  const renderHomeTab = () => (
    <ScrollView
      style={styles.tabContentScroll}
      contentContainerStyle={[styles.tabContentContainer, { paddingBottom: bottomInset + 80 }]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={shopsRefetching} onRefresh={() => { void refetchShops(); }} />
      }
    >
      {/* Welcome Greeting */}
      <View style={[styles.greetingSection, isExpanded && styles.dashboardWide]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.greetingSub, { color: colors.textSecondary }]}>Welcome back,</Text>
          <Text style={[styles.greetingName, { color: colors.text }]}>
            {user?.name || 'Customer'} {'\u{1F44B}'}
          </Text>
        </View>
        <View style={styles.shopArt} accessibilityElementsHidden>
          <View style={styles.shopAwning} />
          <View style={styles.shopBody}>
            <View style={styles.shopWindow} />
            <View style={styles.shopDoor} />
          </View>
        </View>
      </View>

      {/* Dual Mode Notice for Shop Owners */}
      {isShopOwner && onSwitchToShopMode && (
        <View
          style={[
            styles.dualModeBanner,
            {
              backgroundColor: isDark ? colors.surface : '#F0FDF4',
              borderColor: isDark ? colors.border : '#BBF7D0',
              ...shadows.sm,
            },
          ]}
        >
          <View style={styles.dualModeBannerLeft}>
            <View
              style={[
                styles.dualModeIconCircle,
                { backgroundColor: isDark ? colors.surfaceHighlight : '#DCFCE7' },
              ]}
            >
              <Icon name="store" size={16} color="#15803D" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.dualModeBannerTitle, { color: isDark ? colors.text : '#166534' }]}>
                Shop Owner • Dual Mode
              </Text>
              <Text style={[styles.dualModeBannerSub, { color: isDark ? colors.textSecondary : '#15803D' }]}>
                Viewing personal purchases & bills
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.dualModeBannerBtn, { backgroundColor: '#16A34A' }]}
            onPress={onSwitchToShopMode}
          >
            <Text style={styles.dualModeBannerBtnText}>Shop Khata →</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Hero Overview Card: Total Pending Amount */}
      <View
        style={[
          styles.heroCard,
          {
            backgroundColor: isDark ? colors.surface : '#FFF7F8',
            borderColor: isDark ? colors.border : '#F8D7DC',
            ...shadows.md,
          },
          isExpanded && styles.dashboardWide,
        ]}
      >
        <View style={styles.heroHeaderRow}>
          <Text style={[styles.heroCardLabel, { color: colors.textSecondary, flex: 1, marginRight: 8 }]}>
            Total Outstanding Balance (You Owe)
          </Text>
          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: totalPendingNumber > 0 ? '#FFE4E8' : '#E8F8EF',
              },
            ]}
          >
            <Icon name="check" size={12} color={totalPendingNumber > 0 ? colors.danger : '#16A34A'} />
            <Text
              style={[
                styles.statusPillText,
                { color: totalPendingNumber > 0 ? colors.danger : '#16A34A' },
              ]}
            >
              {totalPendingNumber > 0 ? 'PAYMENT DUE' : 'ALL CLEARED'}
            </Text>
          </View>
        </View>

        <Text style={[styles.heroCardValue, { color: colors.primary }]}>₹{totalOutstanding}</Text>

        <Text style={[styles.heroCardSubtitle, { color: colors.textSecondary }]}>
          Across {relationships.length} registered merchant store(s)
        </Text>

        <View style={[styles.heroActionRow, isSmallMobile && { flexDirection: 'column' }]}>
          <TouchableOpacity
            style={[styles.heroActionBtn, { backgroundColor: colors.primary }]}
            onPress={() => onTabChange && onTabChange('PENDING')}
          >
            <Icon name="wallet" size={16} color="#FFFFFF" />
            <Text style={styles.heroActionBtnText}>View Dues</Text>
            <Text style={styles.heroActionBtnText}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.heroActionBtnSecondary,
              {
                backgroundColor: isDark ? colors.surfaceSecondary : '#FFFFFF',
                borderColor: isDark ? colors.border : '#F3D0D6',
              },
            ]}
            onPress={onOpenInvitation}
          >
            <Icon name="plus" size={16} color={colors.primary} />
            <Text style={[styles.heroActionBtnSecondaryText, { color: colors.primary }]}>Link Store</Text>
            <Text style={[styles.heroActionBtnSecondaryText, { color: colors.primary }]}>›</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Quick Summary Grid */}
      <View style={[styles.summaryGrid, isExpanded && styles.dashboardWide]}>
        <TouchableOpacity
          style={[styles.summaryTile, { backgroundColor: isDark ? colors.surface : '#F4F8FF', borderColor: isDark ? colors.border : '#E4EEFF' }]}
          onPress={() => onTabChange && onTabChange('SHOPS')}
        >
          <View style={[styles.summaryIconCircle, { backgroundColor: '#E7F0FF' }]}>
            <Icon name="store" size={18} color="#2563EB" />
          </View>
          <View>
            <Text style={[styles.summaryTileValue, { color: colors.text }]}>{relationships.length}</Text>
            <Text style={[styles.summaryTileLabel, { color: colors.textSecondary }]}>Connected Stores</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.summaryTile, { backgroundColor: isDark ? colors.surface : '#FFF8F3', borderColor: isDark ? colors.border : '#FDE7D6' }]}
          onPress={() => onTabChange && onTabChange('PENDING')}
        >
          <View style={[styles.summaryIconCircle, { backgroundColor: '#FFF0E6' }]}>
            <Icon name="receipt" size={18} color="#EA580C" />
          </View>
          <View>
            <Text style={[styles.summaryTileValue, { color: pendingRelationships.length > 0 ? colors.danger : colors.text }]}>{pendingRelationships.length}</Text>
            <Text style={[styles.summaryTileLabel, { color: colors.textSecondary }]}>Stores with Dues</Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* Stores with Pending Balances */}
      <View style={styles.sectionTitleRow}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Stores with Pending Dues</Text>
        {relationships.length > 0 && (
          <TouchableOpacity onPress={() => onTabChange && onTabChange('SHOPS')}>
            <Text style={[styles.sectionActionText, { color: colors.primary }]}>View All ({relationships.length})</Text>
          </TouchableOpacity>
        )}
      </View>

      {pendingRelationships.length === 0 ? (
        <View style={[styles.clearedCard, { backgroundColor: colors.surface, borderColor: isDark ? colors.border : '#F3E8EA' }, isExpanded && styles.dashboardWide]}>
          <View style={styles.clipboardArt}>
            <Icon name="check" size={22} color="#16A34A" />
          </View>
          <Text style={[styles.clearedTitle, { color: colors.text }]}>No pending payments!</Text>
          <Text style={[styles.clearedSubtitle, { color: colors.textSecondary }]}>
            All your connected store accounts are completely settled.
          </Text>
          <TouchableOpacity
            style={[styles.linkStoreOutline, { borderColor: colors.primary }]}
            onPress={onOpenInvitation}
          >
            <Icon name="plus" size={14} color={colors.primary} />
            <Text style={[styles.linkStoreOutlineText, { color: colors.primary }]}>Link a Store Now</Text>
          </TouchableOpacity>
        </View>
      ) : (
        pendingRelationships.slice(0, 3).map((item) => {
          const balFormatted = (item.outstandingBalanceMinor / 100).toFixed(2);
          return (
            <TouchableOpacity
              key={item.shopCustomerId}
              style={[styles.shopItemCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => {
                setSelectedRelId(item.shopCustomerId);
                setShopDepth('detail');
                onTabChange?.('SHOPS');
              }}
            >
              <View style={styles.shopItemLeft}>
                <View style={[styles.shopItemIcon, { backgroundColor: colors.surfaceHighlight }]}>
                  <Icon name="store" size={18} color={colors.primary} />
                </View>
                <View style={styles.shopItemInfo}>
                  <Text style={[styles.shopItemName, { color: colors.text }]} numberOfLines={1}>
                    {item.shopName}
                  </Text>
                  <Text style={[styles.shopItemCategory, { color: colors.textSecondary }]}>
                    Store Partner
                  </Text>
                </View>
              </View>
              <View style={styles.shopItemRight}>
                <Text style={[styles.shopItemBal, { color: colors.danger }]}>₹{balFormatted}</Text>
                <Text style={[styles.shopItemDueText, { color: colors.textSecondary }]}>Due</Text>
              </View>
            </TouchableOpacity>
          );
        })
      )}
    </ScrollView>
  );

  // -------------------------------------------------------------
  // 2. MY SHOPS TAB
  // -------------------------------------------------------------
  const renderShopsTab = () => (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Search & Actions Header */}
      <View style={styles.tabSearchHeader}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Icon name="search" size={16} color={colors.textSecondary} style={{ marginRight: 8 }} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search stores by name, category..."
            placeholderTextColor={colors.textSecondary}
            value={shopsSearch}
            onChangeText={setShopsSearch}
          />
          {shopsSearch.length > 0 && (
            <TouchableOpacity onPress={() => setShopsSearch('')}>
              <Icon name="close" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          style={[styles.addShopBtn, { backgroundColor: colors.primary }]}
          onPress={onOpenInvitation}
        >
          <Icon name="plus" size={16} color="#FFFFFF" style={{ marginRight: 4 }} />
          <Text style={styles.addShopBtnText}>Link Shop</Text>
        </TouchableOpacity>
      </View>

      {/* Connected Shops List */}
      {filteredRelationships.length === 0 ? (
        <ScrollView
          style={styles.container}
          contentContainerStyle={[styles.tabContentContainer, { paddingBottom: bottomInset + 80 }]}
        >
          <View style={[styles.emptyState, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {shopsSearch ? 'No matching stores' : 'No connected stores yet'}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              {shopsSearch
                ? `No stores found matching "${shopsSearch}".`
                : 'When a merchant records credit with your phone number or shares an invitation, it will appear here.'}
            </Text>
            <TouchableOpacity
              style={[styles.emptyBtn, { backgroundColor: colors.primary }]}
              onPress={onOpenInvitation}
            >
              <Text style={styles.emptyBtnText}>Enter Store Code</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : (
        <FlatList
          data={filteredRelationships}
          keyExtractor={(item) => item.shopCustomerId}
          contentContainerStyle={[styles.listContainer, { paddingBottom: bottomInset + 80 }]}
          refreshControl={
            <RefreshControl refreshing={shopsRefetching} onRefresh={() => { void refetchShops(); }} />
          }
          renderItem={({ item }) => {
            const bal = (item.outstandingBalanceMinor / 100).toFixed(2);
            const isDue = item.outstandingBalanceMinor > 0;
            return (
              <TouchableOpacity
                style={[
                  styles.connectedStoreCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    ...shadows.sm,
                  },
                ]}
                onPress={() => {
                  setSelectedRelId(item.shopCustomerId);
                  setShopDepth('detail');
                }}
                activeOpacity={0.8}
              >
                <View style={styles.storeCardTop}>
                  <View style={styles.storeCardMeta}>
                    <Text style={[styles.storeCardName, { color: colors.text }]} numberOfLines={1}>
                      {item.shopName}
                    </Text>
                    <Text style={[styles.storeCardCategory, { color: colors.textSecondary }]}>
                      Store Partner
                    </Text>
                    {item.shopPhone && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 4 }}>
                        <Icon name="phone" size={12} color={colors.textSecondary} />
                        <Text style={[styles.storeCardPhone, { color: colors.textSecondary }]}>
                          {item.shopPhone}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.storeCardBalanceCol}>
                    <Text
                      style={[
                        styles.storeCardBal,
                        { color: isDue ? colors.danger : colors.success },
                      ]}
                    >
                      ₹{bal}
                    </Text>
                    <View
                      style={[
                        styles.storeStatusBadge,
                        { backgroundColor: isDue ? '#FFF0F2' : '#E8F8F1' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.storeStatusBadgeText,
                          { color: isDue ? colors.danger : colors.success },
                        ]}
                      >
                        {isDue ? 'DUE' : 'SETTLED'}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={[styles.storeCardFooter, { borderTopColor: colors.border }]}>
                  <Text style={[styles.storeCardFooterText, { color: colors.textSecondary }]}>
                    Tap to view digital passbook & bills
                  </Text>
                  <Icon name="chevron-right" size={14} color={colors.primary} />
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );

  // -------------------------------------------------------------
  // 3. PENDING PAYMENTS TAB
  // -------------------------------------------------------------
  const renderPendingTab = () => (
    <ScrollView
      style={styles.tabContentScroll}
      contentContainerStyle={[styles.tabContentContainer, { paddingBottom: bottomInset + 80 }]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={shopsRefetching} onRefresh={() => { void refetchShops(); }} />
      }
    >
      {/* Pending Summary Card */}
      <View
        style={[
          styles.pendingHeroCard,
          {
            backgroundColor: isDark ? colors.surface : '#FFF0F2',
            borderColor: colors.border,
            ...shadows.sm,
          },
        ]}
      >
        <Text style={[styles.pendingHeroLabel, { color: colors.textSecondary }]}>
          Total Amount You Currently Owe
        </Text>
        <Text style={[styles.pendingHeroValue, { color: colors.danger }]}>
          ₹{totalOutstanding}
        </Text>
        <Text style={[styles.pendingHeroDesc, { color: colors.textSecondary }]}>
          Across {pendingRelationships.length} store(s) with active credit balances.
        </Text>
      </View>

      {/* Pending Stores List */}
      <Text style={[styles.sectionTitle, { color: colors.text, marginTop: 16 }]}>
        Pending Accounts ({pendingRelationships.length})
      </Text>

      {pendingRelationships.length === 0 ? (
        <View style={[styles.emptyState, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 12 }]}>
          <Text style={{ fontSize: 40, marginBottom: 8 }}>✅</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>All Dues Cleared!</Text>
          <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
            You have no outstanding credit due across any of your linked stores. Keep it up!
          </Text>
        </View>
      ) : (
        pendingRelationships.map((item) => {
          const bal = (item.outstandingBalanceMinor / 100).toFixed(2);
          return (
            <View
              key={item.shopCustomerId}
              style={[
                styles.pendingStoreCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  ...shadows.sm,
                },
              ]}
            >
              <View style={styles.pendingCardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.pendingCardStoreName, { color: colors.text }]}>
                    {item.shopName}
                  </Text>
                  {item.shopPhone && (
                    <Text style={[styles.pendingCardPhone, { color: colors.textSecondary }]}>
                      Phone: {item.shopPhone}
                    </Text>
                  )}
                </View>
                <View style={styles.pendingCardAmountBadge}>
                  <Text style={[styles.pendingCardAmount, { color: colors.danger }]}>
                    ₹{bal}
                  </Text>
                  <Text style={[styles.pendingCardDueLabel, { color: colors.danger }]}>Outstanding</Text>
                </View>
              </View>

              <View style={[styles.pendingCardActions, { borderTopColor: colors.border }]}>
                <TouchableOpacity
                  style={[styles.pendingCardBtn, { backgroundColor: colors.surfaceHighlight }]}
                  onPress={() => {
                    setSelectedRelId(item.shopCustomerId);
                    setShopDepth('detail');
                    onTabChange?.('SHOPS');
                  }}
                >
                  <Icon name="receipt" size={14} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text style={[styles.pendingCardBtnText, { color: colors.primary }]}>
                    View Statement
                  </Text>
                </TouchableOpacity>

                {item.shopPhone && (
                  <TouchableOpacity
                    style={[styles.pendingCardBtn, { backgroundColor: colors.primary }]}
                    onPress={() => {
                      Alert.alert(
                        'Store Contact',
                        `Contact ${item.shopName} at ${item.shopPhone} to settle payment via UPI or Cash.`
                      );
                    }}
                  >
                    <Icon name="phone" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={[styles.pendingCardBtnText, { color: '#FFFFFF' }]}>
                      Pay / Contact
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );

  // -------------------------------------------------------------
  // 4. PAYMENT HISTORY TAB
  // -------------------------------------------------------------
  const renderHistoryTab = () => (
    <ScrollView
      style={styles.tabContentScroll}
      contentContainerStyle={[styles.tabContentContainer, { paddingBottom: bottomInset + 80 }]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={shopsRefetching} onRefresh={() => { void refetchShops(); }} />
      }
    >
      <View style={styles.historyOverviewCard}>
        <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 4 }]}>
          Transaction History
        </Text>
        <Text style={[styles.historyOverviewSub, { color: colors.textSecondary }]}>
          All shops. Combined transaction history, newest first.
        </Text>
      </View>
      <TextInput
        style={[styles.searchInput, { color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, marginTop: 12 }]}
        placeholder="Search shop or description"
        placeholderTextColor={colors.textSecondary}
        value={historySearch}
        onChangeText={(value) => {
          setHistorySearch(value);
          setHistoryPage(1);
        }}
      />
      <View style={[styles.filterRow, { marginTop: 10 }]}>
        {(['ALL', '7', '30', '365'] as const).map((range) => (
          <TouchableOpacity
            key={range}
            style={[styles.filterPill, { backgroundColor: historyRange === range ? colors.primary : colors.surfaceHighlight, borderColor: colors.border }]}
            onPress={() => {
              setHistoryRange(range);
              setHistoryPage(1);
            }}
          >
            <Text style={[styles.filterPillText, { color: historyRange === range ? '#FFFFFF' : colors.textSecondary }]}>
              {range === 'ALL' ? 'All dates' : range === '7' ? '7 days' : range === '30' ? '30 days' : '1 year'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {historyQueries.some((query) => query.isLoading) ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
      ) : historyQueries.some((query) => query.isError) && allHistory.length === 0 ? (
        <Text style={{ color: colors.danger, marginTop: 16 }}>Could not load transaction history.</Text>
      ) : allHistory.length === 0 ? (
        <View style={[styles.emptyState, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 12 }]}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>No transactions yet</Text>
          <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
            Purchases and payments from every connected shop will appear here.
          </Text>
        </View>
      ) : (
        allHistory.slice(0, historyPage * 20).map((row) => (
          <View key={row.key} style={[styles.txRow, { backgroundColor: colors.surface, borderColor: colors.border, marginTop: 10 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.historyStoreName, { color: colors.text }]}>{row.shopName}</Text>
              <Text style={[styles.txDate, { color: colors.textSecondary }]}>
                {row.desc} · {new Date(row.date).toLocaleDateString()}
              </Text>
            </View>
            <View style={styles.txAmountCol}>
              <Text style={[styles.txAmount, { color: row.type === 'CREDIT' ? colors.danger : colors.success }]}>
                ₹{(row.amountMinor / 100).toFixed(2)}
              </Text>
              <Text style={[styles.txStatus, { color: row.type === 'CREDIT' ? colors.danger : colors.success }]}>
                {row.type === 'CREDIT' ? 'Due' : 'Received'}
              </Text>
            </View>
          </View>
        ))
      )}
      {allHistory.length > historyPage * 20 ? (
        <TouchableOpacity
          style={[styles.addShopBtn, { backgroundColor: colors.primary, alignSelf: 'center', marginTop: 16 }]}
          onPress={() => setHistoryPage((page) => page + 1)}
        >
          <Text style={styles.addShopBtnText}>Load more</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );

  // -------------------------------------------------------------
  // 5. PROFILE TAB
  // -------------------------------------------------------------
  const renderProfileTab = () => (
    <>
      {/* Profile Card */}
      <View
        style={[
          styles.profileCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            ...shadows.sm,
          },
        ]}
      >
        <View style={styles.profileIdentityRow}>
        <View style={[styles.profileAvatar, { backgroundColor: colors.primary }]}>
          <Text style={styles.profileAvatarText}>
            {(user?.name || user?.mobile || 'C').charAt(0).toUpperCase()}
          </Text>
        </View>

        <View style={styles.profileHeaderMeta}>
          <Text style={[styles.profileName, { color: colors.text }]}>
            {user?.name || 'Customer Account'}
          </Text>
          <Text style={[styles.profilePhone, { color: colors.textSecondary }]}>
            {user?.mobile}
          </Text>
          <View style={[styles.profileRoleBadge, { backgroundColor: '#EFF6FF' }]}>
            <Text style={[styles.profileRoleText, { color: '#2563EB' }]}>CUSTOMER</Text>
          </View>
        </View>
        </View>

        {/* Profile Edit Input */}
        {nameSuccess && (
          <View style={{ width: '100%', marginTop: 12 }}>
            <AlertBanner message={nameSuccess} variant="success" onClose={() => setNameSuccess(null)} />
          </View>
        )}
        {nameError && (
          <View style={{ width: '100%', marginTop: 12 }}>
            <AlertBanner message={nameError} variant="error" onClose={() => setNameError(null)} />
          </View>
        )}

        <View style={[styles.profileDetailsList, { borderColor: colors.border }]}>
          <View style={styles.profileDetailRow}>
            <Icon name="phone" size={16} color={colors.textSecondary} />
            <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{t('settings.phone')}</Text>
            <Text style={[styles.detailValue, { color: colors.text }]}>
              {user?.mobile ? (user.mobile.startsWith('+91') ? user.mobile : `+91 ${user.mobile}`) : ''}
            </Text>
          </View>

          <View style={styles.profileDetailRow}>
            <Icon name="info" size={16} color={colors.textSecondary} />
            <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{t('settings.account_info') || 'Account Information'}</Text>
            <Text style={[styles.detailValue, { color: colors.success }]}>{t('common.active') || 'Active'}</Text>
          </View>

          <View style={styles.profileDetailRow}>
            <Icon name="users" size={16} color={colors.textSecondary} />
            <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{t('customer_portal.account_type_permissions') || 'Account Type & Permissions'}</Text>
            <Text style={[styles.detailValue, { color: colors.primary }]}>{t('settings.my_purchases') || 'My Purchases & Personal Passbook'}</Text>
            <Icon name="chevron-right" size={14} color={colors.primary} />
          </View>
        </View>

        {isEditingName ? (
          <View style={styles.editNameForm}>
            <TextInput
              style={[styles.editNameInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceHighlight }]}
              value={editName}
              onChangeText={setEditName}
              placeholder={t('settings.edit_profile_name') || 'Enter your full name'}
              placeholderTextColor={colors.textSecondary}
            />
            <View style={styles.editNameBtnRow}>
              <TouchableOpacity
                style={[styles.saveNameBtn, { backgroundColor: colors.primary }]}
                onPress={handleSaveName}
              >
                <Text style={styles.saveNameBtnText}>{t('common.save') || 'Save'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.cancelNameBtn, { backgroundColor: colors.surfaceHighlight }]}
                onPress={() => {
                  setEditName(user?.name || '');
                  setIsEditingName(false);
                }}
              >
                <Text style={[styles.cancelNameBtnText, { color: colors.textSecondary }]}>{t('common.cancel') || 'Cancel'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            style={[styles.editProfileBtn, { backgroundColor: colors.surfaceHighlight }]}
            onPress={() => setIsEditingName(true)}
          >
            <Icon name="edit" size={14} color={colors.primary} style={{ marginRight: 6 }} />
            <Text style={[styles.editProfileBtnText, { color: colors.primary }]}>{t('settings.edit_profile_name') || 'Edit Profile Name'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Dual Mode Card or Upgrade Callout Card */}
      {isShopOwner && onSwitchToShopMode ? (
        <View
          style={[
            styles.upgradeBannerCard,
            {
              backgroundColor: isDark ? colors.surface : '#F0FDF4',
              borderColor: isDark ? colors.border : '#BBF7D0',
              ...shadows.sm,
            },
          ]}
        >
          <View style={styles.upgradeIconRow}>
            <Text style={{ fontSize: 24 }}>🏪</Text>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={[styles.upgradeTitle, { color: isDark ? colors.text : '#166534' }]}>
                Authorized Shop Owner Account
              </Text>
              <Text style={[styles.upgradeSubtitle, { color: isDark ? colors.textSecondary : '#15803D' }]}>
                You have dual-mode access enabled. You can seamlessly switch between Shop Management and your personal Customer purchases without logging out.
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.upgradeBtn, { backgroundColor: '#16A34A' }]}
            onPress={onSwitchToShopMode}
          >
            <Text style={styles.upgradeBtnText}>Switch to Shop Management →</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View
          style={[
            styles.upgradeBannerCard,
            {
              backgroundColor: isDark ? colors.surface : '#FFFBEB',
              borderColor: '#FDE68A',
              ...shadows.sm,
            },
          ]}
        >
          <View style={styles.upgradeIconRow}>
            <Text style={{ fontSize: 24 }}>🏪</Text>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={[styles.upgradeTitle, { color: '#92400E' }]}>Do you run a shop or business?</Text>
              <Text style={[styles.upgradeSubtitle, { color: '#B45309' }]}>
                Upgrade your account to Shop Owner to record customer credit, send payment reminders, and keep digital khata.
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.upgradeBtn, { backgroundColor: colors.primary }]}
            onPress={() => {
              setUpgradeError(null);
              setShowUpgradeModal(true);
            }}
          >
            <Text style={styles.upgradeBtnText}>👑  Upgrade to Shop Owner</Text>
          </TouchableOpacity>
        </View>
      )}
    </>
  );

  // -------------------------------------------------------------
  // 6. SETTINGS TAB
  // -------------------------------------------------------------
  const renderSettingsTab = () => (
    <ScrollView
      style={styles.tabContentScroll}
      contentContainerStyle={[
        styles.tabContentContainer,
        {
          paddingBottom: bottomInset + 88,
          maxWidth: isExpanded ? 760 : '100%',
          alignSelf: 'center',
          width: '100%',
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {renderProfileTab()}
      {/* 1. Theme Settings */}
      <View
        style={[
          styles.settingsGroupCard,
          { backgroundColor: colors.surface, borderColor: colors.border, ...shadows.sm },
        ]}
      >
        <View style={styles.settingsHeaderIconRow}>
          <View style={[styles.sectionIconBadge, { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.15)' : '#FFF0F2' }]}>
            <Icon name="sun" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingsGroupTitle, { color: colors.text }]}>
              {t('customer_portal.appearance_theme') || 'Appearance & Theme'}
            </Text>
            <Text style={[styles.settingsGroupSub, { color: colors.textSecondary }]}>
              {t('settings.app_theme_sub') || 'Choose your visual preference for Hisaab'}
            </Text>
          </View>
        </View>

        <View style={styles.themeToggleRow}>
          {(['light', 'dark', 'system'] as const).map((mode) => {
            const isSelected = themeMode === mode;
            const modeLabel =
              mode === 'light'
                ? t('settings.theme_light') || 'Light'
                : mode === 'dark'
                ? t('settings.theme_dark') || 'Dark'
                : t('settings.theme_system') || 'System Default';
            const iconName = mode === 'light' ? 'sun' : mode === 'dark' ? 'moon' : 'settings';

            return (
              <TouchableOpacity
                key={mode}
                style={[
                  styles.themeModeBtn,
                  {
                    backgroundColor: isSelected ? colors.primary : isDark ? colors.surfaceHighlight : '#F8FAFC',
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                  isSelected && shadows.sm,
                ]}
                onPress={() => setThemeMode(mode)}
                activeOpacity={0.8}
              >
                <Icon
                  name={iconName as any}
                  size={16}
                  color={isSelected ? '#FFFFFF' : colors.textSecondary}
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.themeModeBtnText,
                    {
                      color: isSelected ? '#FFFFFF' : colors.text,
                      fontWeight: isSelected ? '700' : '500',
                      flexShrink: 1,
                      textAlign: 'center',
                    },
                  ]}
                >
                  {modeLabel}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 2. Language Settings */}
      <View
        style={[
          styles.settingsGroupCard,
          { backgroundColor: colors.surface, borderColor: colors.border, ...shadows.sm },
        ]}
      >
        <View style={styles.languageHeaderRow}>
          <View style={[styles.sectionIconBadge, { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.15)' : '#FFF0F2' }]}>
            <Icon name="globe" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingsGroupTitle, { color: colors.text }]}>
              {t('customer_portal.display_language') || 'Display Language'}
            </Text>
            <Text style={[styles.settingsGroupSub, { color: colors.textSecondary }]}>
              {t('settings.language_subtitle') || 'Supports all 22 official Indian languages'}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.languageSelect, { borderColor: colors.border, backgroundColor: isDark ? colors.surfaceHighlight : '#FFFFFF' }]}
            onPress={() => setIsAllLanguagesModalOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('settings.view_all_languages') || 'Choose language'}
          >
            <Text style={[styles.languageSelectText, { color: colors.primary }]}>
              {SUPPORTED_LANGUAGES.find((l: any) => l.code === currentLanguage)?.nativeName || 'English'}
            </Text>
            <Icon name="chevron-right" size={14} color={colors.primary} style={{ transform: [{ rotate: '90deg' }] }} />
          </TouchableOpacity>
        </View>
      </View>

      {/* 3. Account Type & Role Upgrade */}
      <View
        style={[
          styles.settingsGroupCard,
          { backgroundColor: colors.surface, borderColor: colors.border, ...shadows.sm },
        ]}
      >
        <View style={styles.settingsHeaderIconRow}>
          <View style={[styles.sectionIconBadge, { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.15)' : '#FFF0F2' }]}>
            <Icon name="users" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingsGroupTitle, { color: colors.text }]}>
              {t('customer_portal.account_type_permissions') || 'Account Type & Permissions'}
            </Text>
            <Text style={[styles.settingsGroupSub, { color: colors.textSecondary }]}>
              Manage your personal passbook role and business features
            </Text>
          </View>
        </View>

        {/* Current Role Card */}
        <View
          style={[
            styles.currentRoleCard,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#F8FAFC',
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.roleHeaderRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, flex: 1, marginRight: 8 }}>
              <View style={[styles.roleBadge, { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.18)' : '#FFE4E6' }]}>
                <Text style={[styles.roleBadgeText, { color: colors.primary }]}>CUSTOMER</Text>
              </View>
              <Text style={[styles.roleTitleText, { color: colors.text, flexShrink: 1 }]}>Customer Passbook</Text>
            </View>
            <View style={styles.verifiedRow}>
              <Icon name="check-circle" size={14} color={colors.success} style={{ marginRight: 4 }} />
              <Text style={[styles.verifiedText, { color: colors.success }]}>Active</Text>
            </View>
          </View>

          <View style={styles.roleFeaturesList}>
            <View style={styles.roleFeatureItem}>
              <Icon name="check" size={14} color={colors.success} style={{ marginRight: 6 }} />
              <Text style={[styles.roleFeatureText, { color: colors.textSecondary, flex: 1 }]}>
                Track your personal credit balance & receipts across all registered stores
              </Text>
            </View>
            <View style={styles.roleFeatureItem}>
              <Icon name="check" size={14} color={colors.success} style={{ marginRight: 6 }} />
              <Text style={[styles.roleFeatureText, { color: colors.textSecondary, flex: 1 }]}>
                Instant digital transaction passbook & dispute settlement
              </Text>
            </View>
          </View>
        </View>

        {/* Upgrade / Dual Mode Callout */}
        {isShopOwner ? (
          <View
            style={[
              styles.settingsUpgradeRow,
              {
                backgroundColor: isDark ? colors.surfaceSecondary : '#F0FDF4',
                borderColor: isDark ? colors.border : '#BBF7D0',
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
              <View style={[styles.upgradeIconBadge, { backgroundColor: '#DCFCE7' }]}>
                <Icon name="store" size={20} color="#166534" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.settingsUpgradeHeading, { color: isDark ? colors.text : '#166534' }]}>
                  {t('customer_portal.dual_mode_enabled') || 'Dual-Mode Enabled (Shop Owner + Customer)'}
                </Text>
                <Text style={[styles.settingsUpgradeDesc, { color: isDark ? colors.textSecondary : '#15803D' }]}>
                  {t('customer_portal.dual_mode_desc') ||
                    'Your account is authorized as a Shop Owner. You can access both merchant shop management and your personal customer purchases without logging out.'}
                </Text>
              </View>
            </View>
            {onSwitchToShopMode && (
              <TouchableOpacity
                style={[styles.settingsSwitchBtn, { backgroundColor: '#16A34A' }]}
                onPress={onSwitchToShopMode}
                activeOpacity={0.8}
              >
                <Icon name="store" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.settingsSwitchBtnText}>{t('customer_portal.open_shop_khata') || 'Open Shop Khata →'}</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View
            style={[
              styles.settingsUpgradeRow,
              {
                backgroundColor: isDark ? colors.surfaceSecondary : '#FFFBEB',
                borderColor: isDark ? colors.border : '#FDE68A',
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <View style={[styles.upgradeIconBadge, { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.2)' : '#FEF3C7' }]}>
                <Icon name="store" size={20} color={colors.primary} />
              </View>
              <View style={{ flex: 1, minWidth: 140 }}>
                <Text style={[styles.settingsUpgradeHeading, { color: isDark ? colors.text : '#92400E' }]}>
                  {t('customer_portal.upgrade_to_shop_owner') || 'Upgrade to Shop Owner'}
                </Text>
                <Text style={[styles.settingsUpgradeDesc, { color: isDark ? colors.textSecondary : '#B45309' }]}>
                  {t('customer_portal.upgrade_desc') ||
                    'Keep digital khata for customers, record credit/payments, and register your business while retaining your customer passbook.'}
                </Text>
              </View>
            <TouchableOpacity
              style={[styles.settingsUpgradeBtn, { backgroundColor: colors.primary }]}
              onPress={() => {
                setUpgradeError(null);
                setShowUpgradeModal(true);
              }}
              activeOpacity={0.85}
            >
              <Icon name="store" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.settingsUpgradeBtnText}>{t('customer_portal.upgrade_now') || 'Upgrade Now'}</Text>
              <Icon name="chevron-right" size={16} color="#FFFFFF" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* 4. Session & Security */}
      <View
        style={[
          styles.settingsGroupCard,
          { backgroundColor: colors.surface, borderColor: colors.border, ...shadows.sm },
        ]}
      >
        <View style={styles.settingsHeaderIconRow}>
          <View style={[styles.sectionIconBadge, { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.15)' : '#FFF0F2' }]}>
            <Icon name="shield" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingsGroupTitle, { color: colors.text }]}>
              {t('customer_portal.security_sessions') || 'Security & Sessions'}
            </Text>
            <Text style={[styles.settingsGroupSub, { color: colors.textSecondary }]}>
              {t('customer_portal.manage_active_logins') || 'Manage your active Hisaab logins & device sessions'}
            </Text>
          </View>
        </View>

        {/* Device & Session Info Card */}
        <View
          style={[
            styles.deviceInfoCard,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#F8FAFC',
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.deviceInfoRow}>
            <View style={styles.deviceIconCol}>
              <Icon name={Platform.OS === 'web' ? 'globe' : 'phone'} size={18} color={colors.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.deviceTitle, { color: colors.text }]}>
                {Platform.OS === 'web'
                  ? 'Web Browser Client'
                  : Platform.OS === 'android'
                  ? 'Android Mobile Device'
                  : 'iOS Mobile Device'}
              </Text>
              <Text style={[styles.deviceMeta, { color: colors.textSecondary }]}>
                {user?.mobile
                  ? `Linked to ${user.mobile.startsWith('+91') ? user.mobile : '+91 ' + user.mobile}`
                  : 'Verified Phone Session'}
              </Text>
            </View>
            <View style={[styles.sessionStatusBadge, { backgroundColor: '#DCFCE7' }]}>
              <View style={[styles.greenDot, { backgroundColor: '#16A34A' }]} />
              <Text style={[styles.sessionStatusText, { color: '#166534' }]}>Active</Text>
            </View>
          </View>

          <View style={[styles.sessionSecurityDivider, { backgroundColor: colors.border }]} />

          <View style={styles.securityMetaRow}>
            <Icon name="check-circle" size={14} color={colors.success} style={{ marginRight: 6 }} />
            <Text style={[styles.securityMetaText, { color: colors.textSecondary }]}>
              Encrypted session protected by TLS 1.3 & PIN authorization
            </Text>
          </View>
        </View>

        <SecurityLockSection role="CUSTOMER" />

        {/* Logout Button */}
        <TouchableOpacity
          style={[
            styles.logoutBtn,
            {
              backgroundColor: isDark ? 'rgba(220, 38, 38, 0.08)' : '#FFFFFF',
              borderColor: colors.primary,
            },
          ]}
          onPress={() => setIsLogoutModalOpen(true)}
          activeOpacity={0.75}
        >
          <Icon name="logout" size={18} color={colors.danger} style={{ marginRight: 8 }} />
          <Text style={[styles.logoutBtnText, { color: colors.danger, flexShrink: 1, textAlign: 'center' }]}>
            {t('customer_portal.logout_this_device') || 'Log Out of This Device'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* 5. System & Support */}
      <View
        style={[
          styles.settingsGroupCard,
          { backgroundColor: colors.surface, borderColor: colors.border, ...shadows.sm },
        ]}
      >
        <View style={styles.settingsHeaderIconRow}>
          <View style={[styles.sectionIconBadge, { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.15)' : '#FFE4E6' }]}>
            <Icon name="help-circle" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingsGroupTitle, { color: colors.text }]}>System & Support</Text>
            <Text style={[styles.settingsGroupSub, { color: colors.textSecondary }]}>
              Help, feedback, and your existing support tickets
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.supportLinkRow}
          onPress={() => openInApp('/help-support')}
          activeOpacity={0.75}
        >
          <Icon name="help-circle" size={18} color={colors.primary} />
          <Text style={[styles.supportLinkText, { color: colors.text }]}>Help & Support</Text>
          <Icon name="chevron-right" size={16} color={colors.textSecondary} />
        </TouchableOpacity>

        <View style={styles.feedbackActionButtonsRow}>
          <TouchableOpacity
            style={[styles.feedbackPrimaryBtn, { backgroundColor: colors.primary, ...shadows.sm }]}
            onPress={() => {
              setFeedbackInitialTab('FORM');
              setIsFeedbackModalOpen(true);
            }}
            activeOpacity={0.85}
          >
            <Icon name="edit" size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
            <Text style={[styles.feedbackPrimaryBtnText, { flexShrink: 1, textAlign: 'center' }]}>Feedback / Report a Bug</Text>
            <Icon name="chevron-right" size={16} color="#FFFFFF" style={{ marginLeft: 6 }} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.feedbackSecondaryBtn,
              {
                backgroundColor: isDark ? colors.surface : '#FFFFFF',
                borderColor: colors.border,
                ...shadows.sm,
              },
            ]}
            onPress={() => {
              setFeedbackInitialTab('HISTORY');
              setIsFeedbackModalOpen(true);
            }}
            activeOpacity={0.85}
          >
            <Icon name="receipt" size={16} color={colors.primary} style={{ marginRight: 8 }} />
            <Text style={[styles.feedbackSecondaryBtnText, { color: colors.text, flexShrink: 1, textAlign: 'center' }]}>My Tickets</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 6. About Hisaab */}
      <View
        style={[
          styles.settingsGroupCard,
          styles.aboutCard,
          { backgroundColor: colors.surface, borderColor: colors.border, ...shadows.sm },
        ]}
      >
        <Text style={[styles.settingsGroupTitle, { color: colors.text }]}>About Hisaab</Text>
        <Image source={appIcon} style={styles.aboutLogo} accessibilityLabel="Hisaab" />
        <Text style={[styles.aboutName, { color: colors.primary }]}>{APP_CONFIG.name}</Text>
        <Text style={[styles.aboutTagline, { color: colors.textSecondary }]}>{APP_CONFIG.tagline}.</Text>
        <Text style={[styles.aboutVersion, { color: colors.text }]}>Version {appVersion || '1.0.0'}</Text>
        <Text style={[styles.aboutPowered, { color: colors.textSecondary }]}>
          Powered by {APP_CONFIG.organization}
        </Text>
      </View>

      {/* 7. Legal & Policies */}
      <View
        style={[
          styles.settingsGroupCard,
          { backgroundColor: colors.surface, borderColor: colors.border, ...shadows.sm },
        ]}
      >
        <Text style={[styles.settingsGroupTitle, { color: colors.text }]}>Legal & Policies</Text>
        <TouchableOpacity style={styles.supportLinkRow} onPress={() => openInApp('/terms-and-conditions')} activeOpacity={0.75}>
          <Icon name="receipt" size={18} color={colors.primary} />
          <Text style={[styles.supportLinkText, { color: colors.text }]}>Terms & Conditions</Text>
          <Icon name="share" size={16} color={colors.textSecondary} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.supportLinkRow} onPress={() => openInApp('/privacy-policy')} activeOpacity={0.75}>
          <Icon name="shield" size={18} color={colors.primary} />
          <Text style={[styles.supportLinkText, { color: colors.text }]}>Privacy Policy</Text>
          <Icon name="share" size={16} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
    </ScrollView>
  );

  // -------------------------------------------------------------
  // 7. UPGRADE CONFIRMATION MODAL (Available across tabs)
  // -------------------------------------------------------------
  const renderUpgradeModal = () => (
    <Modal
      visible={showUpgradeModal}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isUpgrading) setShowUpgradeModal(false);
      }}
    >
      <View
        style={[
          styles.modalOverlay,
          {
            justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center',
            paddingTop: isKeyboardVisible && isMobile ? insets.top + 20 : 0,
          },
        ]}
      >
        <View
          style={[
            styles.upgradeModalCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              ...shadows.lg,
              maxHeight: isKeyboardVisible && isMobile ? Math.max(height - keyboardHeight - insets.top - 32, 280) : '90%',
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.upgradeModalHeader, { borderBottomColor: colors.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <View
                style={[
                  styles.modalIconBadge,
                  { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.15)' : '#FFF0F2' },
                ]}
              >
                <Icon name="store" size={20} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitleText, { color: colors.text }]}>
                  {t('customer_portal.upgrade_to_shop_owner') || 'Upgrade to Shop Owner'}
                </Text>
                <Text style={[styles.modalSubtitleText, { color: colors.textSecondary }]}>
                  Enable merchant accounting & dual-mode access
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => {
                if (!isUpgrading) setShowUpgradeModal(false);
              }}
              style={styles.modalCloseBtn}
              disabled={isUpgrading}
            >
              <Icon name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBodyScroll} showsVerticalScrollIndicator={false}>
            {/* Account & Data Integrity Notice */}
            <View
              style={[
                styles.noticeBox,
                {
                  backgroundColor: isDark ? colors.surfaceSecondary : '#F0FDF4',
                  borderColor: isDark ? colors.border : '#BBF7D0',
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Icon name="shield" size={15} color="#166534" />
                <Text style={[styles.noticeTitle, { color: isDark ? colors.text : '#166534', marginBottom: 0 }]}>
                  Seamless Role Upgrade Guarantee
                </Text>
              </View>
              <View style={styles.bulletItem}>
                <Text style={[styles.bulletIcon, { color: '#16A34A' }]}>✓</Text>
                <Text style={[styles.bulletText, { color: isDark ? colors.textSecondary : '#15803D' }]}>
                  <Text style={{ fontWeight: '700' }}>No duplicate account:</Text> Mobile number (+91 {user?.mobile}) and login remain unchanged.
                </Text>
              </View>
              <View style={styles.bulletItem}>
                <Text style={[styles.bulletIcon, { color: '#16A34A' }]}>✓</Text>
                <Text style={[styles.bulletText, { color: isDark ? colors.textSecondary : '#15803D' }]}>
                  <Text style={{ fontWeight: '700' }}>History preserved:</Text> All your linked shops, purchases, payments, and passbooks remain 100% intact.
                </Text>
              </View>
              <View style={styles.bulletItem}>
                <Text style={[styles.bulletIcon, { color: '#16A34A' }]}>✓</Text>
                <Text style={[styles.bulletText, { color: isDark ? colors.textSecondary : '#15803D' }]}>
                  <Text style={{ fontWeight: '700' }}>Dual-mode enabled:</Text> Seamlessly toggle between Shop Management and My Purchases anytime.
                </Text>
              </View>
            </View>

            {upgradeError && (
              <View style={{ marginBottom: 12 }}>
                <AlertBanner
                  message={upgradeError}
                  variant="error"
                  onClose={() => setUpgradeError(null)}
                />
              </View>
            )}

            {/* Shop Details */}
            <Text style={[styles.formFieldLabel, { color: colors.text }]}>Shop / Business Name *</Text>
            <TextInput
              style={[
                styles.formInput,
                {
                  color: colors.text,
                  borderColor: colors.border,
                  backgroundColor: colors.surfaceHighlight,
                },
              ]}
              placeholder="e.g. Sharma Provision Store"
              placeholderTextColor={colors.textSecondary}
              value={upgradeStoreName}
              onChangeText={setUpgradeStoreName}
              editable={!isUpgrading}
            />

            <Text style={[styles.formFieldLabel, { color: colors.text, marginTop: 12 }]}>
              Business Category (Optional)
            </Text>
            <TextInput
              style={[
                styles.formInput,
                {
                  color: colors.text,
                  borderColor: colors.border,
                  backgroundColor: colors.surfaceHighlight,
                },
              ]}
              placeholder="e.g. Kirana & Grocery, Electronics, Hardware"
              placeholderTextColor={colors.textSecondary}
              value={upgradeCategory}
              onChangeText={setUpgradeCategory}
              editable={!isUpgrading}
            />
          </ScrollView>

          {/* Modal Actions */}
          <View style={[styles.modalActionsRow, { borderTopColor: colors.border }]}>
            <TouchableOpacity
              style={[styles.cancelModalBtn, { backgroundColor: colors.surfaceHighlight }]}
              onPress={() => setShowUpgradeModal(false)}
              disabled={isUpgrading}
            >
              <Text style={[styles.cancelModalBtnText, { color: colors.textSecondary }]}>
                {t('common.cancel') || 'Cancel'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.confirmModalBtn, { backgroundColor: colors.primary }]}
              onPress={handleUpgrade}
              disabled={isUpgrading}
            >
              {isUpgrading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.confirmModalBtnText}>
                  {t('customer_portal.upgrade_now') || 'Confirm & Upgrade'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );

  // -------------------------------------------------------------
  // 8. ALL LANGUAGES SELECTION MODAL (22 Official Languages)
  // -------------------------------------------------------------
  const renderAllLanguagesModal = () => (
    <Modal
      visible={isAllLanguagesModalOpen}
      transparent
      animationType="fade"
      onRequestClose={() => setIsAllLanguagesModalOpen(false)}
    >
      <View
        style={[
          styles.modalOverlay,
          {
            justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center',
            paddingTop: isKeyboardVisible && isMobile ? insets.top + 20 : 0,
          },
        ]}
      >
        <View
          style={[
            styles.langModalCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              ...shadows.lg,
              maxHeight: isKeyboardVisible && isMobile ? Math.max(height - keyboardHeight - insets.top - 32, 320) : '85%',
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.langModalHeader, { borderBottomColor: colors.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <View style={[styles.modalIconBadge, { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.15)' : '#FFF0F2' }]}>
                <Icon name="globe" size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitleText, { color: colors.text }]}>
                  {t('settings.select_language') || 'Select Language'}
                </Text>
                <Text style={[styles.modalSubtitleText, { color: colors.textSecondary }]}>
                  All 22 Official Indian Languages (Eighth Schedule)
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => setIsAllLanguagesModalOpen(false)}
              style={styles.modalCloseBtn}
            >
              <Icon name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Search Box */}
          <View style={[styles.langSearchBox, { backgroundColor: colors.surfaceHighlight, borderColor: colors.border }]}>
            <Icon name="search" size={16} color={colors.textSecondary} style={{ marginRight: 8 }} />
            <TextInput
              style={[styles.langSearchInput, { color: colors.text }]}
              placeholder={t('common.search') || 'Search language by name or script...'}
              placeholderTextColor={colors.textSecondary}
              value={langSearch}
              onChangeText={setLangSearch}
              autoCorrect={false}
            />
            {langSearch.length > 0 && (
              <TouchableOpacity onPress={() => setLangSearch('')}>
                <Icon name="close" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          {/* Languages List */}
          <ScrollView style={styles.langModalList} showsVerticalScrollIndicator={true}>
            {filteredAllLanguages.map((lang) => {
              const isSelected = currentLanguage === lang.code;
              return (
                <TouchableOpacity
                  key={lang.code}
                  style={[
                    styles.langModalItem,
                    {
                      borderBottomColor: colors.border,
                      backgroundColor: isSelected
                        ? isDark
                          ? 'rgba(200, 16, 46, 0.15)'
                          : '#FFF1F2'
                        : 'transparent',
                    },
                  ]}
                  onPress={() => {
                    setLanguage(lang.code as SupportedLanguageCode);
                    setIsAllLanguagesModalOpen(false);
                  }}
                  activeOpacity={0.7}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.langModalNative,
                        {
                          color: isSelected ? colors.primary : colors.text,
                          fontWeight: isSelected ? '700' : '600',
                        },
                      ]}
                    >
                      {lang.nativeName}
                    </Text>
                    <Text style={[styles.langModalEnglish, { color: isSelected ? colors.primary : colors.textSecondary }]}>
                      {lang.name} • {lang.script}
                    </Text>
                  </View>
                  {isSelected && (
                    <View style={[styles.langCheckBadge, { backgroundColor: colors.primary }]}>
                      <Icon name="check" size={12} color="#FFFFFF" />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
            {filteredAllLanguages.length === 0 && (
              <View style={{ padding: 24, alignItems: 'center' }}>
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                  No languages found matching "{langSearch}"
                </Text>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );

  // -------------------------------------------------------------
  // 9. LOGOUT CONFIRMATION DIALOG
  // -------------------------------------------------------------
  const renderLogoutConfirmModal = () => (
    <ConfirmDialog
      visible={isLogoutModalOpen}
      title={t('auth.logout') || 'Log Out'}
      message={
        t('auth.logout_confirmation') ||
        'Are you sure you want to log out of your Hisaab Customer account on this device? You can log back in anytime using your phone number.'
      }
      confirmText={t('auth.logout') || 'Log Out'}
      cancelText={t('common.cancel') || 'Cancel'}
      severity="danger"
      icon="logout"
      onConfirm={async () => {
        setIsLogoutModalOpen(false);
        await logout();
      }}
      onCancel={() => setIsLogoutModalOpen(false)}
    />
  );

  // -------------------------------------------------------------
  // TAB ROUTING DISPATCHER
  // -------------------------------------------------------------
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {currentTab === 'HOME' && renderHomeTab()}
      {currentTab === 'SHOPS' && (selectedRelId ? renderStatement() : renderShopsTab())}
      {currentTab === 'PENDING' && renderPendingTab()}
      {currentTab === 'HISTORY' && renderHistoryTab()}
      {(currentTab === 'SETTINGS' || currentTab === 'PROFILE') && renderSettingsTab()}

      {renderUpgradeModal()}
      {renderAllLanguagesModal()}
      {renderLogoutConfirmModal()}

      <FeedbackSupportModal
        visible={isFeedbackModalOpen}
        onClose={() => setIsFeedbackModalOpen(false)}
        initialTab={feedbackInitialTab}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  feedbackActionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    marginTop: 14,
  },
  feedbackPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  feedbackPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  feedbackSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  feedbackSecondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  container: {
    flex: 1,
    width: '100%',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
  },
  errorText: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  tabContentScroll: {
    flex: 1,
    width: '100%',
  },
  tabContentContainer: {
    padding: 16,
    gap: 16,
  },
  greetingSection: {
    marginBottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  dashboardWide: {
    width: '100%',
    maxWidth: 920,
    alignSelf: 'center',
  },
  shopArt: { width: 92, height: 64, alignItems: 'center', justifyContent: 'flex-end' },
  shopAwning: { width: 78, height: 14, backgroundColor: '#E11D48', borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  shopBody: { width: 70, height: 36, backgroundColor: '#FEF3C7', borderBottomLeftRadius: 6, borderBottomRightRadius: 6, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-evenly', paddingBottom: 4 },
  shopWindow: { width: 16, height: 16, backgroundColor: '#93C5FD', borderRadius: 3 },
  shopDoor: { width: 14, height: 22, backgroundColor: '#F59E0B', borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  dualModeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  dualModeBannerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 10,
  },
  dualModeIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dualModeBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  dualModeBannerSub: {
    fontSize: 11,
    marginTop: 2,
  },
  dualModeBannerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  dualModeBannerBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  greetingSub: {
    fontSize: 13,
    fontWeight: '500',
  },
  greetingName: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  heroCard: {
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  heroCardLabel: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  heroCardValue: {
    fontSize: 40,
    fontWeight: '900',
    letterSpacing: -1,
    marginVertical: 6,
  },
  heroCardSubtitle: {
    fontSize: 12,
    marginBottom: 16,
  },
  heroActionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  heroActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
  },
  heroActionBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  heroActionBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 8,
  },
  heroActionBtnSecondaryText: {
    fontSize: 14,
    fontWeight: '700',
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  summaryTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  summaryIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTileValue: {
    fontSize: 20,
    fontWeight: '800',
  },
  summaryTileLabel: {
    fontSize: 12,
    marginTop: 2,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  sectionSubtitle: {
    fontSize: 13,
  },
  sectionActionText: {
    fontSize: 13,
    fontWeight: '700',
  },
  clearedCard: {
    padding: 22,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
  },
  clipboardArt: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#ECFDF3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  linkStoreOutline: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  linkStoreOutlineText: {
    fontSize: 13,
    fontWeight: '700',
  },
  clearedIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  clearedTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  clearedSubtitle: {
    fontSize: 13,
    textAlign: 'center',
  },
  shopItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  shopItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  shopItemIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shopItemInfo: {
    flex: 1,
  },
  shopItemName: {
    fontSize: 14,
    fontWeight: '700',
  },
  shopItemCategory: {
    fontSize: 12,
    marginTop: 2,
  },
  shopItemRight: {
    alignItems: 'flex-end',
  },
  shopItemBal: {
    fontSize: 15,
    fontWeight: '800',
  },
  shopItemDueText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  inviteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 8,
    gap: 10,
  },
  inviteIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteBannerContent: {
    flex: 1,
    marginRight: 12,
  },
  inviteBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  inviteBannerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  inviteBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  inviteBannerBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  tabSearchHeader: {
    flexDirection: 'row',
    padding: 16,
    gap: 12,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontSize: 14,
  },
  addShopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 10,
  },
  addShopBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  listContainer: {
    paddingHorizontal: 16,
    gap: 12,
  },
  connectedStoreCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  storeCardTop: {
    flexDirection: 'row',
    padding: 16,
    justifyContent: 'space-between',
  },
  storeCardMeta: {
    flex: 1,
  },
  storeCardName: {
    fontSize: 16,
    fontWeight: '800',
  },
  storeCardCategory: {
    fontSize: 12,
    marginTop: 2,
  },
  storeCardPhone: {
    fontSize: 12,
  },
  storeCardBalanceCol: {
    alignItems: 'flex-end',
    marginLeft: 12,
  },
  storeCardBal: {
    fontSize: 18,
    fontWeight: '900',
  },
  storeStatusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
  },
  storeStatusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  storeCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  storeCardFooterText: {
    fontSize: 12,
  },
  pendingHeroCard: {
    padding: 20,
    borderRadius: 16,
    borderWidth: 1,
  },
  pendingHeroLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  pendingHeroValue: {
    fontSize: 32,
    fontWeight: '900',
    marginVertical: 4,
  },
  pendingHeroDesc: {
    fontSize: 12,
  },
  pendingStoreCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  pendingCardHeader: {
    flexDirection: 'row',
    padding: 16,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pendingCardStoreName: {
    fontSize: 15,
    fontWeight: '700',
  },
  pendingCardPhone: {
    fontSize: 12,
    marginTop: 2,
  },
  pendingCardAmountBadge: {
    alignItems: 'flex-end',
  },
  pendingCardAmount: {
    fontSize: 18,
    fontWeight: '900',
  },
  pendingCardDueLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  pendingCardActions: {
    flexDirection: 'row',
    borderTopWidth: 1,
    padding: 10,
    gap: 8,
  },
  pendingCardBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
  },
  pendingCardBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  historyOverviewCard: {
    marginBottom: 8,
  },
  historyOverviewSub: {
    fontSize: 13,
  },
  historyStoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  historyStoreIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  historyStoreMeta: {
    flex: 1,
  },
  historyStoreName: {
    fontSize: 14,
    fontWeight: '700',
  },
  historyStoreStats: {
    fontSize: 12,
    marginTop: 2,
  },
  profileCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    alignItems: 'stretch',
  },
  profileIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
  },
  profileAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatarText: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
  },
  profileHeaderMeta: {
    flex: 1,
    alignItems: 'flex-start',
  },
  profileName: {
    fontSize: 18,
    fontWeight: '800',
    flexShrink: 1,
  },
  profilePhone: {
    fontSize: 13,
    marginTop: 2,
  },
  profileRoleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 6,
  },
  profileRoleText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  profileDetailsList: {
    width: '100%',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingVertical: 12,
    gap: 10,
    marginVertical: 12,
  },
  profileDetailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailLabel: {
    flex: 1,
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  detailValue: {
    flex: 1,
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    textAlign: 'right',
  },
  editProfileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    minHeight: 48,
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  editProfileBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  editNameForm: {
    width: '100%',
    gap: 8,
  },
  editNameInput: {
    width: '100%',
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  editNameBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  saveNameBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  saveNameBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  cancelNameBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  cancelNameBtnText: {
    fontWeight: '600',
    fontSize: 13,
  },
  upgradeBannerCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
  },
  upgradeIconRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  upgradeTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  upgradeSubtitle: {
    fontSize: 12,
    marginTop: 4,
    lineHeight: 16,
  },
  upgradeBtn: {
    marginTop: 14,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  upgradeBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  upgradeFormCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
  },
  upgradeFormTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  upgradeFormSubtitle: {
    fontSize: 12,
    marginTop: 2,
    marginBottom: 12,
  },
  formFieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  formInput: {
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  upgradeFormActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  confirmUpgradeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  confirmUpgradeBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  cancelUpgradeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  cancelUpgradeBtnText: {
    fontWeight: '600',
    fontSize: 13,
  },
  settingsGroupCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginTop: 12,
  },
  settingsGroupTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  settingsGroupSub: {
    fontSize: 12,
    marginTop: 2,
    marginBottom: 12,
  },
  themeToggleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  themeModeBtn: {
    flexGrow: 1,
    flexBasis: '30%',
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1,
    gap: 6,
  },
  themeModeBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  languageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  languageSelect: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  languageSelectText: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  currentLangBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  currentLangText: {
    fontSize: 11,
    fontWeight: '700',
  },
  langPillsRow: {
    gap: 8,
    paddingVertical: 4,
  },
  langPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  langPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  logoutBtn: {
    flexDirection: 'row',
    minHeight: 52,
    marginTop: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  logoutBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  supportLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    marginTop: 10,
  },
  supportLinkText: { flex: 1, fontSize: 15, fontWeight: '700' },
  aboutCard: { alignItems: 'center' },
  aboutLogo: { width: 64, height: 64, borderRadius: 16, marginTop: 12 },
  aboutName: { marginTop: 10, fontSize: 22, fontWeight: '800' },
  aboutTagline: { marginTop: 4, fontSize: 14, textAlign: 'center' },
  aboutVersion: { marginTop: 8, fontSize: 14, fontWeight: '700' },
  aboutPowered: { marginTop: 4, fontSize: 12, textAlign: 'center' },
  versionInfo: {
    alignItems: 'center',
    marginVertical: 16,
  },
  versionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  versionSub: {
    fontSize: 11,
    marginTop: 2,
  },
  statementHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderBottomWidth: 1,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    gap: 4,
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  statementTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  statementSubtitle: {
    fontSize: 12,
  },
  statementCard: {
    margin: 16,
    padding: 18,
    borderRadius: 14,
    borderWidth: 1,
  },
  statementBalLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  statementBalValue: {
    fontSize: 28,
    fontWeight: '900',
    marginVertical: 4,
  },
  statementBreakdownRow: {
    flexDirection: 'row',
    marginTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
    paddingTop: 10,
  },
  statementBreakdownCol: {
    flex: 1,
  },
  breakdownSubLabel: {
    fontSize: 11,
  },
  breakdownSubVal: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 12,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  txIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  txDetails: {
    flex: 1,
  },
  txDesc: {
    fontSize: 14,
    fontWeight: '600',
  },
  txDate: {
    fontSize: 11,
  },
  txAmountCol: {
    alignItems: 'flex-end',
  },
  txAmount: {
    fontSize: 15,
    fontWeight: '800',
  },
  txStatus: {
    fontSize: 10,
    marginTop: 2,
  },
  emptyState: {
    padding: 24,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyBtn: {
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  emptyBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },

  // Settings Upgrade Row Styles
  settingsUpgradeRow: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  settingsUpgradeHeading: {
    fontSize: 14,
    fontWeight: '800',
  },
  settingsUpgradeDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  settingsUpgradeBtn: {
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsUpgradeBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  settingsSwitchBtn: {
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  settingsSwitchBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },

  // Upgrade Confirmation Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  upgradeModalCard: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  upgradeModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  modalIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitleText: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalSubtitleText: {
    fontSize: 12,
  },
  modalCloseBtn: {
    padding: 6,
    borderRadius: 8,
  },
  modalBodyScroll: {
    padding: 18,
  },
  noticeBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 16,
    gap: 6,
  },
  noticeTitle: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 4,
  },
  bulletItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  bulletIcon: {
    fontSize: 13,
    fontWeight: '900',
    lineHeight: 18,
  },
  bulletText: {
    fontSize: 12,
    lineHeight: 18,
    flex: 1,
  },
  modalActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  cancelModalBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  cancelModalBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  confirmModalBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
  },
  confirmModalBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // Settings Header & Section Icon Badges
  settingsHeaderIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  sectionIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeToggleRowStacked: {
    flexDirection: 'column',
    gap: 8,
  },

  // Language Grid Styles
  expandLangBtn: {
    marginTop: 12,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  expandLangBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  langGridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 10,
  },
  langGridCard: {
    flexBasis: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    minHeight: 52,
  },
  langNativeName: {
    fontSize: 13,
  },
  langEnglishSub: {
    fontSize: 11,
    marginTop: 2,
  },
  langCheckBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allLanguagesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 6,
  },
  allLanguagesBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },

  // Current Role Card Styles
  currentRoleCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  roleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  roleTitleText: {
    fontSize: 14,
    fontWeight: '700',
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  verifiedText: {
    fontSize: 12,
    fontWeight: '700',
  },
  roleFeaturesList: {
    gap: 6,
    paddingTop: 4,
  },
  roleFeatureItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  roleFeatureText: {
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  upgradeIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Device Info & Security Card Styles
  deviceInfoCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 10,
    marginBottom: 12,
  },
  deviceInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  deviceIconCol: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  deviceMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  sessionStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 5,
  },
  greenDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sessionStatusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sessionSecurityDivider: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
    marginVertical: 2,
  },
  securityMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  securityMetaText: {
    fontSize: 11,
    lineHeight: 16,
    flex: 1,
  },

  // All Languages Modal
  langModalCard: {
    width: '100%',
    maxWidth: 480,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  langModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  langSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 10,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
  },
  langSearchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  langModalList: {
    maxHeight: 380,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  langModalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    marginVertical: 1,
  },
  langModalNative: {
    fontSize: 14,
  },
  langModalEnglish: {
    fontSize: 11,
    marginTop: 2,
  },
});
