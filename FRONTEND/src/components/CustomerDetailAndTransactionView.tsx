import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Modal,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../contexts/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useKeyboard } from '../hooks/useKeyboard';
import { useLanguage } from '../contexts/LanguageContext';
import { queryKeys } from '../query/queryKeys';
import {
  fetchShopCustomerDetails,
  fetchCredits,
  fetchPayments,
  recordCreditEntry,
  recordPayment,
  createShopInvitation,
} from '../api/client';
import { Icon } from './primitives/Icon';
import { LoadingIndicator } from './primitives/LoadingIndicator';
import { EmptyState } from './primitives/EmptyState';
import { EditTransactionModal, EditableTransaction } from './EditTransactionModal';
import { HisaabAmountCard } from './design-system/HisaabAmountCard';
import { HisaabPrimaryButton } from './design-system/HisaabPrimaryButton';
import { HisaabSecondaryButton } from './design-system/HisaabSecondaryButton';
import { HisaabStatusBadge } from './design-system/HisaabStatusBadge';
import { HisaabSectionHeader } from './design-system/HisaabSectionHeader';

interface CustomerDetailAndTransactionViewProps {
  shopId: string;
  shopCustomerId: string;
  onBack: () => void;
}

export function CustomerDetailAndTransactionView({
  shopId,
  shopCustomerId,
  onBack,
}: CustomerDetailAndTransactionViewProps) {
  const queryClient = useQueryClient();
  const { colors, isDark, radius, typography, spacing, shadows } = useTheme();
  const { isDesktop, isTablet, isMobile, isNarrowScreen, isCompact, insets, height } = useResponsive();
  const { isKeyboardVisible, keyboardHeight } = useKeyboard();
  const { t } = useLanguage();

  // Active filter tab: 'ALL' | 'CREDITS' | 'PAYMENTS'
  const [filterTab, setFilterTab] = useState<'ALL' | 'CREDITS' | 'PAYMENTS'>('ALL');

  // Modals
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [inviteResult, setInviteResult] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<EditableTransaction | null>(null);

  // Form states
  const [creditAmount, setCreditAmount] = useState('');
  const [creditDesc, setCreditDesc] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER'>('CASH');
  const [paymentRef, setPaymentRef] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // 1. Customer details & balance
  const {
    data: customerData,
    isLoading: customerLoading,
    error: customerError,
    refetch: refetchCustomer,
  } = useQuery({
    queryKey: queryKeys.customerDetails(shopId, shopCustomerId),
    queryFn: async () => {
      const res = await fetchShopCustomerDetails(shopId, shopCustomerId);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: !!shopId && !!shopCustomerId,
  });

  // 2. Credits query
  const {
    data: creditsData,
    isLoading: creditsLoading,
    refetch: refetchCredits,
  } = useQuery({
    queryKey: queryKeys.credits(shopId, shopCustomerId),
    queryFn: async () => {
      const res = await fetchCredits(shopId, { shopCustomerId, limit: 100 });
      if (!res.success) throw new Error(res.error.message);
      return res.data.items;
    },
    enabled: !!shopId && !!shopCustomerId,
  });

  // 3. Payments query
  const {
    data: paymentsData,
    isLoading: paymentsLoading,
    refetch: refetchPayments,
  } = useQuery({
    queryKey: queryKeys.payments(shopId, shopCustomerId),
    queryFn: async () => {
      const res = await fetchPayments(shopId, { shopCustomerId, limit: 100 });
      if (!res.success) throw new Error(res.error.message);
      return res.data.items;
    },
    enabled: !!shopId && !!shopCustomerId,
  });

  // Credit Mutation
  const creditMutation = useMutation({
    mutationFn: async () => {
      const rupees = parseFloat(creditAmount);
      if (isNaN(rupees) || rupees <= 0) {
        throw new Error('Please enter a valid credit amount greater than zero.');
      }
      const amountMinor = Math.round(rupees * 100);
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `credit-${Date.now()}-${Math.random()}`;

      const res = await recordCreditEntry(shopId, {
        shopCustomerId,
        amountMinor,
        currency: 'INR',
        description: creditDesc.trim() || undefined,
        idempotencyKey,
      });

      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      setShowCreditModal(false);
      setCreditAmount('');
      setCreditDesc('');
      setFormError(null);
      // Synchronize all financial queries
      queryClient.invalidateQueries({ queryKey: queryKeys.customerDetails(shopId, shopCustomerId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId, shopCustomerId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId, shopCustomerId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId) });
      queryClient.invalidateQueries({ queryKey: ['shops', shopId, 'customers'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.shopDashboard(shopId) });
    },
    onError: (err: any) => {
      setFormError(err.message || 'Failed to record credit entry.');
    },
  });

  // Payment Mutation
  const paymentMutation = useMutation({
    mutationFn: async () => {
      const rupees = parseFloat(paymentAmount);
      if (isNaN(rupees) || rupees <= 0) {
        throw new Error('Please enter a valid payment amount greater than zero.');
      }
      const amountMinor = Math.round(rupees * 100);
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `pay-${Date.now()}-${Math.random()}`;

      const res = await recordPayment(shopId, {
        shopCustomerId,
        amountMinor,
        currency: 'INR',
        paymentMethod,
        paymentReference: paymentRef.trim() || undefined,
        idempotencyKey,
      });

      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      setShowPaymentModal(false);
      setPaymentAmount('');
      setPaymentRef('');
      setPaymentMethod('CASH');
      setFormError(null);
      // Synchronize all financial queries
      queryClient.invalidateQueries({ queryKey: queryKeys.customerDetails(shopId, shopCustomerId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId, shopCustomerId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId, shopCustomerId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId) });
      queryClient.invalidateQueries({ queryKey: ['shops', shopId, 'customers'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.shopDashboard(shopId) });
    },
    onError: (err: any) => {
      setFormError(err.message || 'Failed to record payment.');
    },
  });

  // Invitation Mutation
  const inviteMutation = useMutation({
    mutationFn: async () => {
      const res = await createShopInvitation(shopId, shopCustomerId, 7);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      setInviteResult(data.token);
      queryClient.invalidateQueries({ queryKey: queryKeys.customerDetails(shopId, shopCustomerId) });
    },
    onError: (err: any) => {
      setFormError(err.message || 'Failed to create invitation.');
    },
  });

  const customer = customerData;
  const rawCustomer = customer as any;
  const balance = rawCustomer?.balance;

  // Combine & sort transactions for the unified ledger
  const combinedTransactions = useMemo(() => {
    const list: Array<{
      id: string;
      type: 'CREDIT' | 'PAYMENT';
      amountMinor: number;
      date: string;
      desc?: string;
      rawDesc?: string;
      paymentMethod?: string;
      paymentReference?: string;
      status: string;
      reversalReason?: string;
    }> = [];

    if (creditsData) {
      creditsData.forEach((c) => {
        list.push({
          id: c.id || (c as any)._id,
          type: 'CREDIT',
          amountMinor: c.amountMinor,
          date: c.effectiveDate || (c as any).createdAt || new Date().toISOString(),
          desc: c.description || 'Credit Given',
          rawDesc: c.description,
          status: c.status,
          reversalReason: c.reversalReason,
        });
      });
    }

    if (paymentsData) {
      paymentsData.forEach((p) => {
        list.push({
          id: p.id || (p as any)._id,
          type: 'PAYMENT',
          amountMinor: p.amountMinor,
          date: p.paymentDate || (p as any).createdAt || new Date().toISOString(),
          desc: `Payment (${p.paymentMethod || 'CASH'})`,
          rawDesc: p.paymentReference,
          paymentMethod: p.paymentMethod,
          paymentReference: p.paymentReference,
          status: p.status,
          reversalReason: p.reversalReason,
        });
      });
    }

    list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    if (filterTab === 'CREDITS') return list.filter((t) => t.type === 'CREDIT');
    if (filterTab === 'PAYMENTS') return list.filter((t) => t.type === 'PAYMENT');
    return list;
  }, [creditsData, paymentsData, filterTab]);

  // STEP 5: Loading State
  if (customerLoading) {
    return (
      <LoadingIndicator
        fullScreen
        message="Fetching customer statement..."
      />
    );
  }

  // STEP 5: Error State
  if (customerError || !customer) {
    return (
      <View style={styles.centerContainer}>
        <View
          style={[
            styles.errorCircle,
            { backgroundColor: colors.dangerLight },
          ]}
        >
          <Icon name="alert" size={28} color={colors.danger} />
        </View>
        <Text style={[styles.errorTitle, { color: colors.text }]}>Unable to load profile</Text>
        <Text style={[styles.errorSub, { color: colors.textSecondary }]}>
          {customerError?.message || 'Customer profile not found or could not be retrieved.'}
        </Text>
        <View style={styles.errorActionsRow}>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: colors.primary, borderRadius: radius.md }]}
            onPress={() => refetchCustomer()}
            activeOpacity={0.8}
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.backToCustBtn,
              {
                backgroundColor: colors.surfaceHighlight,
                borderColor: colors.border,
                borderRadius: radius.md,
              },
            ]}
            onPress={onBack}
            activeOpacity={0.7}
          >
            <Text style={[styles.backToCustBtnText, { color: colors.text }]}>Back to Customers</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // STEP 2: FINANCIAL SUMMARY AMOUNTS (Preserve existing live API data)
  const outstandingRupees =
    balance?.outstandingBalanceRupees !== undefined
      ? balance.outstandingBalanceRupees.toFixed(2)
      : balance?.outstandingBalanceMinor !== undefined
      ? (balance.outstandingBalanceMinor / 100).toFixed(2)
      : customer.outstandingBalanceRupees !== undefined
      ? customer.outstandingBalanceRupees.toFixed(2)
      : customer.outstandingBalanceMinor !== undefined
      ? (customer.outstandingBalanceMinor / 100).toFixed(2)
      : '0.00';

  const totalCreditRupees =
    balance?.totalCreditRupees !== undefined
      ? balance.totalCreditRupees.toFixed(2)
      : balance?.totalCreditMinor !== undefined
      ? (balance.totalCreditMinor / 100).toFixed(2)
      : customer.totalCreditRupees !== undefined
      ? customer.totalCreditRupees.toFixed(2)
      : customer.totalCreditMinor !== undefined
      ? (customer.totalCreditMinor / 100).toFixed(2)
      : '0.00';

  const totalPaidRupees =
    balance?.totalPaidRupees !== undefined
      ? balance.totalPaidRupees.toFixed(2)
      : balance?.totalPaidMinor !== undefined
      ? (balance.totalPaidMinor / 100).toFixed(2)
      : customer.totalPaidRupees !== undefined
      ? customer.totalPaidRupees.toFixed(2)
      : customer.totalPaidMinor !== undefined
      ? (customer.totalPaidMinor / 100).toFixed(2)
      : '0.00';

  const customerInitial = (customer.customerName || 'C').charAt(0).toUpperCase();

  return (
    <View style={styles.container}>
      <FlatList
        data={combinedTransactions}
        keyExtractor={(item) => `${item.type}-${item.id}`}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, 12) + (isCompact ? 90 : 24) },
        ]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.headerComponent}>
            {/* Top Navigation Row: Back Button */}
            <View style={styles.navRow}>
              <TouchableOpacity
                style={[
                  styles.backButton,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    borderRadius: radius.full,
                    ...shadows.sm,
                  },
                ]}
                onPress={onBack}
                activeOpacity={0.7}
                accessibilityLabel="Back to Customers list"
              >
                <Icon name="chevron-left" size={16} color={colors.primary} />
                <Text style={[styles.backButtonText, { color: colors.primary }]}>Customers</Text>
              </TouchableOpacity>

              <Text style={[styles.navTitle, { color: colors.textSecondary }]}>
                Customer Statement
              </Text>
            </View>

            {/* STEP 1: CUSTOMER PROFILE HEADER CARD */}
            <View
              style={[
                styles.profileCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                  ...shadows.sm,
                },
              ]}
            >
              <View style={styles.profileMainRow}>
                {/* Customer Avatar */}
                <View
                  style={[
                    styles.avatarCircle,
                    {
                      backgroundColor: colors.primaryLight,
                      borderColor: colors.border,
                      borderRadius: radius.full,
                    },
                  ]}
                >
                  <Text style={[styles.avatarText, { color: colors.primary }]}>
                    {customerInitial}
                  </Text>
                </View>

                {/* Customer Details */}
                <View style={{ flex: 1 }}>
                  <Text style={[styles.customerName, { color: colors.text }]} numberOfLines={1}>
                    {customer.customerName}
                  </Text>

                  <View style={styles.phoneBadgeRow}>
                    <Icon name="phone" size={12} color={colors.textSecondary} style={{ marginRight: 4 }} />
                    <Text style={[styles.customerPhone, { color: colors.textSecondary }]}>
                      {customer.displayPhone || customer.customerPhone}
                    </Text>
                  </View>

                  {customer.address ? (
                    <View style={styles.metaRow}>
                      <Icon name="store" size={11} color={colors.textSecondary} style={{ marginRight: 4 }} />
                      <Text style={[styles.metaText, { color: colors.textSecondary }]} numberOfLines={1}>
                        {customer.address}
                      </Text>
                    </View>
                  ) : null}

                  {customer.notes ? (
                    <View style={styles.metaRow}>
                      <Icon name="info" size={11} color={colors.textSecondary} style={{ marginRight: 4 }} />
                      <Text style={[styles.metaText, { color: colors.textSecondary }]} numberOfLines={1}>
                        {customer.notes}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Customer Status Badge */}
                <View
                  style={[
                    styles.linkingBadge,
                    {
                      backgroundColor:
                        customer.invitationStatus === 'REGISTERED'
                          ? colors.successLight
                          : colors.warningLight,
                      borderRadius: radius.full,
                    },
                  ]}
                >
                  <Icon
                    name={customer.invitationStatus === 'REGISTERED' ? 'check' : 'users'}
                    size={11}
                    color={
                      customer.invitationStatus === 'REGISTERED'
                        ? colors.success
                        : colors.warning
                    }
                    style={{ marginRight: 4 }}
                  />
                  <Text
                    style={[
                      styles.linkingBadgeText,
                      {
                        color:
                          customer.invitationStatus === 'REGISTERED'
                            ? colors.success
                            : colors.warning,
                      },
                    ]}
                  >
                    {customer.invitationStatus === 'REGISTERED' ? 'App Linked' : 'Provisional'}
                  </Text>
                </View>
              </View>

              {/* STEP 2: FINANCIAL SUMMARY CARDS - Standardized HisaabAmountCard */}
              <View style={[styles.financialCardsGrid, isNarrowScreen && styles.financialCardsGridNarrow]}>
                <HisaabAmountCard
                  label={t('transactions.total_credit')}
                  amountMinor={Math.round(parseFloat(totalCreditRupees || '0') * 100)}
                  variant="credit"
                  badgeLabel={t('transactions.credit').toUpperCase()}
                  icon="credit"
                  style={styles.financeCard}
                />
                <HisaabAmountCard
                  label={t('dashboard.payments_received')}
                  amountMinor={Math.round(parseFloat(totalPaidRupees || '0') * 100)}
                  variant="payment"
                  badgeLabel={t('transactions.debit').toUpperCase()}
                  icon="payment"
                  style={styles.financeCard}
                />
                <HisaabAmountCard
                  label={t('customers.outstanding_balance')}
                  amountMinor={Math.round(parseFloat(outstandingRupees || '0') * 100)}
                  variant="outstanding"
                  badgeLabel="Balance"
                  icon="wallet"
                  style={styles.financeCard}
                />
              </View>

              {/* STEP 4: QUICK ACTIONS (Add Credit & Add Debit) */}
              <View style={[styles.actionRow, isNarrowScreen && styles.actionRowNarrow]}>
                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: colors.danger,
                      borderRadius: radius.md,
                      ...shadows.sm,
                    },
                  ]}
                  onPress={() => {
                    setFormError(null);
                    setShowCreditModal(true);
                  }}
                  activeOpacity={0.8}
                >
                  <Icon name="credit" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.actionBtnText}>{t('transactions.add_credit')}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: colors.success,
                      borderRadius: radius.md,
                      ...shadows.sm,
                    },
                  ]}
                  onPress={() => {
                    setFormError(null);
                    setShowPaymentModal(true);
                  }}
                  activeOpacity={0.8}
                >
                  <Icon name="payment" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.actionBtnText}>{t('transactions.add_debit')}</Text>
                </TouchableOpacity>
              </View>

              {/* Customer App Linking / Invitation Section */}
              <View
                style={[
                  styles.invitationSection,
                  { borderTopColor: colors.border },
                ]}
              >
                <View style={styles.invitationRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.invitationTitle, { color: colors.text }]}>
                      Hisaab Customer App
                    </Text>
                    <Text style={[styles.invitationSubtitle, { color: colors.textSecondary }]}>
                      {customer.invitationStatus === 'REGISTERED'
                        ? 'Customer views live statement on their mobile phone.'
                        : 'Invite customer to view balance and transaction receipts.'}
                    </Text>
                  </View>

                  {customer.invitationStatus !== 'REGISTERED' && (
                    <TouchableOpacity
                      style={[
                        styles.inviteBtn,
                        {
                          backgroundColor: colors.surfaceHighlight,
                          borderColor: colors.border,
                          borderRadius: radius.md,
                        },
                      ]}
                      onPress={() => inviteMutation.mutate()}
                      disabled={inviteMutation.isPending}
                      activeOpacity={0.7}
                    >
                      {inviteMutation.isPending ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <Icon name="share" size={12} color={colors.primary} />
                          <Text style={[styles.inviteBtnText, { color: colors.primary }]}>
                            {inviteResult ? 'Regenerate' : 'Send Invite'}
                          </Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  )}
                </View>

                {inviteResult && (
                  <View
                    style={[
                      styles.inviteCodeBox,
                      {
                        backgroundColor: isDark ? '#0C241B' : '#F0FDF6',
                        borderColor: isDark ? '#164E3A' : '#C4F0D7',
                        borderRadius: radius.md,
                      },
                    ]}
                  >
                    <Text style={[styles.inviteCodeLabel, { color: colors.success }]}>
                      Active Invite Token (Share with customer):
                    </Text>
                    <Text
                      style={[styles.inviteCodeValue, { color: colors.success }]}
                      selectable
                    >
                      {inviteResult}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* STEP 3: TRANSACTION HISTORY FILTER TABS */}
            <View style={styles.historySectionHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.historyTitle, { color: colors.text }]}>
                  Transaction History
                </Text>
                <View
                  style={[
                    styles.historyCountBadge,
                    {
                      backgroundColor: colors.surfaceHighlight,
                      borderColor: colors.border,
                      borderRadius: radius.full,
                    },
                  ]}
                >
                  <Text style={[styles.historyCountText, { color: colors.textSecondary }]}>
                    {combinedTransactions.length}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.tabBar,
                  {
                    backgroundColor: colors.surfaceHighlight,
                    borderColor: colors.border,
                    borderRadius: radius.full,
                  },
                ]}
              >
                {(['ALL', 'CREDITS', 'PAYMENTS'] as const).map((tab) => {
                  const active = filterTab === tab;
                  return (
                    <TouchableOpacity
                      key={tab}
                      style={[
                        styles.tabItem,
                        active && [
                          styles.tabItemActive,
                          {
                            backgroundColor: colors.surfaceElevated,
                            ...shadows.sm,
                          },
                        ],
                        { borderRadius: radius.full },
                      ]}
                      onPress={() => setFilterTab(tab)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.tabText,
                          { color: active ? colors.primary : colors.textSecondary },
                          active && styles.tabTextActive,
                        ]}
                      >
                        {tab === 'ALL' ? t('common.all') : tab === 'CREDITS' ? t('transactions.credit') : t('transactions.debit')}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          creditsLoading || paymentsLoading ? (
            <LoadingIndicator message="Loading transactions ledger..." />
          ) : (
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
                title={
                  filterTab === 'PAYMENTS'
                    ? 'No debit entries yet'
                    : filterTab === 'CREDITS'
                    ? 'No credit entries yet'
                    : 'No transaction history yet'
                }
                description={
                  filterTab === 'PAYMENTS'
                    ? 'Tap "Add Debit" above to record a payment in this customer ledger.'
                    : filterTab === 'CREDITS'
                    ? 'Tap "Add Credit" above to record credit in this customer ledger.'
                    : 'Record credit or debit entries above to establish this customer ledger.'
                }
              />
            </View>
          )
        }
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

          return (
            <View
              style={[
                styles.transactionCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.lg,
                  ...shadows.sm,
                },
                isReversed && styles.txCardReversed,
              ]}
            >
              {/* Type Icon */}
              <View
                style={[
                  styles.txIconContainer,
                  {
                    backgroundColor: isCredit
                      ? isDark
                        ? '#3D151A'
                        : '#FFF0F2'
                      : isDark
                      ? '#0E3326'
                      : '#E8F8F1',
                    borderRadius: radius.full,
                  },
                ]}
              >
                <Icon
                  name={isCredit ? 'credit' : 'payment'}
                  size={16}
                  color={isCredit ? colors.danger : colors.success}
                />
              </View>

              {/* Transaction Details */}
              <View style={styles.txDetails}>
                <Text
                  style={[
                    styles.txDesc,
                    { color: colors.text },
                    isReversed && styles.strikethrough,
                  ]}
                  numberOfLines={1}
                >
                  {item.rawDesc || item.desc}
                </Text>

                <View style={styles.dateAndModeRow}>
                  <View
                    style={{
                      backgroundColor: isCredit
                        ? (isDark ? '#3D151A' : '#FFF0F2')
                        : (isDark ? '#0E3326' : '#E8F8F1'),
                      borderRadius: radius.xs,
                      paddingHorizontal: 5,
                      paddingVertical: 1,
                      marginRight: 6,
                    }}
                  >
                    <Text
                      style={{
                        color: isCredit ? colors.danger : colors.success,
                        fontSize: 10,
                        fontWeight: '700',
                      }}
                    >
                      {isCredit ? 'CREDIT' : 'DEBIT'}
                    </Text>
                  </View>
                  <Text style={[styles.txDate, { color: colors.textSecondary }]}>
                    {dateStr} {timeStr ? `• ${timeStr}` : ''}
                  </Text>

                  {item.type === 'PAYMENT' && item.paymentMethod ? (
                    <View
                      style={[
                        styles.paymentModePill,
                        {
                          backgroundColor: colors.surfaceHighlight,
                          borderRadius: radius.xs,
                        },
                      ]}
                    >
                      <Text style={[styles.paymentModeText, { color: colors.textSecondary }]}>
                        {item.paymentMethod}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {isReversed && item.reversalReason ? (
                  <Text style={[styles.reversalReasonNote, { color: colors.danger }]} numberOfLines={1}>
                    Reversed: "{item.reversalReason}"
                  </Text>
                ) : null}
              </View>

              {/* Amount & Status */}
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

                {/* Edit Button for Finalized Transactions */}
                {isFinalized && (
                  <TouchableOpacity
                    style={[
                      styles.editBtn,
                      {
                        backgroundColor: colors.surfaceHighlight,
                        borderColor: colors.border,
                        borderRadius: radius.sm,
                      },
                    ]}
                    onPress={() => {
                      setEditTarget({
                        id: item.id,
                        type: item.type,
                        amountMinor: item.amountMinor,
                        date: item.date,
                        desc: item.rawDesc !== undefined ? item.rawDesc : item.desc,
                        customerName: customer.customerName,
                        customerPhone: customer.displayPhone || customer.customerPhone,
                        paymentMethod: item.paymentMethod,
                        paymentReference: item.paymentReference,
                      });
                    }}
                    activeOpacity={0.7}
                  >
                    <Icon name="edit" size={11} color={colors.textSecondary} style={{ marginRight: 3 }} />
                    <Text style={[styles.editBtnText, { color: colors.textSecondary }]}>
                      Edit
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        }}
      />

      {/* Edit Transaction Modal */}
      <EditTransactionModal
        visible={!!editTarget}
        shopId={shopId}
        transaction={editTarget}
        onClose={() => setEditTarget(null)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: queryKeys.customerDetails(shopId, shopCustomerId) });
          queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId, shopCustomerId) });
          queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId) });
          queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId, shopCustomerId) });
          queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId) });
          queryClient.invalidateQueries({ queryKey: ['shops', shopId, 'customers'] });
          queryClient.invalidateQueries({ queryKey: queryKeys.shopDashboard(shopId) });
        }}
      />

      {/* STEP 4: GIVE CREDIT MODAL */}
      <Modal visible={showCreditModal} transparent animationType="slide">
        <KeyboardAvoidingView
          style={[
            styles.modalOverlay,
            {
              justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center',
              paddingTop: isKeyboardVisible && isMobile ? Math.max(insets.top, 16) : 0,
              paddingBottom: isKeyboardVisible && isMobile ? 16 : 0,
            },
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: isDesktop || isTablet ? 460 : '100%',
                maxHeight: isKeyboardVisible && isMobile
                  ? Math.max(height - keyboardHeight - insets.top - 32, 280)
                  : '90%',
              },
            ]}
          >
            {/* Modal Header */}
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="credit" size={16} color={colors.danger} />
                  <Text style={[styles.modalTitle, { color: colors.text }]}>Add Credit</Text>
                </View>
                <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                  {customer.customerName} ({customer.displayPhone || customer.customerPhone})
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowCreditModal(false)}
                style={[styles.closeModalBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: isKeyboardVisible ? 16 : 8 }}
            >
              {/* Error Message */}
              {formError ? (
                <View
                  style={[
                    styles.formErrorBox,
                    {
                      backgroundColor: isDark ? '#3D151A' : '#FFF0F2',
                      borderColor: isDark ? '#6B1B24' : '#FCD4D9',
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <Icon name="alert" size={14} color={colors.danger} style={{ marginRight: 6 }} />
                  <Text style={[styles.formErrorText, { color: colors.danger }]}>{formError}</Text>
                </View>
              ) : null}

              {/* Amount Field */}
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Credit Amount (₹) *
              </Text>
              <View
                style={[
                  styles.amountInputRow,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={[styles.rupeePrefix, { color: colors.danger }]}>₹</Text>
                <TextInput
                  style={[styles.amountInput, { color: colors.text }]}
                  placeholder="0.00"
                  placeholderTextColor={colors.placeholder}
                  keyboardType="decimal-pad"
                  value={creditAmount}
                  onChangeText={setCreditAmount}
                  autoFocus
                />
              </View>

              {/* Description Field */}
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Item Note / Bill Details (Optional)
              </Text>
              <TextInput
                style={[
                  styles.textInput,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    color: colors.text,
                  },
                ]}
                placeholder="e.g. 5kg Rice, Groceries, Bill #108"
                placeholderTextColor={colors.placeholder}
                value={creditDesc}
                onChangeText={setCreditDesc}
              />

              {/* Actions */}
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[
                    styles.cancelBtn,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      backgroundColor: colors.surfaceHighlight,
                    },
                  ]}
                  onPress={() => setShowCreditModal(false)}
                  disabled={creditMutation.isPending}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    {
                      backgroundColor: colors.danger,
                      borderRadius: radius.md,
                    },
                  ]}
                  onPress={() => creditMutation.mutate()}
                  disabled={creditMutation.isPending}
                  activeOpacity={0.8}
                >
                  {creditMutation.isPending ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.submitBtnText}>Confirm Credit</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* STEP 4: ACCEPT PAYMENT MODAL */}
      <Modal visible={showPaymentModal} transparent animationType="slide">
        <KeyboardAvoidingView
          style={[
            styles.modalOverlay,
            {
              justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center',
              paddingTop: isKeyboardVisible && isMobile ? Math.max(insets.top, 16) : 0,
              paddingBottom: isKeyboardVisible && isMobile ? 16 : 0,
            },
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: isDesktop || isTablet ? 460 : '100%',
                maxHeight: isKeyboardVisible && isMobile
                  ? Math.max(height - keyboardHeight - insets.top - 32, 280)
                  : '90%',
              },
            ]}
          >
            {/* Modal Header */}
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="payment" size={16} color={colors.success} />
                  <Text style={[styles.modalTitle, { color: colors.text }]}>Add Debit</Text>
                </View>
                <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                  Current Outstanding: ₹{outstandingRupees}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowPaymentModal(false)}
                style={[styles.closeModalBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: isKeyboardVisible ? 16 : 8 }}
            >
              {/* Error Message */}
              {formError ? (
                <View
                  style={[
                    styles.formErrorBox,
                    {
                      backgroundColor: isDark ? '#3D151A' : '#FFF0F2',
                      borderColor: isDark ? '#6B1B24' : '#FCD4D9',
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <Icon name="alert" size={14} color={colors.danger} style={{ marginRight: 6 }} />
                  <Text style={[styles.formErrorText, { color: colors.danger }]}>{formError}</Text>
                </View>
              ) : null}

              {/* Amount Field */}
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Payment Amount (₹) *
              </Text>
              <View
                style={[
                  styles.amountInputRow,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={[styles.rupeePrefix, { color: colors.success }]}>₹</Text>
                <TextInput
                  style={[styles.amountInput, { color: colors.text }]}
                  placeholder={outstandingRupees !== '0.00' ? `Max ₹${outstandingRupees}` : '0.00'}
                  placeholderTextColor={colors.placeholder}
                  keyboardType="decimal-pad"
                  value={paymentAmount}
                  onChangeText={setPaymentAmount}
                  autoFocus
                />
              </View>

              {/* Payment Method Selector */}
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Payment Mode
              </Text>
              <View style={styles.methodSelector}>
                {(['CASH', 'UPI', 'BANK_TRANSFER'] as const).map((method) => {
                  const active = paymentMethod === method;
                  return (
                    <TouchableOpacity
                      key={method}
                      style={[
                        styles.methodBtn,
                        {
                          backgroundColor: active ? colors.success : colors.surfaceHighlight,
                          borderColor: active ? colors.success : colors.border,
                          borderRadius: radius.md,
                        },
                      ]}
                      onPress={() => setPaymentMethod(method)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.methodBtnText,
                          { color: active ? '#FFFFFF' : colors.textSecondary },
                        ]}
                      >
                        {method}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Payment Reference Note */}
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Payment Reference / Note (Optional)
              </Text>
              <TextInput
                style={[
                  styles.textInput,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    color: colors.text,
                  },
                ]}
                placeholder="e.g. UPI Ref #, cash handoff note"
                placeholderTextColor={colors.placeholder}
                value={paymentRef}
                onChangeText={setPaymentRef}
              />

              {/* Actions */}
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[
                    styles.cancelBtn,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      backgroundColor: colors.surfaceHighlight,
                    },
                  ]}
                  onPress={() => setShowPaymentModal(false)}
                  disabled={paymentMutation.isPending}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    {
                      backgroundColor: colors.success,
                      borderRadius: radius.md,
                    },
                  ]}
                  onPress={() => paymentMutation.mutate()}
                  disabled={paymentMutation.isPending}
                  activeOpacity={0.8}
                >
                  {paymentMutation.isPending ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.submitBtnText}>Confirm Debit</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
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
  errorCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  errorSub: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 18,
    maxWidth: 320,
  },
  errorActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  backToCustBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backToCustBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  headerComponent: {
    marginBottom: 14,
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    gap: 4,
  },
  backButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  navTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  // Profile Card
  profileCard: {
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  profileMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 16,
  },
  avatarCircle: {
    width: 50,
    height: 50,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '900',
  },
  customerName: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  phoneBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  customerPhone: {
    fontSize: 13,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  metaText: {
    fontSize: 11,
  },
  linkingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  linkingBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  // Financial Summary Cards
  financialCardsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  financialCardsGridNarrow: {
    flexDirection: 'column',
    gap: 8,
  },
  financeCard: {
    flex: 1,
    minWidth: 0,
    padding: 10,
    borderWidth: 1,
  },
  financeCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  financeIconCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  financeCardLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  financeCardAmount: {
    fontSize: 14,
    fontWeight: '800',
  },
  // Actions
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  actionRowNarrow: {
    flexDirection: 'column',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  // App Linking
  invitationSection: {
    borderTopWidth: 1,
    paddingTop: 12,
  },
  invitationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  invitationTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  invitationSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  inviteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  inviteBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  inviteCodeBox: {
    marginTop: 8,
    padding: 10,
    borderWidth: 1,
  },
  inviteCodeLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  inviteCodeValue: {
    fontSize: 13,
    fontWeight: '900',
    marginTop: 2,
  },
  // History Header & Tabs
  historySectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  historyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  historyCountBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderWidth: 1,
  },
  historyCountText: {
    fontSize: 11,
    fontWeight: '700',
  },
  tabBar: {
    flexDirection: 'row',
    padding: 2,
    borderWidth: 1,
    gap: 2,
  },
  tabItem: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabItemActive: {},
  tabText: {
    fontSize: 11,
    fontWeight: '600',
  },
  tabTextActive: {
    fontWeight: '800',
  },
  subLoadingContainer: {
    padding: 24,
    alignItems: 'center',
  },
  subLoadingText: {
    marginTop: 8,
    fontSize: 12,
  },
  emptyContainer: {
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    marginTop: 8,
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
  listContent: {
    paddingBottom: 80,
  },
  transactionCard: {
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
  txIconContainer: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txDetails: {
    flex: 1,
  },
  txDesc: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  dateAndModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  txDate: {
    fontSize: 11,
  },
  paymentModePill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  paymentModeText: {
    fontSize: 9,
    fontWeight: '700',
  },
  reversalReasonNote: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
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
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginTop: 3,
  },
  statusPillText: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
  },
  editBtnText: {
    fontSize: 10,
    fontWeight: '700',
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    borderWidth: 1,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingBottom: 12,
    borderBottomWidth: 1,
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  modalSub: {
    fontSize: 12,
    marginTop: 2,
  },
  closeModalBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  formErrorText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 48,
    marginBottom: 14,
  },
  rupeePrefix: {
    fontSize: 20,
    fontWeight: '800',
    marginRight: 6,
  },
  amountInput: {
    flex: 1,
    height: 48,
    fontSize: 20,
    fontWeight: '800',
  },
  textInput: {
    height: 44,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
    marginBottom: 16,
  },
  methodSelector: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  methodBtn: {
    flex: 1,
    paddingVertical: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  submitBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 120,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
});
