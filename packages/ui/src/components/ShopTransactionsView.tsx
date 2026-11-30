import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  TextInput,
  RefreshControl,
  Modal,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useKeyboard } from '../hooks/useKeyboard';
import { useLanguage } from '../context/LanguageContext';
import { queryKeys } from '../query/queryKeys';
import {
  fetchCredits,
  fetchPayments,
  fetchShopCustomers,
  reverseCreditEntry,
  reversePayment,
} from '../api/client';
import { Icon } from './primitives/Icon';
import { Badge } from './primitives/Badge';
import { LoadingIndicator } from './primitives/LoadingIndicator';
import { EmptyState } from './primitives/EmptyState';
import { AlertBanner } from './primitives/AlertBanner';
import { EditTransactionModal, EditableTransaction } from './EditTransactionModal';
import { HisaabSearchField } from './design-system/HisaabSearchField';
import { HisaabAmountCard } from './design-system/HisaabAmountCard';
import { HisaabStatusBadge } from './design-system/HisaabStatusBadge';

interface ShopTransactionsViewProps {
  shopId: string;
}

export interface TransactionItem {
  id: string;
  type: 'CREDIT' | 'PAYMENT';
  amountMinor: number;
  date: string;
  desc?: string;
  rawDesc?: string;
  paymentMethod?: string;
  paymentReference?: string;
  status: 'FINALIZED' | 'REVERSED' | string;
  reversalReason?: string;
  reversedAt?: string;
  shopCustomerId: string;
  customerName: string;
  customerPhone?: string;
}

