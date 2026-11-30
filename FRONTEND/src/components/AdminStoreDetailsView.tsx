import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  Modal,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AdminStoreDetailsDTO,
  AdminStoreCustomerItemDTO,
  AdminTransactionListItemDTO,
  AdminUpdateStorePayload,
  PaginatedData,
} from '@hisaab/contracts';
import {
  fetchAdminStoreDetails,
  updateAdminStoreDetails,
  fetchAdminStoreCustomers,
  fetchAdminStoreTransactions,
  correctAdminStoreTransaction,
  updateAdminShopStatus,
} from '../api/client';
import { Icon } from './primitives/Icon';

export type StoreDetailsTab =
  | 'OVERVIEW'
  | 'INFO'
  | 'OWNER'
  | 'CUSTOMERS'
  | 'TRANSACTIONS'
  | 'CORRECTIONS'
  | 'AUDIT';

interface AdminStoreDetailsViewProps {
  shopId: string;
  onBack: () => void;
  onSelectUser?: (userId: string) => void;
  initialTab?: StoreDetailsTab;
  isDark: boolean;
}

const CATEGORY_PRESETS = [
  'General Store / Kirana',
  'Medical / Pharmacy',
  'Grocery & Supermarket',
  'Electronics & Electrical',
  'Clothing, Apparels & Footwear',
  'Hardware & Construction',
  'Bakery & Confectionery',
  'Wholesale & Distribution',
  'Stationery & Books',
  'Other',
];

