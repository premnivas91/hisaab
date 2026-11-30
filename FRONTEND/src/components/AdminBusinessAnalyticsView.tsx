import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  AdminUserAnalyticsDTO,
  AdminStoreAnalyticsDTO,
  AdminTransactionAnalyticsDTO,
} from '@hisaab/contracts';
import {
  fetchAdminUserAnalytics,
  fetchAdminStoreAnalytics,
  fetchAdminTransactionAnalytics,
} from '../api/client';
import { Icon } from './primitives/Icon';

export type BusinessAnalyticsTab = 'USERS' | 'STORES' | 'TRANSACTIONS';

interface AdminBusinessAnalyticsViewProps {
  initialTab?: BusinessAnalyticsTab;
  isDark: boolean;
  onSelectStore?: (storeId: string) => void;
  onSelectUser?: (userId: string) => void;
}

export function AdminBusinessAnalyticsView({
  initialTab = 'USERS',
  isDark,
  onSelectStore,
  onSelectUser,
}: AdminBusinessAnalyticsViewProps) {
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<BusinessAnalyticsTab>(initialTab);
  const [period, setPeriod] = useState<'7D' | '30D' | '90D' | '1Y'>('30D');

  // 1. Fetch User Analytics Query
  const {
    data: userData,
    isLoading: userLoading,
    refetch: refetchUser,
  } = useQuery<AdminUserAnalyticsDTO>({
    queryKey: ['admin', 'analytics', 'users', period],
    queryFn: async () => {
      const res = await fetchAdminUserAnalytics(period);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: tab === 'USERS',
  });

  // 2. Fetch Store Analytics Query
  const {
    data: storeData,
    isLoading: storeLoading,
    refetch: refetchStore,
  } = useQuery<AdminStoreAnalyticsDTO>({
    queryKey: ['admin', 'analytics', 'stores', period],
    queryFn: async () => {
      const res = await fetchAdminStoreAnalytics(period);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: tab === 'STORES',
  });

  // 3. Fetch Transaction Analytics Query
  const {
    data: txData,
    isLoading: txLoading,
    refetch: refetchTx,
  } = useQuery<AdminTransactionAnalyticsDTO>({
    queryKey: ['admin', 'analytics', 'transactions', period],
    queryFn: async () => {
      const res = await fetchAdminTransactionAnalytics(period);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: tab === 'TRANSACTIONS',
  });

  const styles = useMemo(() => createStyles(isDark), [isDark]);

  return (
    <View style={styles.container}>
      {/* 1. HEADER */}
      <View style={styles.headerBar}>
        <View style={styles.headerLeft}>
          <View style={styles.iconCircle}>
            <Icon name="bar-chart" size={20} color="#AA001A" />
          </View>
          <View>
            <Text style={styles.headerTitle}>Hisaab Business & Platform Analytics</Text>
            <Text style={styles.headerSubtext}>
              Internal ledger trends, user distribution, store performance, and transaction volume
            </Text>
          </View>
        </View>

        {/* Period Selector */}
        <View style={styles.periodSelector}>
          {(['7D', '30D', '90D', '1Y'] as const).map((p) => (
            <TouchableOpacity
              key={p}
              style={[styles.periodButton, period === p && styles.periodButtonActive]}
              onPress={() => setPeriod(p)}
            >
              <Text
                style={[
                  styles.periodButtonText,
                  period === p && styles.periodButtonTextActive,
                ]}
              >
                {p}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* 2. SUBTABS */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabItem, tab === 'USERS' && styles.tabItemActive]}
          onPress={() => setTab('USERS')}
        >
          <Icon
            name="users"
            size={16}
            color={tab === 'USERS' ? '#AA001A' : isDark ? '#94A3B8' : '#64748B'}
          />
          <Text style={[styles.tabItemText, tab === 'USERS' && styles.tabItemTextActive]}>
            User Analytics
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabItem, tab === 'STORES' && styles.tabItemActive]}
          onPress={() => setTab('STORES')}
        >
          <Icon
            name="store"
            size={16}
            color={tab === 'STORES' ? '#AA001A' : isDark ? '#94A3B8' : '#64748B'}
          />
          <Text style={[styles.tabItemText, tab === 'STORES' && styles.tabItemTextActive]}>
            Store Analytics
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabItem, tab === 'TRANSACTIONS' && styles.tabItemActive]}
          onPress={() => setTab('TRANSACTIONS')}
        >
          <Icon
            name="credit"
            size={16}
            color={tab === 'TRANSACTIONS' ? '#AA001A' : isDark ? '#94A3B8' : '#64748B'}
          />
          <Text style={[styles.tabItemText, tab === 'TRANSACTIONS' && styles.tabItemTextActive]}>
            Transaction Analytics
          </Text>
        </TouchableOpacity>
      </View>

      {/* 3. CONTENT AREA */}
      <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollInner}>
        {/* TAB 1: USERS */}
        {tab === 'USERS' && (
          <>
            {userLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#AA001A" />
                <Text style={styles.loadingText}>Calculating platform user metrics...</Text>
              </View>
            ) : !userData ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No user analytics available.</Text>
              </View>
            ) : (
              <View style={styles.contentGrid}>
                {/* KPI Cards */}
                <View style={styles.kpiRow}>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Total Users</Text>
                    <Text style={styles.kpiValue}>
                      {userData.totalUsers.toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.kpiSub}>Registered platform users</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Retailers / Merchants</Text>
                    <Text style={[styles.kpiValue, { color: '#AA001A' }]}>
                      {userData.retailersCount.toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.kpiSub}>Active shop owners</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Customers</Text>
                    <Text style={[styles.kpiValue, { color: '#3B82F6' }]}>
                      {userData.customersCount.toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.kpiSub}>Store credit customers</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Active (30D)</Text>
                    <Text style={[styles.kpiValue, { color: '#10B981' }]}>
                      {userData.activeUsers30d.toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.kpiSub}>
                      {userData.adminsCount} platform admins
                    </Text>
                  </View>
                </View>

                {/* Signups Timeline */}
                <View style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Icon name="users" size={18} color="#AA001A" />
                    <Text style={styles.cardTitle}>Daily User Registrations ({period})</Text>
                  </View>
                  {userData.dailyRegistrations && userData.dailyRegistrations.length > 0 ? (
                    <View style={styles.table}>
                      <View style={styles.tableHeaderRow}>
                        <Text style={[styles.th, { flex: 2 }]}>Date</Text>
                        <Text style={[styles.th, { flex: 2, textAlign: 'right' }]}>Signups</Text>
                        <Text style={[styles.th, { flex: 4 }]}>Trend Visual</Text>
                      </View>
                      {userData.dailyRegistrations.map((item, idx) => {
                        const maxCount = Math.max(...userData.dailyRegistrations.map((p) => p.count), 1);
                        const pct = (item.count / maxCount) * 100;
                        return (
                          <View key={idx} style={styles.tableRow}>
                            <Text style={[styles.td, { flex: 2 }]}>{item.date}</Text>
                            <Text style={[styles.tdBold, { flex: 2, textAlign: 'right' }]}>
                              {item.count}
                            </Text>
                            <View style={{ flex: 4, paddingLeft: 16 }}>
                              <View style={styles.barTrack}>
                                <View style={[styles.barFill, { width: `${Math.max(5, pct)}%` }]} />
                              </View>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ) : (
                    <View style={styles.emptyContainer}>
                      <Text style={styles.emptyText}>No signups recorded in this period.</Text>
                    </View>
                  )}
                </View>
              </View>
            )}
          </>
        )}

        {/* TAB 2: STORES */}
        {tab === 'STORES' && (
          <>
            {storeLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#AA001A" />
                <Text style={styles.loadingText}>Calculating store metrics...</Text>
              </View>
            ) : !storeData ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No store analytics available.</Text>
              </View>
            ) : (
              <View style={styles.contentGrid}>
                {/* Store KPIs */}
                <View style={styles.kpiRow}>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Total Stores</Text>
                    <Text style={styles.kpiValue}>
                      {storeData.totalStores.toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.kpiSub}>Registered stores</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Active Outlets</Text>
                    <Text style={[styles.kpiValue, { color: '#10B981' }]}>
                      {storeData.activeStores.toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.kpiSub}>Operating merchants</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Suspended Stores</Text>
                    <Text style={[styles.kpiValue, { color: '#EF4444' }]}>
                      {storeData.suspendedStores.toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.kpiSub}>Frozen store ledgers</Text>
                  </View>
                </View>

                {/* Categories & Top Stores */}
                <View style={styles.twoColumnGrid}>
                  {/* Category Breakdown */}
                  <View style={styles.card}>
                    <View style={styles.cardHeader}>
                      <Icon name="store" size={18} color="#AA001A" />
                      <Text style={styles.cardTitle}>Stores by Category</Text>
                    </View>
                    {storeData.categoryDistribution && storeData.categoryDistribution.length > 0 ? (
                      <View style={styles.table}>
                        <View style={styles.tableHeaderRow}>
                          <Text style={[styles.th, { flex: 3 }]}>Category</Text>
                          <Text style={[styles.th, { flex: 1.5, textAlign: 'right' }]}>Stores</Text>
                        </View>
                        {storeData.categoryDistribution.map((cat, idx) => (
                          <View key={idx} style={styles.tableRow}>
                            <Text style={[styles.tdBold, { flex: 3 }]}>{cat.category}</Text>
                            <Text style={[styles.td, { flex: 1.5, textAlign: 'right', fontWeight: '700' }]}>
                              {cat.count}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <View style={styles.emptyContainer}>
                        <Text style={styles.emptyText}>No category distribution data.</Text>
                      </View>
                    )}
                  </View>

                  {/* Top Stores by Customer Count */}
                  <View style={styles.card}>
                    <View style={styles.cardHeader}>
                      <Icon name="users" size={18} color="#AA001A" />
                      <Text style={styles.cardTitle}>Top Stores by Customer Base</Text>
                    </View>
                    {storeData.topStoresByCustomers && storeData.topStoresByCustomers.length > 0 ? (
                      <View style={styles.table}>
                        <View style={styles.tableHeaderRow}>
                          <Text style={[styles.th, { flex: 3 }]}>Store Name</Text>
                          <Text style={[styles.th, { flex: 1.5, textAlign: 'right' }]}>Customers</Text>
                          <Text style={[styles.th, { flex: 1.5, textAlign: 'center' }]}>Action</Text>
                        </View>
                        {storeData.topStoresByCustomers.map((s, idx) => (
                          <View key={idx} style={styles.tableRow}>
                            <View style={{ flex: 3 }}>
                              <Text style={styles.tdBold}>{s.name}</Text>
                              <Text style={styles.tdMuted}>
                                Rec: ₹{(s.receivablesMinor / 100).toFixed(0)}
                              </Text>
                            </View>
                            <Text
                              style={[
                                styles.tdBold,
                                { flex: 1.5, textAlign: 'right', color: '#10B981' },
                              ]}
                            >
                              {s.customerCount}
                            </Text>
                            <View style={{ flex: 1.5, alignItems: 'center' }}>
                              {onSelectStore && (
                                <TouchableOpacity
                                  style={styles.smallButton}
                                  onPress={() => onSelectStore(s.id)}
                                >
                                  <Text style={styles.smallButtonText}>View</Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <View style={styles.emptyContainer}>
                        <Text style={styles.emptyText}>No store customer counts recorded.</Text>
                      </View>
                    )}
                  </View>
                </View>
              </View>
            )}
          </>
        )}

        {/* TAB 3: TRANSACTIONS */}
        {tab === 'TRANSACTIONS' && (
          <>
            {txLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#AA001A" />
                <Text style={styles.loadingText}>Calculating transaction analytics...</Text>
              </View>
            ) : !txData ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No transaction analytics available.</Text>
              </View>
            ) : (
              <View style={styles.contentGrid}>
                {/* Transaction Financial KPIs */}
                <View style={styles.kpiRow}>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Total Transactions</Text>
                    <Text style={styles.kpiValue}>
                      {txData.totalTransactionsCount.toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.kpiSub}>
                      {txData.creditCount} Credit / {txData.debitCount} Debit
                    </Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Total Credit Given</Text>
                    <Text style={[styles.kpiValue, { color: '#10B981' }]}>
                      ₹{(txData.totalCreditMinor / 100).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </Text>
                    <Text style={styles.kpiSub}>Credit extended by merchants</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Total Payments / Debit</Text>
                    <Text style={[styles.kpiValue, { color: '#3B82F6' }]}>
                      ₹{(txData.totalDebitMinor / 100).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </Text>
                    <Text style={styles.kpiSub}>Collected payments</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Net Outstanding</Text>
                    <Text style={[styles.kpiValue, { color: '#AA001A' }]}>
                      ₹{(txData.netOutstandingMinor / 100).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </Text>
                    <Text style={styles.kpiSub}>
                      Avg: ₹{(txData.averageTransactionMinor / 100).toFixed(0)} • {txData.correctedCount} corrections
                    </Text>
                  </View>
                </View>

                {/* Daily/Weekly Volume Breakdown */}
                <View style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Icon name="credit" size={18} color="#AA001A" />
                    <Text style={styles.cardTitle}>Daily Transaction Volumes ({period})</Text>
                  </View>
                  {txData.dailyVolume && txData.dailyVolume.length > 0 ? (
                    <View style={styles.table}>
                      <View style={styles.tableHeaderRow}>
                        <Text style={[styles.th, { flex: 2 }]}>Date</Text>
                        <Text style={[styles.th, { flex: 2, textAlign: 'right' }]}>Credit (₹)</Text>
                        <Text style={[styles.th, { flex: 2, textAlign: 'right' }]}>Payment (₹)</Text>
                      </View>
                      {txData.dailyVolume.map((item, idx) => (
                        <View key={idx} style={styles.tableRow}>
                          <Text style={[styles.td, { flex: 2 }]}>{item.date}</Text>
                          <Text
                            style={[
                              styles.tdBold,
                              { flex: 2, textAlign: 'right', color: '#10B981' },
                            ]}
                          >
                            ₹{(item.creditMinor / 100).toFixed(2)}
                          </Text>
                          <Text
                            style={[
                              styles.tdBold,
                              { flex: 2, textAlign: 'right', color: '#3B82F6' },
                            ]}
                          >
                            ₹{(item.debitMinor / 100).toFixed(2)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <View style={styles.emptyContainer}>
                      <Text style={styles.emptyText}>No daily transaction records in this period.</Text>
                    </View>
                  )}
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const createStyles = (isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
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
      gap: 14,
      flex: 1,
      minWidth: 280,
    },
    iconCircle: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: isDark ? 'rgba(170, 0, 26, 0.15)' : '#FEF2F2',
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      fontSize: 20,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    headerSubtext: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
      marginTop: 2,
    },
    periodSelector: {
      flexDirection: 'row',
      backgroundColor: isDark ? '#0F172A' : '#F1F5F9',
      borderRadius: 8,
      padding: 3,
      gap: 2,
    },
    periodButton: {
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: 6,
    },
    periodButtonActive: {
      backgroundColor: '#AA001A',
    },
    periodButtonText: {
      fontSize: 12,
      fontWeight: '500',
      color: isDark ? '#94A3B8' : '#64748B',
    },
    periodButtonTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    tabBar: {
      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#334155' : '#E2E8F0',
      flexDirection: 'row',
      paddingHorizontal: 20,
      gap: 8,
    },
    tabItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 14,
      paddingHorizontal: 16,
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
    scrollArea: {
      flex: 1,
    },
    scrollInner: {
      padding: 24,
      gap: 20,
    },
    loadingContainer: {
      padding: 48,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 16,
    },
    loadingText: {
      fontSize: 14,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    emptyContainer: {
      padding: 32,
      alignItems: 'center',
    },
    emptyText: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    contentGrid: {
      gap: 20,
    },
    kpiRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 16,
    },
    kpiCard: {
      flex: 1,
      minWidth: 200,
      padding: 18,
      borderRadius: 12,
      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#E2E8F0',
    },
    kpiLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: isDark ? '#94A3B8' : '#64748B',
    },
    kpiValue: {
      fontSize: 24,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
      marginVertical: 4,
    },
    kpiSub: {
      fontSize: 12,
      color: isDark ? '#64748B' : '#94A3B8',
    },
    twoColumnGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 20,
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
    cardTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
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
      fontSize: 11,
      fontWeight: '700',
      color: isDark ? '#94A3B8' : '#64748B',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    tableRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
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
      fontWeight: '600',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    tdMuted: {
      fontSize: 11,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    barTrack: {
      height: 8,
      backgroundColor: isDark ? '#0F172A' : '#E2E8F0',
      borderRadius: 4,
      overflow: 'hidden',
    },
    barFill: {
      height: '100%',
      backgroundColor: '#AA001A',
      borderRadius: 4,
    },
    smallButton: {
      paddingVertical: 4,
      paddingHorizontal: 10,
      borderRadius: 6,
      backgroundColor: isDark ? '#334155' : '#F1F5F9',
    },
    smallButtonText: {
      fontSize: 12,
      fontWeight: '600',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
  });