export function ShopTransactionsView({ shopId }: ShopTransactionsViewProps) {
  const queryClient = useQueryClient();
  const { colors, isDark, radius, typography, spacing, shadows } = useTheme();
  const { isDesktop, isTablet, isNarrowScreen, isSmallMobile, insets, isCompact, isMedium, isExpanded } = useResponsive();
  const { isKeyboardVisible } = useKeyboard();
  const { t } = useLanguage();

  // Filters State
  const [filterType, setFilterType] = useState<'ALL' | 'CREDITS' | 'PAYMENTS'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'FINALIZED' | 'REVERSED'>('ALL');
  const [dateFilter, setDateFilter] = useState<'ALL' | 'TODAY' | 'THIS_MONTH'>('ALL');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Modals State
  const [detailTarget, setDetailTarget] = useState<TransactionItem | null>(null);
  const [editTarget, setEditTarget] = useState<EditableTransaction | null>(null);
  const [reversalTarget, setReversalTarget] = useState<{
    id: string;
    type: 'CREDIT' | 'PAYMENT';
    amountMinor: number;
    desc?: string;
    customerName?: string;
  } | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalError, setReversalError] = useState<string | null>(null);

  // 1. Fetch Credits for shop
  const {
    data: creditsData,
    isLoading: creditsLoading,
    refetch: refetchCredits,
    isRefetching: creditsRefetching,
  } = useQuery({
    queryKey: queryKeys.credits(shopId),
    queryFn: async () => {
      const res = await fetchCredits(shopId, { limit: 200 });
      if (!res.success) throw new Error(res.error.message);
      return res.data.items;
    },
    enabled: !!shopId,
  });

  // 2. Fetch Payments for shop
  const {
    data: paymentsData,
    isLoading: paymentsLoading,
    refetch: refetchPayments,
    isRefetching: paymentsRefetching,
  } = useQuery({
    queryKey: queryKeys.payments(shopId),
    queryFn: async () => {
      const res = await fetchPayments(shopId, { limit: 200 });
      if (!res.success) throw new Error(res.error.message);
      return res.data.items;
    },
    enabled: !!shopId,
  });

  // 3. Fetch Customers for shop to map customer names and phone numbers
  const { data: customersData } = useQuery({
    queryKey: queryKeys.shopCustomers(shopId),
    queryFn: async () => {
      const res = await fetchShopCustomers(shopId, { limit: 200 });
      if (!res.success) throw new Error(res.error.message);
      return res.data.items;
    },
    enabled: !!shopId,
  });

  // Customer Map
  const customerMap = useMemo(() => {
    const map = new Map<string, { customerName: string; customerPhone: string }>();
    if (customersData) {
      customersData.forEach((c) => {
        map.set(c.id, {
          customerName: c.customerName,
          customerPhone: c.customerPhone,
        });
      });
    }
    return map;
  }, [customersData]);

  // Reversal Mutation
  const reverseMutation = useMutation({
    mutationFn: async () => {
      if (!reversalTarget) throw new Error('No transaction selected for reversal.');
      if (!reversalReason.trim()) {
        throw new Error('Please provide a reason for the correction or reversal.');
      }

      if (reversalTarget.type === 'CREDIT') {
        const res = await reverseCreditEntry(shopId, reversalTarget.id, reversalReason.trim());
        if (!res.success) throw new Error(res.error.message);
        return res.data;
      } else {
        const res = await reversePayment(shopId, reversalTarget.id, reversalReason.trim());
        if (!res.success) throw new Error(res.error.message);
        return res.data;
      }
    },
    onSuccess: () => {
      setReversalTarget(null);
      setReversalReason('');
      setReversalError(null);
      setDetailTarget(null);
      queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.shopDashboard(shopId) });
      queryClient.invalidateQueries({ queryKey: ['shops', shopId, 'customers'] });
    },
    onError: (err: any) => {
      setReversalError(err.message || 'Failed to process reversal.');
    },
  });

  // Combine and sort ledger
  const allTransactions = useMemo(() => {
    const list: TransactionItem[] = [];

    if (creditsData) {
      creditsData.forEach((c) => {
        const cust = customerMap.get(c.shopCustomerId);
        list.push({
          id: c.id,
          type: 'CREDIT',
          amountMinor: c.amountMinor,
          date: c.effectiveDate,
          desc: c.description || 'Credit Given',
          rawDesc: c.description,
          status: c.status,
          reversalReason: c.reversalReason,
          reversedAt: c.reversedAt,
          shopCustomerId: c.shopCustomerId,
          customerName: cust?.customerName || 'Customer',
          customerPhone: cust?.customerPhone,
        });
      });
    }

    if (paymentsData) {
      paymentsData.forEach((p) => {
        const cust = customerMap.get(p.shopCustomerId);
        list.push({
          id: p.id,
          type: 'PAYMENT',
          amountMinor: p.amountMinor,
          date: p.paymentDate,
          desc: `Payment (${p.paymentMethod || 'CASH'})`,
          rawDesc: p.paymentReference,
          paymentMethod: p.paymentMethod,
          paymentReference: p.paymentReference,
          status: p.status,
          reversalReason: p.reversalReason,
          reversedAt: p.reversedAt,
          shopCustomerId: p.shopCustomerId,
          customerName: cust?.customerName || 'Customer',
          customerPhone: cust?.customerPhone,
        });
      });
    }

    // Sort newest to oldest
    list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return list;
  }, [creditsData, paymentsData, customerMap]);

  // Financial summary metrics (active entries)
  const summary = useMemo(() => {
    let creditTotal = 0;
    let paymentTotal = 0;
    let activeEntries = 0;

    allTransactions.forEach((t) => {
      if (t.status !== 'REVERSED') {
        if (t.type === 'CREDIT') {
          creditTotal += t.amountMinor;
        } else {
          paymentTotal += t.amountMinor;
        }
        activeEntries++;
      }
    });

    return {
      creditRupees: (creditTotal / 100).toFixed(2),
      paymentRupees: (paymentTotal / 100).toFixed(2),
      netRupees: ((creditTotal - paymentTotal) / 100).toFixed(2),
      activeEntries,
      totalCount: allTransactions.length,
    };
  }, [allTransactions]);

  // Filtered transactions
  const filteredTransactions = useMemo(() => {
    let list = allTransactions;

    // Type filter
    if (filterType === 'CREDITS') {
      list = list.filter((t) => t.type === 'CREDIT');
    } else if (filterType === 'PAYMENTS') {
      list = list.filter((t) => t.type === 'PAYMENT');
    }

    // Status filter
    if (statusFilter === 'FINALIZED') {
      list = list.filter((t) => t.status === 'FINALIZED');
    } else if (statusFilter === 'REVERSED') {
      list = list.filter((t) => t.status === 'REVERSED');
    }

    // Date filter
    if (dateFilter === 'TODAY') {
      const todayStr = new Date().toDateString();
      list = list.filter((t) => new Date(t.date).toDateString() === todayStr);
    } else if (dateFilter === 'THIS_MONTH') {
      const now = new Date();
      const currentMonth = now.getMonth();
      const currentYear = now.getFullYear();
      list = list.filter((t) => {
        const d = new Date(t.date);
        return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
      });
    }

    // Customer filter
    if (selectedCustomerId) {
      list = list.filter((t) => t.shopCustomerId === selectedCustomerId);
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((t) => {
        const matchesName = t.customerName.toLowerCase().includes(q);
        const matchesPhone = t.customerPhone?.toLowerCase().includes(q) ?? false;
        const matchesDesc = (t.desc || '').toLowerCase().includes(q);
        const matchesRaw = (t.rawDesc || '').toLowerCase().includes(q);
        const matchesRef = (t.paymentReference || '').toLowerCase().includes(q);
        const matchesMethod = (t.paymentMethod || '').toLowerCase().includes(q);
        const rupees = (t.amountMinor / 100).toString();
        const matchesAmount = rupees.includes(q);
        return (
          matchesName ||
          matchesPhone ||
          matchesDesc ||
          matchesRaw ||
          matchesRef ||
          matchesMethod ||
          matchesAmount
        );
      });
    }

    return list;
  }, [allTransactions, filterType, statusFilter, dateFilter, selectedCustomerId, searchQuery]);

  const isLoading = creditsLoading || paymentsLoading;
  const isRefetching = creditsRefetching || paymentsRefetching;

  const handleRefresh = () => {
    refetchCredits();
    refetchPayments();
  };

  const selectedCustomerName = useMemo(() => {
    if (!selectedCustomerId) return null;
    return customerMap.get(selectedCustomerId)?.customerName || 'Customer';
  }, [selectedCustomerId, customerMap]);

  return (
    <View style={styles.container}>
      {/* STEP 1: PAGE HEADER & SUMMARY */}
      <View style={styles.headerSection}>
        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.pageTitle, { color: colors.text }]}>Transactions</Text>
              <View
                style={[
                  styles.countPill,
                  {
                    backgroundColor: colors.surfaceHighlight,
                    borderColor: colors.border,
                    borderRadius: radius.full,
                  },
                ]}
              >
                <Text style={[styles.countPillText, { color: colors.textSecondary }]}>
                  {filteredTransactions.length}
                </Text>
              </View>
            </View>
            <Text style={[styles.pageSubtitle, { color: colors.textSecondary }]}>
              Immutable financial ledger and payment audit trail
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.refreshButton,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.full,
                ...shadows.sm,
              },
            ]}
            onPress={handleRefresh}
            activeOpacity={0.7}
            disabled={isRefetching}
            accessibilityLabel="Refresh transactions ledger"
          >
            {isRefetching ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Icon name="more" size={16} color={colors.textSecondary} />
            )}
          </TouchableOpacity>
        </View>

        {/* Standardized HisaabAmountCard Summary Grid */}
        <View style={[styles.summaryGrid, isNarrowScreen && styles.summaryGridNarrow]}>
          <HisaabAmountCard
            label={t('transactions.total_credit')}
            amountMinor={Math.round(parseFloat(summary.creditRupees || '0') * 100)}
            variant="credit"
            badgeLabel={t('transactions.credit').toUpperCase()}
            icon="credit"
            style={styles.summaryCard}
          />
          <HisaabAmountCard
            label={t('transactions.total_debit')}
            amountMinor={Math.round(parseFloat(summary.paymentRupees || '0') * 100)}
            variant="payment"
            badgeLabel={t('transactions.debit').toUpperCase()}
            icon="payment"
            style={styles.summaryCard}
          />
          <HisaabAmountCard
            label={t('transactions.net_ledger')}
            amountMinor={Math.round(parseFloat(summary.netRupees || '0') * 100)}
            variant="neutral"
            badgeLabel="Net"
            icon="wallet"
            style={styles.summaryCard}
          />
        </View>
      </View>

      {/* STEP 2: SEARCH - Standardized HisaabSearchField */}
      <View style={styles.searchSection}>
        <HisaabSearchField
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search by customer name, phone, item note, or amount..."
        />
      </View>

      {/* STEP 3: FILTERS */}
      <View style={styles.filtersSection}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterChipsScroll}
        >
          {/* Active Customer Filter Chip (if filtered by customer) */}
          {selectedCustomerId && (
            <TouchableOpacity
              style={[
                styles.filterChipActive,
                {
                  backgroundColor: colors.primary,
                  borderColor: colors.primary,
                  borderRadius: radius.full,
                  flexDirection: 'row',
                  alignItems: 'center',
                },
              ]}
              onPress={() => setSelectedCustomerId(null)}
              activeOpacity={0.8}
            >
              <Text style={styles.filterChipTextActive}>
                👤 {selectedCustomerName}
              </Text>
              <Icon name="close" size={12} color="#FFFFFF" style={{ marginLeft: 6 }} />
            </TouchableOpacity>
          )}

          {/* Type Filter Chips */}
          {(['ALL', 'CREDITS', 'PAYMENTS'] as const).map((tab) => {
            const active = filterType === tab;
            const label =
              tab === 'ALL'
                ? t('transactions.all_activity')
                : tab === 'CREDITS'
                ? t('transactions.filter_credit')
                : t('transactions.filter_debit');
            return (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.filterChip,
                  active
                    ? [
                        styles.filterChipActive,
                        {
                          backgroundColor:
                            tab === 'CREDITS'
                              ? colors.danger
                              : tab === 'PAYMENTS'
                              ? colors.success
                              : colors.primary,
                          borderColor: 'transparent',
                        },
                      ]
                    : [
                        styles.filterChipInactive,
                        {
                          backgroundColor: colors.surfaceElevated,
                          borderColor: colors.border,
                        },
                      ],
                  { borderRadius: radius.full },
                ]}
                onPress={() => setFilterType(tab)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active
                      ? styles.filterChipTextActive
                      : { color: colors.textSecondary },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}

          <View style={[styles.filterDivider, { backgroundColor: colors.border }]} />

          {/* Status Filter Chips */}
          {(['ALL', 'FINALIZED', 'REVERSED'] as const).map((st) => {
            const active = statusFilter === st;
            const label =
              st === 'ALL' ? 'All Status' : st === 'FINALIZED' ? 'Finalized' : 'Reversed';
            return (
              <TouchableOpacity
                key={`status-${st}`}
                style={[
                  styles.filterChip,
                  active
                    ? [
                        styles.filterChipActive,
                        {
                          backgroundColor: colors.surfaceHighlight,
                          borderColor: colors.primary,
                        },
                      ]
                    : [
                        styles.filterChipInactive,
                        {
                          backgroundColor: colors.surfaceElevated,
                          borderColor: colors.border,
                        },
                      ],
                  { borderRadius: radius.full },
                ]}
                onPress={() => setStatusFilter(st)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active
                      ? { color: colors.text, fontWeight: '700' }
                      : { color: colors.textSecondary },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}

          <View style={[styles.filterDivider, { backgroundColor: colors.border }]} />

          {/* Date Filter Chips */}
          {(['ALL', 'TODAY', 'THIS_MONTH'] as const).map((df) => {
            const active = dateFilter === df;
            const label =
              df === 'ALL' ? 'All Time' : df === 'TODAY' ? 'Today' : 'This Month';
            return (
              <TouchableOpacity
                key={`date-${df}`}
                style={[
                  styles.filterChip,
                  active
                    ? [
                        styles.filterChipActive,
                        {
                          backgroundColor: colors.surfaceHighlight,
                          borderColor: colors.primary,
                        },
                      ]
                    : [
                        styles.filterChipInactive,
                        {
                          backgroundColor: colors.surfaceElevated,
                          borderColor: colors.border,
                        },
                      ],
                  { borderRadius: radius.full },
                ]}
                onPress={() => setDateFilter(df)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active
                      ? { color: colors.text, fontWeight: '700' }
                      : { color: colors.textSecondary },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* STEP 4 & STEP 6: TRANSACTION LIST & FINANCIAL VISUALS */}
      {isLoading ? (
        <View style={styles.centerContainer}>
          <LoadingIndicator message="Loading transactions ledger..." />
        </View>
      ) : filteredTransactions.length === 0 ? (
        <View
          style={[
            styles.emptyContainer,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.border,
              borderRadius: radius.xl,
            },
          ]}
        >
          <EmptyState
            icon="receipt"
            title="No transactions found"
            description={
              searchQuery.trim() || filterType !== 'ALL' || statusFilter !== 'ALL' || dateFilter !== 'ALL'
                ? 'Try modifying your search or clearing active filters.'
                : 'Transactions recorded under this store will appear here in chronological order.'
            }
            action={
              (searchQuery.trim() ||
              filterType !== 'ALL' ||
              statusFilter !== 'ALL' ||
              dateFilter !== 'ALL' ||
              selectedCustomerId)
                ? {
                    label: 'Clear All Filters',
                    variant: 'outline',
                    onPress: () => {
                      setSearchQuery('');
                      setFilterType('ALL');
                      setStatusFilter('ALL');
                      setDateFilter('ALL');
                      setSelectedCustomerId(null);
                    },
                  }
                : undefined
            }
          />
        </View>
      ) : (
        <FlatList
          data={filteredTransactions}
          keyExtractor={(item) => `${item.type}-${item.id}`}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 12) + (isCompact ? 90 : 24) },
          ]}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const isCredit = item.type === 'CREDIT';
            const isFinalized = item.status === 'FINALIZED';
            const isReversed = item.status === 'REVERSED';
            const amountFormatted = (item.amountMinor / 100).toFixed(2);

            const txDate = new Date(item.date);
            const dateStr = !isNaN(txDate.getTime())
              ? txDate.toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : item.date;
            const timeStr = !isNaN(txDate.getTime())
              ? txDate.toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true,
                })
              : '';

            const avatarInitial = (item.customerName || 'C').charAt(0).toUpperCase();

            return (
              <TouchableOpacity
                style={[
                  styles.txCard,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: isReversed ? colors.border : colors.border,
                    borderRadius: radius.lg,
                    ...shadows.sm,
                  },
                  isReversed && styles.txCardReversed,
                ]}
                onPress={() => setDetailTarget(item)}
                activeOpacity={0.7}
              >
                {/* Avatar Icon */}
                <View
                  style={[
                    styles.txAvatar,
                    {
                      backgroundColor: isCredit
                        ? colors.dangerLight
                        : colors.successLight,
                      borderRadius: radius.full,
                    },
                  ]}
                >
                  <Icon
                    name={isCredit ? 'credit' : 'payment'}
                    size={18}
                    color={isCredit ? colors.danger : colors.success}
                  />
                </View>

                {/* Transaction Content Details */}
                <View style={styles.txDetails}>
                  <View style={styles.customerRow}>
                    <Text
                      style={[
                        styles.txCustomerName,
                        { color: colors.text },
                        isReversed && styles.strikethrough,
                      ]}
                      numberOfLines={1}
                    >
                      {item.customerName}
                    </Text>

                    {item.customerPhone ? (
                      <Text style={[styles.txCustomerPhone, { color: colors.textSecondary }]}>
                        {item.customerPhone}
                      </Text>
                    ) : null}
                  </View>

                  <Text
                    style={[
                      styles.txDesc,
                      { color: colors.textSecondary },
                      isReversed && styles.strikethrough,
                    ]}
                    numberOfLines={1}
                  >
                    {item.rawDesc || item.desc}
                  </Text>

                  <View style={styles.dateAndTypeRow}>
                    <Text style={[styles.txDateTime, { color: colors.placeholder }]}>
                      {dateStr} {timeStr ? `• ${timeStr}` : ''}
                    </Text>

                    <View
                      style={[
                        styles.typePillSmall,
                        {
                          backgroundColor: isCredit
                            ? colors.dangerLight
                            : colors.successLight,
                          borderRadius: radius.xs,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.typePillSmallText,
                          { color: isCredit ? colors.danger : colors.success },
                        ]}
                      >
                        {isCredit ? 'CREDIT' : 'DEBIT'}
                      </Text>
                    </View>
                  </View>

                  {isReversed && item.reversalReason ? (
                    <View
                      style={[
                        styles.reversalNoteBadge,
                        {
                          backgroundColor: isDark ? colors.dangerLight : '#FFF0F1',
                          borderColor: isDark ? colors.border : '#FCD4D9',
                          borderRadius: radius.xs,
                        },
                      ]}
                    >
                      <Icon name="alert" size={11} color={colors.danger} style={{ marginRight: 4 }} />
                      <Text style={[styles.reversalNote, { color: colors.danger }]} numberOfLines={1}>
                        Reversed: "{item.reversalReason}"
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Amount and Status */}
                <View style={styles.txAmountContainer}>
                  <Text
                    style={[
                      styles.txAmount,
                      { color: isCredit ? colors.danger : colors.success },
                      isReversed && styles.strikethrough,
                    ]}
                  >
                    {isCredit ? `+ ₹${amountFormatted}` : `- ₹${amountFormatted}`}
                  </Text>

                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: isReversed
                          ? colors.dangerLight
                          : isDark
                          ? colors.surfaceSecondary
                          : '#EFF6FF',
                        borderRadius: radius.xs,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        { color: isReversed ? colors.danger : isDark ? colors.text : '#2563EB' },
                      ]}
                    >
                      {item.status}
                    </Text>
                  </View>

                  {/* Quick Action Buttons for Finalized Transactions */}
                  {isFinalized && (
                    <View style={styles.actionBtnRow}>
                      <TouchableOpacity
                        style={[
                          styles.quickActionBtn,
                          {
                            backgroundColor: colors.surfaceHighlight,
                            borderColor: colors.border,
                            borderRadius: radius.sm,
                          },
                        ]}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          setEditTarget({
                            id: item.id,
                            type: item.type,
                            amountMinor: item.amountMinor,
                            date: item.date,
                            desc: item.rawDesc !== undefined ? item.rawDesc : item.desc,
                            customerName: item.customerName,
                            customerPhone: item.customerPhone,
                            paymentMethod: item.paymentMethod,
                            paymentReference: item.paymentReference,
                          });
                        }}
                        activeOpacity={0.7}
                        accessibilityLabel="Edit transaction"
                      >
                        <Icon name="edit" size={12} color={colors.textSecondary} />
                        <Text style={[styles.quickActionBtnText, { color: colors.textSecondary }]}>
                          Edit
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.quickActionBtn,
                          {
                            backgroundColor: colors.dangerLight,
                            borderColor: colors.border,
                            borderRadius: radius.sm,
                          },
                        ]}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          setReversalError(null);
                          setReversalReason('');
                          setReversalTarget({
                            id: item.id,
                            type: item.type,
                            amountMinor: item.amountMinor,
                            desc: item.rawDesc || item.desc,
                            customerName: item.customerName,
                          });
                        }}
                        activeOpacity={0.7}
                        accessibilityLabel="Reverse transaction"
                      >
                        <Text style={[styles.quickActionBtnText, { color: colors.danger }]}>
                          Reverse
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* STEP 5: TRANSACTION DETAILS MODAL */}
      <Modal
        visible={!!detailTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setDetailTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.detailModalCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: isDesktop || isTablet ? 500 : '100%',
              },
            ]}
          >
            {detailTarget && (
              <>
                {/* Modal Header */}
                <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.modalTitle, { color: colors.text }]}>
                      Transaction Details
                    </Text>
                    <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                      Ref #{detailTarget.id.slice(-8).toUpperCase()}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setDetailTarget(null)}
                    style={[
                      styles.closeBtn,
                      { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full },
                    ]}
                    activeOpacity={0.7}
                  >
                    <Icon name="close" size={16} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                <ScrollView style={styles.detailScrollArea}>
                  {/* Hero Amount Display */}
                  <View
                    style={[
                      styles.detailHeroAmountCard,
                      {
                        backgroundColor:
                          detailTarget.type === 'CREDIT'
                            ? colors.dangerLight
                            : colors.successLight,
                        borderColor: colors.border,
                        borderRadius: radius.lg,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.detailHeroType,
                        {
                          color:
                            detailTarget.type === 'CREDIT' ? colors.danger : colors.success,
                        },
                      ]}
                    >
                      {detailTarget.type === 'CREDIT'
                        ? 'Credit Given'
                        : 'Debit Received'}
                    </Text>
                    <Text
                      style={[
                        styles.detailHeroAmount,
                        {
                          color:
                            detailTarget.type === 'CREDIT' ? colors.danger : colors.success,
                        },
                        detailTarget.status === 'REVERSED' && styles.strikethrough,
                      ]}
                    >
                      {detailTarget.type === 'CREDIT' ? '+ ' : '- '}₹
                      {(detailTarget.amountMinor / 100).toFixed(2)}
                    </Text>

                    <View
                      style={[
                        styles.detailStatusBadge,
                        {
                          backgroundColor:
                            detailTarget.status === 'REVERSED'
                              ? colors.dangerLight
                              : isDark
                              ? colors.surfaceSecondary
                              : '#EFF6FF',
                          borderRadius: radius.full,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.detailStatusText,
                          {
                            color:
                              detailTarget.status === 'REVERSED'
                                ? colors.danger
                                : isDark
                                ? colors.text
                                : '#2563EB',
                          },
                        ]}
                      >
                        Status: {detailTarget.status}
                      </Text>
                    </View>
                  </View>

                  {/* Customer Information Card */}
                  <View
                    style={[
                      styles.detailInfoBox,
                      {
                        backgroundColor: colors.surfaceHighlight,
                        borderColor: colors.border,
                        borderRadius: radius.lg,
                      },
                    ]}
                  >
                    <View style={styles.detailCustomerRow}>
                      <View
                        style={[
                          styles.detailAvatarCircle,
                          {
                            backgroundColor: colors.primaryLight,
                            borderRadius: radius.full,
                          },
                        ]}
                      >
                        <Text style={[styles.detailAvatarText, { color: colors.primary }]}>
                          {(detailTarget.customerName || 'C').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.detailCustomerName, { color: colors.text }]}>
                          {detailTarget.customerName}
                        </Text>
                        {detailTarget.customerPhone ? (
                          <Text
                            style={[
                              styles.detailCustomerPhone,
                              { color: colors.textSecondary },
                            ]}
                          >
                            {detailTarget.customerPhone}
                          </Text>
                        ) : null}
                      </View>

                      {/* Quick filter by this customer */}
                      <TouchableOpacity
                        style={[
                          styles.filterCustomerBtn,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            borderRadius: radius.sm,
                          },
                        ]}
                        onPress={() => {
                          setSelectedCustomerId(detailTarget.shopCustomerId);
                          setDetailTarget(null);
                        }}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.filterCustomerBtnText, { color: colors.primary }]}>
                          Filter History
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Breakdown Table */}
                  <View
                    style={[
                      styles.detailTable,
                      {
                        backgroundColor: colors.surfaceHighlight,
                        borderColor: colors.border,
                        borderRadius: radius.lg,
                      },
                    ]}
                  >
                    <View style={styles.detailTableRow}>
                      <Text style={[styles.detailTableLabel, { color: colors.textSecondary }]}>
                        Date & Time
                      </Text>
                      <Text style={[styles.detailTableValue, { color: colors.text }]}>
                        {new Date(detailTarget.date).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </Text>
                    </View>

                    {detailTarget.type === 'PAYMENT' && detailTarget.paymentMethod && (
                      <View style={styles.detailTableRow}>
                        <Text style={[styles.detailTableLabel, { color: colors.textSecondary }]}>
                          Payment Mode
                        </Text>
                        <Text style={[styles.detailTableValue, { color: colors.text }]}>
                          {detailTarget.paymentMethod}
                        </Text>
                      </View>
                    )}

                    {(detailTarget.rawDesc || detailTarget.paymentReference) && (
                      <View style={styles.detailTableRow}>
                        <Text style={[styles.detailTableLabel, { color: colors.textSecondary }]}>
                          Note / Reference
                        </Text>
                        <Text style={[styles.detailTableValue, { color: colors.text }]}>
                          {detailTarget.rawDesc || detailTarget.paymentReference}
                        </Text>
                      </View>
                    )}

                    {detailTarget.status === 'REVERSED' && (
                      <>
                        <View style={styles.detailTableRow}>
                          <Text style={[styles.detailTableLabel, { color: colors.danger }]}>
                            Reversed On
                          </Text>
                          <Text style={[styles.detailTableValue, { color: colors.danger }]}>
                            {detailTarget.reversedAt
                              ? new Date(detailTarget.reversedAt).toLocaleDateString('en-IN')
                              : 'Reversed'}
                          </Text>
                        </View>
                        {detailTarget.reversalReason && (
                          <View style={styles.detailTableRow}>
                            <Text style={[styles.detailTableLabel, { color: colors.danger }]}>
                              Reversal Reason
                            </Text>
                            <Text style={[styles.detailTableValue, { color: colors.danger }]}>
                              "{detailTarget.reversalReason}"
                            </Text>
                          </View>
                        )}
                      </>
                    )}
                  </View>
                </ScrollView>

                {/* Modal Footer Actions */}
                <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
                  {detailTarget.status === 'FINALIZED' ? (
                    <View style={styles.modalActionButtons}>
                      <TouchableOpacity
                        style={[
                          styles.detailActionBtn,
                          {
                            backgroundColor: colors.surfaceHighlight,
                            borderColor: colors.border,
                            borderRadius: radius.md,
                          },
                        ]}
                        onPress={() => {
                          const target = detailTarget;
                          setDetailTarget(null);
                          setEditTarget({
                            id: target.id,
                            type: target.type,
                            amountMinor: target.amountMinor,
                            date: target.date,
                            desc: target.rawDesc !== undefined ? target.rawDesc : target.desc,
                            customerName: target.customerName,
                            customerPhone: target.customerPhone,
                            paymentMethod: target.paymentMethod,
                            paymentReference: target.paymentReference,
                          });
                        }}
                        activeOpacity={0.7}
                      >
                        <Icon name="edit" size={14} color={colors.text} style={{ marginRight: 6 }} />
                        <Text style={[styles.detailActionBtnText, { color: colors.text }]}>
                          Edit
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.detailActionBtn,
                          {
                            backgroundColor: colors.dangerLight,
                            borderColor: colors.border,
                            borderRadius: radius.md,
                          },
                        ]}
                        onPress={() => {
                          const target = detailTarget;
                          setDetailTarget(null);
                          setReversalError(null);
                          setReversalReason('');
                          setReversalTarget({
                            id: target.id,
                            type: target.type,
                            amountMinor: target.amountMinor,
                            desc: target.rawDesc || target.desc,
                            customerName: target.customerName,
                          });
                        }}
                        activeOpacity={0.7}
                      >
                        <Icon name="alert" size={14} color={colors.danger} style={{ marginRight: 6 }} />
                        <Text style={[styles.detailActionBtnText, { color: colors.danger }]}>
                          Reverse Entry
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={[
                        styles.detailCloseFullBtn,
                        {
                          backgroundColor: colors.surfaceHighlight,
                          borderColor: colors.border,
                          borderRadius: radius.md,
                        },
                      ]}
                      onPress={() => setDetailTarget(null)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.detailActionBtnText, { color: colors.textSecondary }]}>
                        Close
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* STEP 5: EDIT TRANSACTION MODAL */}
      <EditTransactionModal
        visible={!!editTarget}
        shopId={shopId}
        transaction={editTarget}
        onClose={() => setEditTarget(null)}
      />

      {/* STEP 5: FINANCIAL REVERSAL CONFIRMATION MODAL */}
      <Modal visible={!!reversalTarget} transparent animationType="slide">
        <KeyboardAvoidingView
          style={[
            styles.modalOverlay,
            {
              justifyContent: isKeyboardVisible && (isSmallMobile || isNarrowScreen) ? 'flex-start' : 'center',
              paddingTop: isKeyboardVisible && (isSmallMobile || isNarrowScreen) ? insets.top + 20 : 0,
            },
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              styles.reversalModalContent,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: isDesktop || isTablet ? 480 : '100%',
              },
            ]}
          >
            <View style={styles.reversalHeaderRow}>
              <View
                style={[
                  styles.reversalIconCircle,
                  { backgroundColor: colors.dangerLight },
                ]}
              >
                <Icon name="alert" size={20} color={colors.danger} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.reversalTitle, { color: colors.text }]}>
                  Permanent Entry Reversal
                </Text>
                <Text style={[styles.reversalSub, { color: colors.textSecondary }]}>
                  Irreversible ledger adjustment with immutable audit trail
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.reversalSummaryCard,
                {
                  backgroundColor: colors.surfaceHighlight,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                },
              ]}
            >
              <Text style={[styles.reversalSummaryText, { color: colors.textSecondary }]}>
                Reversing{' '}
                <Text style={{ fontWeight: '700', color: colors.text }}>
                  {reversalTarget?.customerName || 'Customer'}
                </Text>
                's {reversalTarget?.type === 'CREDIT' ? 'credit' : 'payment'} entry of{' '}
                <Text style={{ fontWeight: '800', color: colors.danger }}>
                  ₹{reversalTarget ? (reversalTarget.amountMinor / 100).toFixed(2) : '0.00'}
                </Text>
              </Text>
            </View>

            {reversalError ? (
              <AlertBanner
                variant="error"
                message={reversalError}
                style={{ marginBottom: spacing[12] }}
              />
            ) : null}

            <Text style={[styles.reversalInputLabel, { color: colors.textSecondary }]}>
              Reason for Reversal / Correction *
            </Text>
            <TextInput
              style={[
                styles.reversalInput,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  color: colors.text,
                },
              ]}
              placeholder="e.g. Wrong amount entered, customer returned goods"
              placeholderTextColor={colors.placeholder}
              value={reversalReason}
              onChangeText={setReversalReason}
              multiline
              numberOfLines={2}
            />

            <View style={styles.reversalActions}>
              <TouchableOpacity
                style={[
                  styles.reversalCancelBtn,
                  {
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    backgroundColor: colors.surfaceHighlight,
                  },
                ]}
                onPress={() => setReversalTarget(null)}
                disabled={reverseMutation.isPending}
                activeOpacity={0.7}
              >
                <Text style={[styles.reversalCancelBtnText, { color: colors.textSecondary }]}>
                  Cancel
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.reversalConfirmBtn,
                  {
                    backgroundColor: colors.danger,
                    borderRadius: radius.md,
                  },
                ]}
                onPress={() => reverseMutation.mutate()}
                disabled={reverseMutation.isPending}
                activeOpacity={0.8}
              >
                {reverseMutation.isPending ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.reversalConfirmBtnText}>Confirm Reversal</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    fontWeight: '600',
  },
  // Header Section
  headerSection: {
    marginBottom: 14,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  pageSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  refreshButton: {
    width: 36,
    height: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  summaryGridNarrow: {
    flexDirection: 'column',
    gap: 8,
  },
  summaryCard: {
    flex: 1,
    minWidth: 0,
    padding: 10,
    borderWidth: 1,
  },
  summaryCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 4,
  },
  summaryIconBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCardLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  summaryCardAmount: {
    fontSize: 14,
    fontWeight: '800',
  },
  // Search Section
  searchSection: {
    marginBottom: 10,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    height: 44,
  },
  clearSearchBtn: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Filters Section
  filtersSection: {
    marginBottom: 12,
  },
  filterChipsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  filterChipActive: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  filterChipInactive: {},
  filterChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 11,
  },
  filterDivider: {
    width: 1,
    height: 18,
    marginHorizontal: 4,
  },
  // Empty State
  emptyContainer: {
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    marginTop: 10,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
    maxWidth: 320,
  },
  resetFiltersBtn: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
  },
  resetFiltersBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  // List & Cards
  listContent: {
    paddingBottom: 80,
  },
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 12,
  },
  txCardReversed: {
    opacity: 0.65,
  },
  txAvatar: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txDetails: {
    flex: 1,
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  txCustomerName: {
    fontSize: 13,
    fontWeight: '700',
    maxWidth: 160,
  },
  txCustomerPhone: {
    fontSize: 11,
  },
  txDesc: {
    fontSize: 12,
    marginBottom: 3,
  },
  dateAndTypeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  txDateTime: {
    fontSize: 11,
  },
  typePillSmall: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  typePillSmallText: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  reversalNoteBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  reversalNote: {
    fontSize: 10,
    fontWeight: '600',
  },
  strikethrough: {
    textDecorationLine: 'line-through',
  },
  txAmountContainer: {
    alignItems: 'flex-end',
  },
  txAmount: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  statusPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 3,
  },
  statusPillText: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  actionBtnRow: {
    flexDirection: 'row',
    gap: 5,
    marginTop: 6,
  },
  quickActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1,
    gap: 3,
  },
  quickActionBtnText: {
    fontSize: 10,
    fontWeight: '700',
  },
  // Transaction Details Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  detailModalCard: {
    width: '100%',
    maxHeight: '90%',
    borderWidth: 1,
    padding: 20,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  modalSubtitle: {
    fontSize: 11,
    marginTop: 2,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  closeBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailScrollArea: {
    maxHeight: 440,
    marginVertical: 12,
  },
  detailHeroAmountCard: {
    alignItems: 'center',
    padding: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  detailHeroType: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  detailHeroAmount: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  detailStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  detailStatusText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  detailInfoBox: {
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
  },
  detailCustomerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  detailAvatarCircle: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailAvatarText: {
    fontSize: 16,
    fontWeight: '800',
  },
  detailCustomerName: {
    fontSize: 14,
    fontWeight: '700',
  },
  detailCustomerPhone: {
    fontSize: 11,
    marginTop: 1,
  },
  filterCustomerBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
  },
  filterCustomerBtnText: {
    fontSize: 10,
    fontWeight: '700',
  },
  detailTable: {
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  detailTableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detailTableLabel: {
    fontSize: 12,
  },
  detailTableValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalFooter: {
    paddingTop: 12,
    borderTopWidth: 1,
  },
  modalActionButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  detailActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderWidth: 1,
  },
  detailActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  detailCloseFullBtn: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 10,
    borderWidth: 1,
  },
  // Reversal Modal
  reversalModalContent: {
    width: '100%',
    borderWidth: 1,
    padding: 20,
  },
  reversalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 14,
  },
  reversalIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reversalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  reversalSub: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  reversalSummaryCard: {
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
  },
  reversalSummaryText: {
    fontSize: 13,
    lineHeight: 18,
  },
  reversalErrorBox: {
    padding: 10,
    borderWidth: 1,
    marginBottom: 10,
  },
  reversalErrorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  reversalInputLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  reversalInput: {
    borderWidth: 1,
    padding: 10,
    fontSize: 13,
    minHeight: 56,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  reversalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  reversalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reversalCancelBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  reversalConfirmBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reversalConfirmBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});