export function AdminStoreDetailsView({
  shopId,
  onBack,
  onSelectUser,
  initialTab = 'OVERVIEW',
  isDark,
}: AdminStoreDetailsViewProps) {
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();

  const [activeTab, setActiveTab] = useState<StoreDetailsTab>(initialTab);

  // Store Info form state
  const [storeName, setStoreName] = useState('');
  const [storeCategory, setStoreCategory] = useState('');
  const [storePhone, setStorePhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [formDirty, setFormDirty] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Customer subtab state
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerPage, setCustomerPage] = useState(1);

  // Transactions subtab state
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<'CREDIT' | 'DEBIT' | ''>('');
  const [txPage, setTxPage] = useState(1);

  // Transaction Correction state
  const [correctTxModal, setCorrectTxModal] = useState<AdminTransactionListItemDTO | null>(null);
  const [correctedType, setCorrectedType] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [correctedAmountRupees, setCorrectedAmountRupees] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [lastCorrectionResult, setLastCorrectionResult] = useState<{ original: any; adjustment: any } | null>(null);

  // Status Change Dialog state
  const [statusConfirmModal, setStatusConfirmModal] = useState<{
    targetStatus: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
    title: string;
    description: string;
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');

  // 1. Fetch Store Details Query
  const {
    data: storeData,
    isLoading: storeLoading,
    error: storeError,
    refetch: refetchStore,
  } = useQuery<AdminStoreDetailsDTO>({
    queryKey: ['admin', 'shop', shopId],
    queryFn: async () => {
      const res = await fetchAdminStoreDetails(shopId);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: !!shopId,
  });

  // Populate form when data arrives
  useEffect(() => {
    if (storeData) {
      setStoreName(storeData.shop.name || '');
      setStoreCategory(storeData.shop.category || '');
      setStorePhone(storeData.shop.phone || '');
      setAddressLine1(storeData.shop.address?.line1 || '');
      setAddressLine2(storeData.shop.address?.line2 || '');
      setCity(storeData.shop.address?.city || '');
      setStateName(storeData.shop.address?.state || '');
      setPostalCode(storeData.shop.address?.pincode || '');
      setFormDirty(false);
      setFormError(null);
    }
  }, [storeData]);

  // 2. Fetch Store Customers Query
  const {
    data: customersData,
    isLoading: customersLoading,
    refetch: refetchCustomers,
  } = useQuery<PaginatedData<AdminStoreCustomerItemDTO>>({
    queryKey: ['admin', 'shop', shopId, 'customers', { customerSearch, customerPage }],
    queryFn: async () => {
      const res = await fetchAdminStoreCustomers(shopId, {
        search: customerSearch.trim() || undefined,
        page: customerPage,
        limit: 20,
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: activeTab === 'CUSTOMERS',
  });

  // 3. Fetch Store Transactions Query
  const {
    data: txData,
    isLoading: txLoading,
    refetch: refetchTx,
  } = useQuery<PaginatedData<AdminTransactionListItemDTO>>({
    queryKey: ['admin', 'shop', shopId, 'transactions', { txSearch, txTypeFilter, txPage }],
    queryFn: async () => {
      const res = await fetchAdminStoreTransactions(shopId, {
        search: txSearch.trim() || undefined,
        type: txTypeFilter || undefined,
        page: txPage,
        limit: 25,
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: activeTab === 'TRANSACTIONS' || activeTab === 'CORRECTIONS',
  });

  // 4. Update Store Mutation
  const updateStoreMutation = useMutation({
    mutationFn: async (payload: AdminUpdateStorePayload) => {
      const res = await updateAdminStoreDetails(shopId, payload);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin', 'shop', shopId], updated);
      queryClient.invalidateQueries({ queryKey: ['admin', 'shops'] });
      setFormDirty(false);
      setFormSuccess('Store information updated successfully');
      setTimeout(() => setFormSuccess(null), 4000);
    },
    onError: (err: any) => {
      setFormError(err.message || 'Failed to update store details');
    },
  });

  // 5. Correct Transaction Mutation
  const correctTxMutation = useMutation({
    mutationFn: async (vars: {
      transactionId: string;
      payload: {
        type: 'CREDIT' | 'DEBIT';
        newAmountMinor: number;
        reason: string;
        description?: string;
      };
    }) => {
      const res = await correctAdminStoreTransaction(shopId, vars.transactionId, vars.payload);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (result) => {
      setLastCorrectionResult(result);
      queryClient.invalidateQueries({ queryKey: ['admin', 'shop', shopId] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'shop', shopId, 'transactions'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'shops'] });
      setCorrectTxModal(null);
      setCorrectedAmountRupees('');
      setCorrectionReason('');
      setCorrectionNote('');
      setCorrectionError(null);
    },
    onError: (err: any) => {
      setCorrectionError(err.message || 'Failed to execute transaction correction');
    },
  });

  // 6. Update Shop Status Mutation
  const updateStatusMutation = useMutation({
    mutationFn: async (vars: { status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED'; reason: string }) => {
      const res = await updateAdminShopStatus(shopId, vars.status, vars.reason);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'shop', shopId] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'shops'] });
      setStatusConfirmModal(null);
      setStatusReason('');
    },
    onError: (err: any) => {
      alert(err.message || 'Failed to update store status');
    },
  });

  const handleSaveInfo = () => {
    setFormError(null);
    setFormSuccess(null);
    if (!storeName.trim()) {
      setFormError('Store name cannot be empty');
      return;
    }
    updateStoreMutation.mutate({
      name: storeName.trim(),
      category: storeCategory.trim() || undefined,
      phone: storePhone.trim() || undefined,
      address: {
        line1: addressLine1.trim() || undefined,
        line2: addressLine2.trim() || undefined,
        city: city.trim() || undefined,
        state: stateName.trim() || undefined,
        pincode: postalCode.trim() || undefined,
      },
    });
  };

  const openCorrectModal = (tx: AdminTransactionListItemDTO) => {
    setCorrectTxModal(tx);
    setCorrectedType(tx.type);
    setCorrectedAmountRupees(tx.amountRupees.toString());
    setCorrectionReason('');
    setCorrectionNote(`Correction for TX #${tx.id.slice(-6).toUpperCase()}`);
    setCorrectionError(null);
  };

  const handleExecuteCorrection = () => {
    if (!correctTxModal) return;
    const amountVal = parseFloat(correctedAmountRupees);
    if (isNaN(amountVal) || amountVal <= 0) {
      setCorrectionError('Please enter a valid amount greater than ₹0');
      return;
    }
    if (!correctionReason.trim() || correctionReason.trim().length < 5) {
      setCorrectionError('Please provide a descriptive correction reason (min 5 characters)');
      return;
    }
    setCorrectionError(null);
    const newAmountMinor = Math.round(amountVal * 100);
    correctTxMutation.mutate({
      transactionId: correctTxModal.id,
      payload: {
        type: correctedType,
        newAmountMinor,
        reason: correctionReason.trim(),
        description: correctionNote.trim() || undefined,
      },
    });
  };

  const styles = useMemo(() => createStyles(isDark), [isDark]);

  if (storeLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#AA001A" />
        <Text style={styles.loadingText}>Loading Store Details & Ledger Balance...</Text>
      </View>
    );
  }

  if (storeError || !storeData) {
    return (
      <View style={styles.errorContainer}>
        <Icon name="alert-circle" size={48} color="#EF4444" />
        <Text style={styles.errorTitle}>Failed to Load Store</Text>
        <Text style={styles.errorMessage}>{(storeError as any)?.message || 'Store could not be found'}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => refetchStore()}>
          <Text style={styles.retryButtonText}>Retry</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.backLinkButton} onPress={onBack}>
          <Text style={styles.backLinkText}>← Back to Stores & Outlets</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isSuspended = storeData.shop.status === 'SUSPENDED';
  const isArchived = storeData.shop.status === 'ARCHIVED';
  const totalTxCount =
    (storeData.financialSummary?.creditCount ?? 0) + (storeData.financialSummary?.debitCount ?? 0);

  return (
    <View style={styles.container}>
      {/* 1. STORE HEADER BAR */}
      <View style={styles.headerBar}>
        <View style={styles.headerLeft}>
          <TouchableOpacity style={styles.backButton} onPress={onBack}>
            <Icon name="chevron-left" size={18} color={isDark ? '#F1F5F9' : '#0F172A'} />
            <Text style={styles.backButtonText}>Stores</Text>
          </TouchableOpacity>
          <View style={styles.headerTitleGroup}>
            <View style={styles.titleRow}>
              <Text style={styles.storeTitle}>{storeData.shop.name}</Text>
              <View
                style={[
                  styles.statusBadge,
                  isSuspended
                    ? styles.statusSuspended
                    : isArchived
                    ? styles.statusArchived
                    : styles.statusActive,
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    isSuspended
                      ? styles.statusSuspendedText
                      : isArchived
                      ? styles.statusArchivedText
                      : styles.statusActiveText,
                  ]}
                >
                  {storeData.shop.status}
                </Text>
              </View>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaText}>Store ID: {storeData.shop.id}</Text>
              <Text style={styles.metaDivider}>•</Text>
              <Text style={styles.metaText}>{storeData.shop.category || 'Retail Store'}</Text>
              {storeData.shop.createdAt && (
                <>
                  <Text style={styles.metaDivider}>•</Text>
                  <Text style={styles.metaText}>
                    Reg: {new Date(storeData.shop.createdAt).toLocaleDateString('en-IN')}
                  </Text>
                </>
              )}
            </View>
          </View>
        </View>

        {/* Quick Header Actions */}
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[
              styles.actionButton,
              isSuspended ? styles.actionActivate : styles.actionSuspend,
            ]}
            onPress={() => {
              setStatusConfirmModal({
                targetStatus: isSuspended ? 'ACTIVE' : 'SUSPENDED',
                title: isSuspended ? 'Reactivate Store' : 'Suspend Store Account',
                description: isSuspended
                  ? `Reactivate "${storeData.shop.name}"? The merchant and customers will regain access to transactions.`
                  : `Are you sure you want to suspend "${storeData.shop.name}"? This freezes store ledger entries until reactivated.`,
              });
            }}
          >
            <Icon
              name={isSuspended ? 'check-circle' : 'alert'}
              size={15}
              color={isSuspended ? '#10B981' : '#EF4444'}
            />
            <Text
              style={[
                styles.actionButtonText,
                { color: isSuspended ? '#10B981' : '#EF4444' },
              ]}
            >
              {isSuspended ? 'Reactivate Store' : 'Suspend Store'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 2. SUBTAB NAVIGATION */}
      <View style={styles.tabBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabScroll}>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'OVERVIEW' && styles.tabItemActive]}
            onPress={() => setActiveTab('OVERVIEW')}
          >
            <Icon
              name="store"
              size={15}
              color={activeTab === 'OVERVIEW' ? '#AA001A' : isDark ? '#94A3B8' : '#64748B'}
            />
            <Text style={[styles.tabItemText, activeTab === 'OVERVIEW' && styles.tabItemTextActive]}>
              Overview & Financials
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'INFO' && styles.tabItemActive]}
            onPress={() => setActiveTab('INFO')}
          >
            <Icon
              name="edit"
              size={15}
              color={activeTab === 'INFO' ? '#AA001A' : isDark ? '#94A3B8' : '#64748B'}
            />
            <Text style={[styles.tabItemText, activeTab === 'INFO' && styles.tabItemTextActive]}>
              Store Information (Edit)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'OWNER' && styles.tabItemActive]}
            onPress={() => setActiveTab('OWNER')}
          >
            <Icon
              name="users"
              size={15}
              color={activeTab === 'OWNER' ? '#AA001A' : isDark ? '#94A3B8' : '#64748B'}
            />
            <Text style={[styles.tabItemText, activeTab === 'OWNER' && styles.tabItemTextActive]}>
              Store Owner
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'CUSTOMERS' && styles.tabItemActive]}
            onPress={() => setActiveTab('CUSTOMERS')}
          >
            <Icon
              name="users"
              size={15}
              color={activeTab === 'CUSTOMERS' ? '#AA001A' : isDark ? '#94A3B8' : '#64748B'}
            />
            <Text style={[styles.tabItemText, activeTab === 'CUSTOMERS' && styles.tabItemTextActive]}>
              Store Customers ({storeData.financialSummary?.customerCount ?? 0})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'TRANSACTIONS' && styles.tabItemActive]}
            onPress={() => setActiveTab('TRANSACTIONS')}
          >
            <Icon
              name="credit"
              size={15}
              color={activeTab === 'TRANSACTIONS' ? '#AA001A' : isDark ? '#94A3B8' : '#64748B'}
            />
            <Text style={[styles.tabItemText, activeTab === 'TRANSACTIONS' && styles.tabItemTextActive]}>
              All Transactions ({totalTxCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'CORRECTIONS' && styles.tabItemActive]}
            onPress={() => setActiveTab('CORRECTIONS')}
          >
            <Icon
              name="refresh"
              size={15}
              color={activeTab === 'CORRECTIONS' ? '#AA001A' : isDark ? '#94A3B8' : '#64748B'}
            />
            <Text style={[styles.tabItemText, activeTab === 'CORRECTIONS' && styles.tabItemTextActive]}>
              Transaction Corrections
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'AUDIT' && styles.tabItemActive]}
            onPress={() => setActiveTab('AUDIT')}
          >
            <Icon
              name="receipt"
              size={15}
              color={activeTab === 'AUDIT' ? '#AA001A' : isDark ? '#94A3B8' : '#64748B'}
            />
            <Text style={[styles.tabItemText, activeTab === 'AUDIT' && styles.tabItemTextActive]}>
              Audit History ({storeData.auditHistory?.length ?? 0})
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* 3. SUBTAB CONTENT AREA */}
      <ScrollView style={styles.scrollContent} contentContainerStyle={styles.scrollInner}>
        {/* TAB 1: OVERVIEW & FINANCIALS */}
        {activeTab === 'OVERVIEW' && (
          <View style={styles.sectionContainer}>
            {/* KPI Cards Grid */}
            <View style={styles.kpiGrid}>
              <View style={[styles.kpiCard, styles.kpiCardGreen]}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiLabel}>Total Credit Given</Text>
                  <Icon name="credit" size={18} color="#10B981" />
                </View>
                <Text style={styles.kpiValueGreen}>
                  ₹{(storeData.financialSummary?.totalCreditRupees ?? 0).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </Text>
                <Text style={styles.kpiSubtext}>Sum of customer ledger credits</Text>
              </View>

              <View style={[styles.kpiCard, styles.kpiCardBlue]}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiLabel}>Total Payments / Debit</Text>
                  <Icon name="wallet" size={18} color="#3B82F6" />
                </View>
                <Text style={styles.kpiValueBlue}>
                  ₹{(storeData.financialSummary?.totalDebitRupees ?? 0).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </Text>
                <Text style={styles.kpiSubtext}>Payments collected from customers</Text>
              </View>

              <View style={[styles.kpiCard, styles.kpiCardCrimson]}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiLabel}>Net Outstanding Balance</Text>
                  <Icon name="rupee" size={18} color="#AA001A" />
                </View>
                <Text style={styles.kpiValueCrimson}>
                  ₹{(storeData.financialSummary?.netOutstandingRupees ?? 0).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </Text>
                <Text style={styles.kpiSubtext}>
                  {(storeData.financialSummary?.netOutstandingRupees ?? 0) >= 0
                    ? 'Receivable from customers'
                    : 'Advance / customer deposit'}
                </Text>
              </View>

              <View style={[styles.kpiCard, styles.kpiCardNeutral]}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiLabel}>Store Ledger Metrics</Text>
                  <Icon name="bar-chart" size={18} color={isDark ? '#F1F5F9' : '#0F172A'} />
                </View>
                <View style={styles.kpiRow}>
                  <Text style={styles.kpiRowLabel}>Active Customers:</Text>
                  <Text style={styles.kpiRowValue}>
                    {storeData.financialSummary?.customerCount ?? 0}
                  </Text>
                </View>
                <View style={styles.kpiRow}>
                  <Text style={styles.kpiRowLabel}>Total Transactions:</Text>
                  <Text style={styles.kpiRowValue}>{totalTxCount}</Text>
                </View>
                <View style={styles.kpiRow}>
                  <Text style={styles.kpiRowLabel}>Open Disputes:</Text>
                  <Text
                    style={[
                      styles.kpiRowValue,
                      (storeData.financialSummary?.openDisputesCount ?? 0) > 0 && { color: '#EF4444' },
                    ]}
                  >
                    {storeData.financialSummary?.openDisputesCount ?? 0}
                  </Text>
                </View>
              </View>
            </View>

            {/* Quick Profile & Address Info */}
            <View style={styles.infoCardGrid}>
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Icon name="store" size={18} color="#AA001A" />
                  <Text style={styles.cardTitle}>Store Profile Summary</Text>
                  <TouchableOpacity
                    style={styles.cardHeaderAction}
                    onPress={() => setActiveTab('INFO')}
                  >
                    <Text style={styles.cardHeaderActionText}>Edit Info →</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Store Name:</Text>
                  <Text style={styles.detailValue}>{storeData.shop.name}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Business Category:</Text>
                  <Text style={styles.detailValue}>{storeData.shop.category || 'Retail Store'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Registered Phone:</Text>
                  <Text style={styles.detailValue}>{storeData.shop.phone || 'Not configured'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Registration Date:</Text>
                  <Text style={styles.detailValue}>
                    {storeData.shop.createdAt
                      ? new Date(storeData.shop.createdAt).toLocaleDateString('en-IN')
                      : 'Unknown'}
                  </Text>
                </View>
              </View>

              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Icon name="globe" size={18} color="#3B82F6" />
                  <Text style={styles.cardTitle}>Store Address & Location</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Address Line 1:</Text>
                  <Text style={styles.detailValue}>{storeData.shop.address?.line1 || 'Not set'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Address Line 2:</Text>
                  <Text style={styles.detailValue}>{storeData.shop.address?.line2 || '—'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>City & State:</Text>
                  <Text style={styles.detailValue}>
                    {[storeData.shop.address?.city, storeData.shop.address?.state].filter(Boolean).join(', ') || 'Not set'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>PIN / Postal Code:</Text>
                  <Text style={styles.detailValue}>{storeData.shop.address?.pincode || 'Not set'}</Text>
                </View>
              </View>
            </View>

            {/* Recent Store Transactions Snippet */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Icon name="credit" size={18} color="#AA001A" />
                <Text style={styles.cardTitle}>Recent Ledger Transactions</Text>
                <TouchableOpacity
                  style={styles.cardHeaderAction}
                  onPress={() => setActiveTab('TRANSACTIONS')}
                >
                  <Text style={styles.cardHeaderActionText}>View All ({totalTxCount}) →</Text>
                </TouchableOpacity>
              </View>
              {storeData.recentTransactions && storeData.recentTransactions.length > 0 ? (
                <View style={styles.table}>
                  <View style={styles.tableHeaderRow}>
                    <Text style={[styles.th, { flex: 2 }]}>Date</Text>
                    <Text style={[styles.th, { flex: 2 }]}>Customer</Text>
                    <Text style={[styles.th, { flex: 1.5 }]}>Type</Text>
                    <Text style={[styles.th, { flex: 2, textAlign: 'right' }]}>Amount</Text>
                    <Text style={[styles.th, { flex: 2 }]}>Note</Text>
                  </View>
                  {storeData.recentTransactions.slice(0, 5).map((tx) => (
                    <View key={tx.id} style={styles.tableRow}>
                      <Text style={[styles.td, { flex: 2 }]}>
                        {new Date(tx.createdAt).toLocaleDateString('en-IN')}
                      </Text>
                      <Text style={[styles.td, { flex: 2, fontWeight: '600' }]}>
                        {tx.customerName || 'Customer'}
                      </Text>
                      <View style={{ flex: 1.5 }}>
                        <View
                          style={[
                            styles.typeBadge,
                            tx.type === 'CREDIT' ? styles.typeCredit : styles.typeDebit,
                          ]}
                        >
                          <Text
                            style={[
                              styles.typeBadgeLabel,
                              tx.type === 'CREDIT' ? styles.typeCreditText : styles.typeDebitText,
                            ]}
                          >
                            {tx.type}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={[
                          styles.td,
                          {
                            flex: 2,
                            textAlign: 'right',
                            fontWeight: '700',
                            color: tx.type === 'CREDIT' ? '#10B981' : '#AA001A',
                          },
                        ]}
                      >
                        {tx.type === 'CREDIT' ? '+' : '-'} ₹{tx.amountRupees.toFixed(2)}
                      </Text>
                      <Text style={[styles.td, { flex: 2, color: isDark ? '#94A3B8' : '#64748B' }]} numberOfLines={1}>
                        {tx.description || '—'}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyCardText}>No transactions recorded for this store yet.</Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* TAB 2: STORE INFORMATION (EDIT) */}
        {activeTab === 'INFO' && (
          <View style={styles.sectionContainer}>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Icon name="edit" size={18} color="#AA001A" />
                <Text style={styles.cardTitle}>Edit Store Profile & Metadata</Text>
              </View>

              {formSuccess && (
                <View style={styles.successBanner}>
                  <Icon name="check-circle" size={16} color="#10B981" />
                  <Text style={styles.successBannerText}>{formSuccess}</Text>
                </View>
              )}

              {formError && (
                <View style={styles.errorBanner}>
                  <Icon name="alert-circle" size={16} color="#EF4444" />
                  <Text style={styles.errorBannerText}>{formError}</Text>
                </View>
              )}

              <View style={styles.formRow}>
                <View style={[styles.formGroup, { flex: 2 }]}>
                  <Text style={styles.formLabel}>Store / Business Name *</Text>
                  <TextInput
                    style={styles.input}
                    value={storeName}
                    onChangeText={(val) => {
                      setStoreName(val);
                      setFormDirty(true);
                    }}
                    placeholder="e.g. Balaji Provision Stores"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>

                <View style={[styles.formGroup, { flex: 1.5 }]}>
                  <Text style={styles.formLabel}>Business Category</Text>
                  <TextInput
                    style={styles.input}
                    value={storeCategory}
                    onChangeText={(val) => {
                      setStoreCategory(val);
                      setFormDirty(true);
                    }}
                    placeholder="e.g. Kirana / General"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>
              </View>

              {/* Category Quick Presets */}
              <View style={styles.presetContainer}>
                <Text style={styles.presetHeader}>Category Suggestions:</Text>
                <View style={styles.presetPills}>
                  {CATEGORY_PRESETS.map((cat) => (
                    <TouchableOpacity
                      key={cat}
                      style={[
                        styles.presetPill,
                        storeCategory === cat && styles.presetPillActive,
                      ]}
                      onPress={() => {
                        setStoreCategory(cat);
                        setFormDirty(true);
                      }}
                    >
                      <Text
                        style={[
                          styles.presetPillText,
                          storeCategory === cat && styles.presetPillTextActive,
                        ]}
                      >
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.formRow}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <Text style={styles.formLabel}>Official Contact Phone</Text>
                  <TextInput
                    style={styles.input}
                    value={storePhone}
                    onChangeText={(val) => {
                      setStorePhone(val);
                      setFormDirty(true);
                    }}
                    placeholder="+91 98765 43210"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>
              </View>

              <Text style={styles.formSubheading}>Physical Store Address</Text>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Address Line 1</Text>
                <TextInput
                  style={styles.input}
                  value={addressLine1}
                  onChangeText={(val) => {
                    setAddressLine1(val);
                    setFormDirty(true);
                  }}
                  placeholder="Shop No., Street Name, Landmark"
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Address Line 2 (Optional)</Text>
                <TextInput
                  style={styles.input}
                  value={addressLine2}
                  onChangeText={(val) => {
                    setAddressLine2(val);
                    setFormDirty(true);
                  }}
                  placeholder="Area / Neighborhood"
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                />
              </View>

              <View style={styles.formRow}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <Text style={styles.formLabel}>City / Town</Text>
                  <TextInput
                    style={styles.input}
                    value={city}
                    onChangeText={(val) => {
                      setCity(val);
                      setFormDirty(true);
                    }}
                    placeholder="e.g. Coimbatore"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>

                <View style={[styles.formGroup, { flex: 1 }]}>
                  <Text style={styles.formLabel}>State</Text>
                  <TextInput
                    style={styles.input}
                    value={stateName}
                    onChangeText={(val) => {
                      setStateName(val);
                      setFormDirty(true);
                    }}
                    placeholder="e.g. Tamil Nadu"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>

                <View style={[styles.formGroup, { flex: 1 }]}>
                  <Text style={styles.formLabel}>PIN / Postal Code</Text>
                  <TextInput
                    style={styles.input}
                    value={postalCode}
                    onChangeText={(val) => {
                      setPostalCode(val);
                      setFormDirty(true);
                    }}
                    placeholder="e.g. 641001"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>
              </View>

              <View style={styles.formActions}>
                <TouchableOpacity
                  style={[
                    styles.primaryButton,
                    (!formDirty || updateStoreMutation.isPending) && styles.buttonDisabled,
                  ]}
                  disabled={!formDirty || updateStoreMutation.isPending}
                  onPress={handleSaveInfo}
                >
                  {updateStoreMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Icon name="check" size={16} color="#FFFFFF" />
                      <Text style={styles.primaryButtonText}>Save Changes</Text>
                    </>
                  )}
                </TouchableOpacity>

                {formDirty && (
                  <TouchableOpacity
                    style={styles.secondaryButton}
                    onPress={() => {
                      if (storeData) {
                        setStoreName(storeData.shop.name || '');
                        setStoreCategory(storeData.shop.category || '');
                        setStorePhone(storeData.shop.phone || '');
                        setAddressLine1(storeData.shop.address?.line1 || '');
                        setAddressLine2(storeData.shop.address?.line2 || '');
                        setCity(storeData.shop.address?.city || '');
                        setStateName(storeData.shop.address?.state || '');
                        setPostalCode(storeData.shop.address?.pincode || '');
                        setFormDirty(false);
                      }
                    }}
                  >
                    <Text style={styles.secondaryButtonText}>Discard Changes</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>
        )}

        {/* TAB 3: STORE OWNER PROFILE */}
        {activeTab === 'OWNER' && (
          <View style={styles.sectionContainer}>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Icon name="users" size={18} color="#AA001A" />
                <Text style={styles.cardTitle}>Store Owner / Merchant Profile</Text>
              </View>
              {storeData.owner ? (
                <View style={styles.ownerProfile}>
                  <View style={styles.ownerAvatar}>
                    <Text style={styles.ownerAvatarText}>
                      {(storeData.owner.name || 'M')[0].toUpperCase()}
                    </Text>
                  </View>

                  <View style={styles.ownerInfo}>
                    <Text style={styles.ownerName}>
                      {storeData.owner.name || 'Merchant Owner'}
                    </Text>
                    <Text style={styles.ownerMobile}>{storeData.owner.mobile}</Text>
                    <View style={styles.metaRow}>
                      <Text style={styles.metaText}>User ID: {storeData.owner.id}</Text>
                      <Text style={styles.metaDivider}>•</Text>
                      <Text style={styles.metaText}>Status: {storeData.owner.status}</Text>
                      {storeData.owner.createdAt && (
                        <>
                          <Text style={styles.metaDivider}>•</Text>
                          <Text style={styles.metaText}>
                            Joined: {new Date(storeData.owner.createdAt).toLocaleDateString('en-IN')}
                          </Text>
                        </>
                      )}
                    </View>

                    {onSelectUser && (
                      <TouchableOpacity
                        style={styles.viewOwnerProfileButton}
                        onPress={() => onSelectUser(storeData.owner.id)}
                      >
                        <Icon name="users" size={15} color="#FFFFFF" />
                        <Text style={styles.viewOwnerProfileButtonText}>
                          Open Full User Profile & Activity
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyCardText}>
                    No linked owner found for this store.
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* TAB 4: STORE CUSTOMERS */}
        {activeTab === 'CUSTOMERS' && (
          <View style={styles.sectionContainer}>
            <View style={styles.card}>
              <View style={styles.cardHeaderWithFilter}>
                <View style={styles.searchBox}>
                  <Icon name="search" size={16} color={isDark ? '#94A3B8' : '#64748B'} />
                  <TextInput
                    style={styles.searchInput}
                    value={customerSearch}
                    onChangeText={setCustomerSearch}
                    placeholder="Search customer name or mobile..."
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                  {customerSearch.length > 0 && (
                    <TouchableOpacity onPress={() => setCustomerSearch('')}>
                      <Icon name="close" size={14} color={isDark ? '#94A3B8' : '#64748B'} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {customersLoading ? (
                <View style={styles.tabLoading}>
                  <ActivityIndicator size="small" color="#AA001A" />
                  <Text style={styles.tabLoadingText}>Loading store customers...</Text>
                </View>
              ) : customersData && customersData.items && customersData.items.length > 0 ? (
                <View style={styles.table}>
                  <View style={styles.tableHeaderRow}>
                    <Text style={[styles.th, { flex: 2.5 }]}>Customer</Text>
                    <Text style={[styles.th, { flex: 2 }]}>Mobile</Text>
                    <Text style={[styles.th, { flex: 2, textAlign: 'right' }]}>Net Balance</Text>
                    <Text style={[styles.th, { flex: 2 }]}>Last Transaction</Text>
                    <Text style={[styles.th, { flex: 1.5, textAlign: 'center' }]}>Actions</Text>
                  </View>
                  {customersData.items.map((cust) => {
                    const balanceRupees = cust.currentBalanceRupees;
                    return (
                      <View key={cust.id} style={styles.tableRow}>
                        <View style={{ flex: 2.5 }}>
                          <Text style={styles.tdBold}>{cust.customerName}</Text>
                          <Text style={styles.tdMuted}>ID: {cust.id.slice(-6).toUpperCase()}</Text>
                        </View>
                        <Text style={[styles.td, { flex: 2 }]}>{cust.customerPhone}</Text>
                        <View style={{ flex: 2, alignItems: 'flex-end' }}>
                          <Text
                            style={[
                              styles.tdBold,
                              { color: balanceRupees > 0 ? '#10B981' : balanceRupees < 0 ? '#EF4444' : isDark ? '#F1F5F9' : '#0F172A' },
                            ]}
                          >
                            ₹{Math.abs(balanceRupees).toFixed(2)}
                          </Text>
                          <Text style={styles.tdMuted}>
                            {balanceRupees > 0 ? 'Receivable' : balanceRupees < 0 ? 'Advance' : 'Settled'}
                          </Text>
                        </View>
                        <Text style={[styles.td, { flex: 2 }]}>
                          {cust.createdAt
                            ? new Date(cust.createdAt).toLocaleDateString('en-IN')
                            : 'No activity'}
                        </Text>
                        <View style={{ flex: 1.5, alignItems: 'center' }}>
                          <TouchableOpacity
                            style={styles.smallActionButton}
                            onPress={() => {
                              setTxSearch(cust.customerName);
                              setActiveTab('TRANSACTIONS');
                            }}
                          >
                            <Text style={styles.smallActionText}>View Tx</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyCardText}>No customer accounts matching filter.</Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* TAB 5: ALL TRANSACTIONS */}
        {activeTab === 'TRANSACTIONS' && (
          <View style={styles.sectionContainer}>
            <View style={styles.card}>
              <View style={styles.cardHeaderWithFilter}>
                <View style={styles.searchBox}>
                  <Icon name="search" size={16} color={isDark ? '#94A3B8' : '#64748B'} />
                  <TextInput
                    style={styles.searchInput}
                    value={txSearch}
                    onChangeText={setTxSearch}
                    placeholder="Search notes, customer, description..."
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                  {txSearch.length > 0 && (
                    <TouchableOpacity onPress={() => setTxSearch('')}>
                      <Icon name="close" size={14} color={isDark ? '#94A3B8' : '#64748B'} />
                    </TouchableOpacity>
                  )}
                </View>

                {/* Type Filter Buttons */}
                <View style={styles.filterButtonGroup}>
                  <TouchableOpacity
                    style={[
                      styles.filterButton,
                      txTypeFilter === '' && styles.filterButtonActive,
                    ]}
                    onPress={() => setTxTypeFilter('')}
                  >
                    <Text
                      style={[
                        styles.filterButtonText,
                        txTypeFilter === '' && styles.filterButtonTextActive,
                      ]}
                    >
                      All Types
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.filterButton,
                      txTypeFilter === 'CREDIT' && styles.filterButtonActive,
                    ]}
                    onPress={() => setTxTypeFilter('CREDIT')}
                  >
                    <Text
                      style={[
                        styles.filterButtonText,
                        txTypeFilter === 'CREDIT' && styles.filterButtonTextActive,
                      ]}
                    >
                      Credit Only
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.filterButton,
                      txTypeFilter === 'DEBIT' && styles.filterButtonActive,
                    ]}
                    onPress={() => setTxTypeFilter('DEBIT')}
                  >
                    <Text
                      style={[
                        styles.filterButtonText,
                        txTypeFilter === 'DEBIT' && styles.filterButtonTextActive,
                      ]}
                    >
                      Payment / Debit
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {txLoading ? (
                <View style={styles.tabLoading}>
                  <ActivityIndicator size="small" color="#AA001A" />
                  <Text style={styles.tabLoadingText}>Loading store transactions...</Text>
                </View>
              ) : txData && txData.items && txData.items.length > 0 ? (
                <View style={styles.table}>
                  <View style={styles.tableHeaderRow}>
                    <Text style={[styles.th, { flex: 1.8 }]}>Date & Time</Text>
                    <Text style={[styles.th, { flex: 2 }]}>Customer</Text>
                    <Text style={[styles.th, { flex: 1.2 }]}>Type</Text>
                    <Text style={[styles.th, { flex: 1.8, textAlign: 'right' }]}>Amount</Text>
                    <Text style={[styles.th, { flex: 2.2 }]}>Notes</Text>
                    <Text style={[styles.th, { flex: 1.5, textAlign: 'center' }]}>Admin Action</Text>
                  </View>
                  {txData.items.map((tx) => (
                    <View key={tx.id} style={styles.tableRow}>
                      <View style={{ flex: 1.8 }}>
                        <Text style={styles.td}>
                          {new Date(tx.createdAt).toLocaleDateString('en-IN')}
                        </Text>
                        <Text style={styles.tdMuted}>
                          {new Date(tx.createdAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </Text>
                      </View>
                      <View style={{ flex: 2 }}>
                        <Text style={styles.tdBold}>{tx.customerName || 'Customer'}</Text>
                        <Text style={styles.tdMuted}>TX #{tx.id.slice(-6).toUpperCase()}</Text>
                      </View>
                      <View style={{ flex: 1.2 }}>
                        <View
                          style={[
                            styles.typeBadge,
                            tx.type === 'CREDIT' ? styles.typeCredit : styles.typeDebit,
                          ]}
                        >
                          <Text
                            style={[
                              styles.typeBadgeLabel,
                              tx.type === 'CREDIT' ? styles.typeCreditText : styles.typeDebitText,
                            ]}
                          >
                            {tx.type}
                          </Text>
                        </View>
                      </View>
                      <View style={{ flex: 1.8, alignItems: 'flex-end' }}>
                        <Text
                          style={[
                            styles.tdBold,
                            {
                              color: tx.type === 'CREDIT' ? '#10B981' : '#AA001A',
                            },
                          ]}
                        >
                          {tx.type === 'CREDIT' ? '+' : '-'} ₹{tx.amountRupees.toFixed(2)}
                        </Text>
                        {tx.status === 'REVERSED' && (
                          <View style={styles.adjustmentPill}>
                            <Text style={styles.adjustmentPillText}>REVERSED</Text>
                          </View>
                        )}
                      </View>
                      <View style={{ flex: 2.2 }}>
                        <Text style={styles.td} numberOfLines={2}>
                          {tx.description || '—'}
                        </Text>
                      </View>
                      <View style={{ flex: 1.5, alignItems: 'center' }}>
                        <TouchableOpacity
                          style={styles.correctButton}
                          onPress={() => openCorrectModal(tx)}
                        >
                          <Icon name="refresh" size={13} color="#AA001A" />
                          <Text style={styles.correctButtonText}>Correct</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyCardText}>No transactions found for this store.</Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* TAB 6: TRANSACTION CORRECTIONS */}
        {activeTab === 'CORRECTIONS' && (
          <View style={styles.sectionContainer}>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Icon name="refresh" size={18} color="#AA001A" />
                <Text style={styles.cardTitle}>Store Transaction Correction System</Text>
              </View>
              <Text style={styles.cardDescription}>
                Super Admins can execute immutable financial ledger corrections for this store.
                Correcting a transaction creates a verifiable reversal/offset entry in the financial
                ledger with mandatory audit reasoning, preserving historic integrity without deleting
                past records.
              </Text>

              {lastCorrectionResult && (
                <View style={styles.successBanner}>
                  <Icon name="check-circle" size={18} color="#10B981" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.successBannerTitle}>Correction Applied Successfully</Text>
                    <Text style={styles.successBannerText}>
                      Original TX offset and adjustment entry created. The store and customer ledgers
                      have been reconciled.
                    </Text>
                  </View>
                </View>
              )}

              {/* Quick instructions and entry point */}
              <View style={styles.correctionInstructionsBox}>
                <Text style={styles.instructionsTitle}>How to Correct a Store Transaction:</Text>
                <Text style={styles.instructionsItem}>
                  1. Navigate to the "All Transactions" tab above.
                </Text>
                <Text style={styles.instructionsItem}>
                  2. Search or filter for the specific transaction ID or customer.
                </Text>
                <Text style={styles.instructionsItem}>
                  3. Click the "Correct" button beside the row to specify the adjusted amount and
                  reason.
                </Text>
                <TouchableOpacity
                  style={styles.jumpToTxButton}
                  onPress={() => setActiveTab('TRANSACTIONS')}
                >
                  <Icon name="credit" size={15} color="#FFFFFF" />
                  <Text style={styles.jumpToTxButtonText}>Open All Transactions Tab</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* TAB 7: AUDIT HISTORY */}
        {activeTab === 'AUDIT' && (
          <View style={styles.sectionContainer}>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Icon name="receipt" size={18} color="#AA001A" />
                <Text style={styles.cardTitle}>Store Administrative Audit Trail</Text>
              </View>
              {storeData.auditHistory && storeData.auditHistory.length > 0 ? (
                <View style={styles.auditList}>
                  {storeData.auditHistory.map((item, idx) => (
                    <View key={item.id || idx} style={styles.auditItem}>
                      <View style={styles.auditIconContainer}>
                        <Icon name="shield" size={16} color="#AA001A" />
                      </View>
                      <View style={styles.auditContent}>
                        <View style={styles.auditHeaderRow}>
                          <Text style={styles.auditAction}>{item.action}</Text>
                          <Text style={styles.auditTimestamp}>
                            {new Date(item.createdAt).toLocaleString('en-IN')}
                          </Text>
                        </View>
                        <Text style={styles.auditActor}>
                          By Admin: {item.actorName || item.actorMobile || item.actorId || 'Super Admin Console'}
                        </Text>
                        {item.reason && (
                          <Text style={styles.auditReason}>Reason: "{item.reason}"</Text>
                        )}
                        {item.metadata && (
                          <Text style={styles.auditDetails}>
                            {JSON.stringify(item.metadata)}
                          </Text>
                        )}
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyCardText}>No audit records logged for this store yet.</Text>
                </View>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      {/* 4. TRANSACTION CORRECTION MODAL */}
      {correctTxModal && (
        <Modal
          visible={true}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setCorrectTxModal(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderTitleGroup}>
                  <Icon name="refresh" size={20} color="#AA001A" />
                  <Text style={styles.modalTitle}>Correct Ledger Transaction</Text>
                </View>
                <TouchableOpacity onPress={() => setCorrectTxModal(null)}>
                  <Icon name="close" size={20} color={isDark ? '#94A3B8' : '#64748B'} />
                </TouchableOpacity>
              </View>

              <View style={styles.modalBody}>
                {/* Original TX Snapshot */}
                <View style={styles.originalTxBox}>
                  <Text style={styles.originalTxHeader}>Original Transaction Snapshot</Text>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Transaction ID:</Text>
                    <Text style={styles.detailValue}>{correctTxModal.id}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Customer:</Text>
                    <Text style={styles.detailValue}>
                      {correctTxModal.customerName || 'Customer'}
                    </Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Current Type:</Text>
                    <Text style={styles.detailValue}>{correctTxModal.type}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Current Amount:</Text>
                    <Text style={styles.detailValue}>₹{correctTxModal.amountRupees.toFixed(2)}</Text>
                  </View>
                </View>

                {correctionError && (
                  <View style={styles.errorBanner}>
                    <Icon name="alert-circle" size={16} color="#EF4444" />
                    <Text style={styles.errorBannerText}>{correctionError}</Text>
                  </View>
                )}

                {/* Correction Inputs */}
                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Corrected Transaction Type</Text>
                  <View style={styles.typeSelectorRow}>
                    <TouchableOpacity
                      style={[
                        styles.typeOption,
                        correctedType === 'CREDIT' && styles.typeOptionCreditActive,
                      ]}
                      onPress={() => setCorrectedType('CREDIT')}
                    >
                      <Text
                        style={[
                          styles.typeOptionText,
                          correctedType === 'CREDIT' && styles.typeOptionCreditTextActive,
                        ]}
                      >
                        CREDIT (Customer Owed)
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.typeOption,
                        correctedType === 'DEBIT' && styles.typeOptionDebitActive,
                      ]}
                      onPress={() => setCorrectedType('DEBIT')}
                    >
                      <Text
                        style={[
                          styles.typeOptionText,
                          correctedType === 'DEBIT' && styles.typeOptionDebitTextActive,
                        ]}
                      >
                        DEBIT (Payment Received)
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Corrected Amount (₹) *</Text>
                  <TextInput
                    style={styles.input}
                    value={correctedAmountRupees}
                    onChangeText={setCorrectedAmountRupees}
                    keyboardType="numeric"
                    placeholder="e.g. 250.00"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Mandatory Correction Reason *</Text>
                  <TextInput
                    style={[styles.input, { height: 60 }]}
                    value={correctionReason}
                    onChangeText={setCorrectionReason}
                    multiline
                    placeholder="Provide a clear explanation for this ledger correction..."
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Adjustment Note / Description</Text>
                  <TextInput
                    style={styles.input}
                    value={correctionNote}
                    onChangeText={setCorrectionNote}
                    placeholder="e.g. Super Admin manual correction adjustment"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>
              </View>

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.secondaryButton}
                  onPress={() => setCorrectTxModal(null)}
                >
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.primaryButton,
                    correctTxMutation.isPending && styles.buttonDisabled,
                  ]}
                  disabled={correctTxMutation.isPending}
                  onPress={handleExecuteCorrection}
                >
                  {correctTxMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Icon name="check" size={16} color="#FFFFFF" />
                      <Text style={styles.primaryButtonText}>Execute Ledger Correction</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* 5. STATUS CONFIRMATION MODAL */}
      {statusConfirmModal && (
        <Modal
          visible={true}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setStatusConfirmModal(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderTitleGroup}>
                  <Icon
                    name={statusConfirmModal.targetStatus === 'ACTIVE' ? 'check-circle' : 'alert'}
                    size={20}
                    color={statusConfirmModal.targetStatus === 'ACTIVE' ? '#10B981' : '#EF4444'}
                  />
                  <Text style={styles.modalTitle}>{statusConfirmModal.title}</Text>
                </View>
                <TouchableOpacity onPress={() => setStatusConfirmModal(null)}>
                  <Icon name="close" size={20} color={isDark ? '#94A3B8' : '#64748B'} />
                </TouchableOpacity>
              </View>

              <View style={styles.modalBody}>
                <Text style={styles.modalDescription}>{statusConfirmModal.description}</Text>
                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Reason for Status Change</Text>
                  <TextInput
                    style={[styles.input, { height: 60 }]}
                    value={statusReason}
                    onChangeText={setStatusReason}
                    multiline
                    placeholder="Enter reason for audit record..."
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>
              </View>

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.secondaryButton}
                  onPress={() => setStatusConfirmModal(null)}
                >
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.primaryButton,
                    statusConfirmModal.targetStatus === 'ACTIVE'
                      ? { backgroundColor: '#10B981' }
                      : { backgroundColor: '#EF4444' },
                    updateStatusMutation.isPending && styles.buttonDisabled,
                  ]}
                  disabled={updateStatusMutation.isPending}
                  onPress={() => {
                    updateStatusMutation.mutate({
                      status: statusConfirmModal.targetStatus,
                      reason: statusReason.trim() || 'Super Admin Console Action',
                    });
                  }}
                >
                  {updateStatusMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryButtonText}>
                      Confirm {statusConfirmModal.targetStatus}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const createStyles = (isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
    },
    loadingContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
    },
    loadingText: {
      marginTop: 16,
      fontSize: 14,
      color: isDark ? '#94A3B8' : '#64748B',
      fontWeight: '500',
    },
    errorContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
    },
    errorTitle: {
      marginTop: 16,
      fontSize: 18,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    errorMessage: {
      marginTop: 8,
      fontSize: 14,
      color: isDark ? '#94A3B8' : '#64748B',
      textAlign: 'center',
    },
    retryButton: {
      marginTop: 16,
      backgroundColor: '#AA001A',
      paddingVertical: 10,
      paddingHorizontal: 20,
      borderRadius: 8,
    },
    retryButtonText: {
      color: '#FFFFFF',
      fontWeight: '600',
      fontSize: 14,
    },
    backLinkButton: {
      marginTop: 12,
    },
    backLinkText: {
      color: '#3B82F6',
      fontSize: 14,
      fontWeight: '500',
    },
    headerBar: {
      paddingHorizontal: 24,
      paddingVertical: 18,
      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#334155' : '#E2E8F0',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 16,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      flex: 1,
      minWidth: 280,
    },
    backButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: 6,
      backgroundColor: isDark ? '#334155' : '#F1F5F9',
    },
    backButtonText: {
      fontSize: 13,
      fontWeight: '600',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    headerTitleGroup: {
      flex: 1,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      flexWrap: 'wrap',
    },
    storeTitle: {
      fontSize: 20,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    statusBadge: {
      paddingVertical: 3,
      paddingHorizontal: 10,
      borderRadius: 12,
    },
    statusBadgeText: {
      fontSize: 12,
      fontWeight: '700',
    },
    statusActive: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.2)' : '#D1FAE5',
    },
    statusActiveText: {
      color: '#10B981',
      fontSize: 12,
      fontWeight: '700',
    },
    statusSuspended: {
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.2)' : '#FEE2E2',
    },
    statusSuspendedText: {
      color: '#EF4444',
      fontSize: 12,
      fontWeight: '700',
    },
    statusArchived: {
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.2)' : '#E2E8F0',
    },
    statusArchivedText: {
      color: isDark ? '#94A3B8' : '#64748B',
      fontSize: 12,
      fontWeight: '700',
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 4,
      flexWrap: 'wrap',
    },
    metaText: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    metaDivider: {
      color: isDark ? '#475569' : '#CBD5E1',
      fontSize: 13,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    actionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 8,
      borderWidth: 1,
    },
    actionSuspend: {
      borderColor: isDark ? '#EF4444' : '#FECACA',
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEF2F2',
    },
    actionActivate: {
      borderColor: isDark ? '#10B981' : '#A7F3D0',
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.1)' : '#ECFDF5',
    },
    actionButtonText: {
      fontSize: 13,
      fontWeight: '600',
    },
    tabBar: {
      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#334155' : '#E2E8F0',
    },
    tabScroll: {
      paddingHorizontal: 20,
      flexDirection: 'row',
      gap: 4,
    },
    tabItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 14,
      paddingHorizontal: 14,
      borderBottomWidth: 2,
      borderBottomColor: 'transparent',
    },
    tabItemActive: {
      borderBottomColor: '#AA001A',
    },
    tabItemText: {
      fontSize: 13,
      fontWeight: '500',
      color: isDark ? '#94A3B8' : '#64748B',
    },
    tabItemTextActive: {
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#AA001A',
    },
    scrollContent: {
      flex: 1,
    },
    scrollInner: {
      padding: 24,
      gap: 24,
    },
    sectionContainer: {
      gap: 20,
    },
    kpiGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 16,
    },
    kpiCard: {
      flex: 1,
      minWidth: 220,
      padding: 18,
      borderRadius: 12,
      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#E2E8F0',
    },
    kpiCardGreen: {
      borderLeftWidth: 4,
      borderLeftColor: '#10B981',
    },
    kpiCardBlue: {
      borderLeftWidth: 4,
      borderLeftColor: '#3B82F6',
    },
    kpiCardCrimson: {
      borderLeftWidth: 4,
      borderLeftColor: '#AA001A',
    },
    kpiCardNeutral: {
      borderLeftWidth: 4,
      borderLeftColor: isDark ? '#64748B' : '#94A3B8',
    },
    kpiCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    kpiLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: isDark ? '#94A3B8' : '#64748B',
    },
    kpiValueGreen: {
      fontSize: 24,
      fontWeight: '700',
      color: '#10B981',
    },
    kpiValueBlue: {
      fontSize: 24,
      fontWeight: '700',
      color: '#3B82F6',
    },
    kpiValueCrimson: {
      fontSize: 24,
      fontWeight: '700',
      color: '#AA001A',
    },
    kpiSubtext: {
      fontSize: 12,
      color: isDark ? '#64748B' : '#94A3B8',
      marginTop: 4,
    },
    kpiRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 4,
    },
    kpiRowLabel: {
      fontSize: 12,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    kpiRowValue: {
      fontSize: 13,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    infoCardGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 16,
    },
    card: {
      flex: 1,
      minWidth: 320,
      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#E2E8F0',
      padding: 20,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 16,
    },
    cardHeaderWithFilter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 16,
      flexWrap: 'wrap',
      gap: 12,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
      flex: 1,
    },
    cardHeaderAction: {
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    cardHeaderActionText: {
      fontSize: 13,
      fontWeight: '600',
      color: '#AA001A',
    },
    cardDescription: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
      lineHeight: 20,
      marginBottom: 16,
    },
    detailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#334155' : '#F1F5F9',
    },
    detailLabel: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    detailValue: {
      fontSize: 13,
      fontWeight: '600',
      color: isDark ? '#F1F5F9' : '#0F172A',
      textAlign: 'right',
      maxWidth: '60%',
    },
    table: {
      borderRadius: 8,
      overflow: 'hidden',
    },
    tableHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      paddingHorizontal: 12,
      backgroundColor: isDark ? '#0F172A' : '#F1F5F9',
      borderRadius: 6,
    },
    th: {
      fontSize: 12,
      fontWeight: '700',
      color: isDark ? '#94A3B8' : '#64748B',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    tableRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 12,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#334155' : '#F1F5F9',
    },
    td: {
      fontSize: 13,
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    tdBold: {
      fontSize: 13,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    tdMuted: {
      fontSize: 11,
      color: isDark ? '#94A3B8' : '#64748B',
      marginTop: 2,
    },
    typeBadge: {
      paddingVertical: 3,
      paddingHorizontal: 8,
      borderRadius: 6,
      alignSelf: 'flex-start',
    },
    typeBadgeLabel: {
      fontSize: 11,
      fontWeight: '700',
    },
    typeCredit: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#D1FAE5',
    },
    typeCreditText: {
      color: '#10B981',
      fontSize: 11,
      fontWeight: '700',
    },
    typeDebit: {
      backgroundColor: isDark ? 'rgba(170, 0, 26, 0.15)' : '#FEE2E2',
    },
    typeDebitText: {
      color: '#AA001A',
      fontSize: 11,
      fontWeight: '700',
    },
    adjustmentPill: {
      backgroundColor: isDark ? '#334155' : '#E2E8F0',
      paddingVertical: 2,
      paddingHorizontal: 6,
      borderRadius: 4,
      marginTop: 2,
    },
    adjustmentPillText: {
      fontSize: 9,
      fontWeight: '700',
      color: isDark ? '#94A3B8' : '#475569',
    },
    correctButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 5,
      paddingHorizontal: 10,
      borderRadius: 6,
      backgroundColor: isDark ? 'rgba(170, 0, 26, 0.15)' : '#FEF2F2',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(170, 0, 26, 0.3)' : '#FCA5A5',
    },
    correctButtonText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#AA001A',
    },
    smallActionButton: {
      paddingVertical: 5,
      paddingHorizontal: 10,
      borderRadius: 6,
      backgroundColor: isDark ? '#334155' : '#F1F5F9',
    },
    smallActionText: {
      fontSize: 12,
      fontWeight: '600',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    emptyCard: {
      padding: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyCardText: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    tabLoading: {
      padding: 32,
      alignItems: 'center',
      gap: 12,
    },
    tabLoadingText: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      flex: 1,
      minWidth: 240,
    },
    searchInput: {
      flex: 1,
      fontSize: 13,
      color: isDark ? '#F1F5F9' : '#0F172A',
      padding: 0,
    },
    filterButtonGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    filterButton: {
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 6,
      backgroundColor: isDark ? '#0F172A' : '#F1F5F9',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#E2E8F0',
    },
    filterButtonActive: {
      backgroundColor: '#AA001A',
      borderColor: '#AA001A',
    },
    filterButtonText: {
      fontSize: 12,
      fontWeight: '600',
      color: isDark ? '#94A3B8' : '#64748B',
    },
    filterButtonTextActive: {
      color: '#FFFFFF',
    },
    formRow: {
      flexDirection: 'row',
      gap: 16,
      flexWrap: 'wrap',
    },
    formGroup: {
      marginBottom: 16,
    },
    formLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: isDark ? '#F1F5F9' : '#0F172A',
      marginBottom: 6,
    },
    formSubheading: {
      fontSize: 14,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
      marginTop: 8,
      marginBottom: 12,
    },
    input: {
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    presetContainer: {
      marginBottom: 16,
    },
    presetHeader: {
      fontSize: 12,
      fontWeight: '600',
      color: isDark ? '#94A3B8' : '#64748B',
      marginBottom: 8,
    },
    presetPills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    presetPill: {
      paddingVertical: 5,
      paddingHorizontal: 10,
      borderRadius: 16,
      backgroundColor: isDark ? '#0F172A' : '#F1F5F9',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#E2E8F0',
    },
    presetPillActive: {
      backgroundColor: isDark ? 'rgba(170, 0, 26, 0.2)' : '#FEF2F2',
      borderColor: '#AA001A',
    },
    presetPillText: {
      fontSize: 12,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    presetPillTextActive: {
      color: '#AA001A',
      fontWeight: '600',
    },
    formActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 12,
    },
    primaryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: '#AA001A',
      paddingVertical: 10,
      paddingHorizontal: 20,
      borderRadius: 8,
    },
    primaryButtonText: {
      color: '#FFFFFF',
      fontWeight: '600',
      fontSize: 14,
    },
    secondaryButton: {
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
      backgroundColor: 'transparent',
    },
    secondaryButtonText: {
      color: isDark ? '#F1F5F9' : '#0F172A',
      fontWeight: '500',
      fontSize: 14,
    },
    buttonDisabled: {
      opacity: 0.5,
    },
    successBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#D1FAE5',
      borderColor: '#10B981',
      borderWidth: 1,
      borderRadius: 8,
      padding: 12,
      marginBottom: 16,
    },
    successBannerTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: '#10B981',
    },
    successBannerText: {
      fontSize: 13,
      color: '#10B981',
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEE2E2',
      borderColor: '#EF4444',
      borderWidth: 1,
      borderRadius: 8,
      padding: 12,
      marginBottom: 16,
    },
    errorBannerText: {
      fontSize: 13,
      color: '#EF4444',
    },
    ownerProfile: {
      flexDirection: 'row',
      gap: 20,
      alignItems: 'flex-start',
      paddingVertical: 8,
    },
    ownerAvatar: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: '#AA001A',
      alignItems: 'center',
      justifyContent: 'center',
    },
    ownerAvatarText: {
      color: '#FFFFFF',
      fontSize: 26,
      fontWeight: '700',
    },
    ownerInfo: {
      flex: 1,
      gap: 4,
    },
    ownerName: {
      fontSize: 18,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    ownerMobile: {
      fontSize: 14,
      fontWeight: '600',
      color: isDark ? '#94A3B8' : '#64748B',
    },
    viewOwnerProfileButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: '#AA001A',
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 6,
      alignSelf: 'flex-start',
      marginTop: 12,
    },
    viewOwnerProfileButtonText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '600',
    },
    correctionInstructionsBox: {
      padding: 18,
      borderRadius: 8,
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#E2E8F0',
      gap: 8,
    },
    instructionsTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
      marginBottom: 4,
    },
    instructionsItem: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
      lineHeight: 20,
    },
    jumpToTxButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: '#AA001A',
      paddingVertical: 9,
      paddingHorizontal: 16,
      borderRadius: 6,
      alignSelf: 'flex-start',
      marginTop: 8,
    },
    jumpToTxButtonText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '600',
    },
    auditList: {
      gap: 16,
    },
    auditItem: {
      flexDirection: 'row',
      gap: 14,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#334155' : '#F1F5F9',
    },
    auditIconContainer: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? 'rgba(170, 0, 26, 0.15)' : '#FEF2F2',
      alignItems: 'center',
      justifyContent: 'center',
    },
    auditContent: {
      flex: 1,
      gap: 4,
    },
    auditHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    auditAction: {
      fontSize: 14,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    auditTimestamp: {
      fontSize: 12,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    auditActor: {
      fontSize: 12,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    auditReason: {
      fontSize: 12,
      fontStyle: 'italic',
      color: isDark ? '#CBD5E1' : '#334155',
    },
    auditDetails: {
      fontSize: 11,
      fontFamily: 'monospace',
      color: isDark ? '#64748B' : '#94A3B8',
      marginTop: 2,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
    },
    modalCard: {
      width: '100%',
      maxWidth: 540,
      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
      borderRadius: 14,
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#E2E8F0',
      overflow: 'hidden',
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#334155' : '#E2E8F0',
    },
    modalHeaderTitleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    modalTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    modalDescription: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
      lineHeight: 19,
      marginBottom: 16,
    },
    modalBody: {
      padding: 20,
      maxHeight: 520,
    },
    modalFooter: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 12,
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderTopColor: isDark ? '#334155' : '#E2E8F0',
      backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
    },
    originalTxBox: {
      padding: 12,
      borderRadius: 8,
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#E2E8F0',
      marginBottom: 16,
    },
    originalTxHeader: {
      fontSize: 12,
      fontWeight: '700',
      color: isDark ? '#94A3B8' : '#64748B',
      textTransform: 'uppercase',
      marginBottom: 6,
    },
    typeSelectorRow: {
      flexDirection: 'row',
      gap: 10,
    },
    typeOption: {
      flex: 1,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
    },
    typeOptionCreditActive: {
      borderColor: '#10B981',
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#D1FAE5',
    },
    typeOptionDebitActive: {
      borderColor: '#AA001A',
      backgroundColor: isDark ? 'rgba(170, 0, 26, 0.15)' : '#FEF2F2',
    },
    typeOptionText: {
      fontSize: 12,
      fontWeight: '600',
      color: isDark ? '#94A3B8' : '#64748B',
    },
    typeOptionCreditTextActive: {
      color: '#10B981',
    },
    typeOptionDebitTextActive: {
      color: '#AA001A',
    },
  });
