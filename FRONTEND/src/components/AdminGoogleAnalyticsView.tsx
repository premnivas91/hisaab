import React, { useState, useMemo } from 'react';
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
  GoogleAnalyticsConfigDTO,
  GoogleAnalyticsOverviewDTO,
  UpdateGoogleAnalyticsPayload,
} from '@hisaab/contracts';
import {
  fetchAdminGoogleAnalyticsConfig,
  connectAdminGoogleAnalytics,
  disconnectAdminGoogleAnalytics,
  fetchAdminGoogleAnalyticsOverview,
} from '../api/client';
import { Icon } from './primitives/Icon';

interface AdminGoogleAnalyticsViewProps {
  isDark: boolean;
}

export function AdminGoogleAnalyticsView({ isDark }: AdminGoogleAnalyticsViewProps) {
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();

  const [dateRange, setDateRange] = useState<'today' | '7D' | '30D' | '90D'>('30D');
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [disconnectModalOpen, setDisconnectModalOpen] = useState(false);

  // Form state
  const [propertyId, setPropertyId] = useState('');
  const [measurementId, setMeasurementId] = useState('');
  const [credentialsJson, setCredentialsJson] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // 1. Fetch Config
  const {
    data: configData,
    isLoading: configLoading,
    refetch: refetchConfig,
  } = useQuery<GoogleAnalyticsConfigDTO>({
    queryKey: ['admin', 'analytics', 'google', 'config'],
    queryFn: async () => {
      const res = await fetchAdminGoogleAnalyticsConfig();
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
  });

  // 2. Fetch Overview Data
  const {
    data: overviewData,
    isLoading: overviewLoading,
    isRefetching: overviewRefetching,
    refetch: refetchOverview,
  } = useQuery<GoogleAnalyticsOverviewDTO>({
    queryKey: ['admin', 'analytics', 'google', 'overview', dateRange],
    queryFn: async () => {
      const res = await fetchAdminGoogleAnalyticsOverview(dateRange);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
  });

  // 3. Connect Mutation
  const connectMutation = useMutation({
    mutationFn: async (payload: UpdateGoogleAnalyticsPayload) => {
      const res = await connectAdminGoogleAnalytics(payload);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'analytics', 'google'] });
      setConnectModalOpen(false);
      setFormError(null);
      setCredentialsJson('');
    },
    onError: (err: any) => {
      setFormError(err.message || 'Failed to connect Google Analytics 4');
    },
  });

  // 4. Disconnect Mutation
  const disconnectMutation = useMutation({
    mutationFn: async () => {
      const res = await disconnectAdminGoogleAnalytics();
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'analytics', 'google'] });
      setDisconnectModalOpen(false);
    },
    onError: (err: any) => {
      alert(err.message || 'Failed to disconnect Google Analytics');
    },
  });

  const handleOpenConnect = () => {
    if (configData) {
      setPropertyId(configData.propertyId || '');
      setMeasurementId(configData.measurementId || '');
    }
    setCredentialsJson('');
    setFormError(null);
    setConnectModalOpen(true);
  };

  const handleConnectSubmit = () => {
    setFormError(null);
    if (!propertyId.trim()) {
      setFormError('Property ID is required (e.g. 123456789)');
      return;
    }
    connectMutation.mutate({
      propertyId: propertyId.trim(),
      measurementId: measurementId.trim() || undefined,
      serviceAccountCredentials: credentialsJson.trim() || undefined,
    });
  };

  const styles = useMemo(() => createStyles(isDark), [isDark]);
  const isConnected = configData?.status === 'CONNECTED';

  return (
    <View style={styles.container}>
      {/* 1. TOP HEADER & CONNECTION STATUS BAR */}
      <View style={styles.headerBar}>
        <View style={styles.headerLeft}>
          <View style={styles.iconCircle}>
            <Icon name="bar-chart" size={20} color="#AA001A" />
          </View>
          <View>
            <View style={styles.titleRow}>
              <Text style={styles.headerTitle}>Google Analytics 4 (GA4)</Text>
              <View
                style={[
                  styles.statusBadge,
                  isConnected ? styles.statusBadgeConnected : styles.statusBadgeUnconfigured,
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeLabel,
                    isConnected
                      ? styles.statusBadgeTextConnected
                      : styles.statusBadgeTextUnconfigured,
                  ]}
                >
                  {isConnected ? 'GA4 CONNECTED' : 'NOT CONNECTED'}
                </Text>
              </View>
            </View>
            <Text style={styles.headerSubtext}>
              Real-time web traffic, acquisition sources, device demographics and audience engagement
            </Text>
          </View>
        </View>

        {/* Actions */}
        <View style={styles.headerActions}>
          {isConnected ? (
            <>
              <TouchableOpacity
                style={styles.refreshButton}
                onPress={() => refetchOverview()}
                disabled={overviewRefetching}
              >
                <Icon
                  name="refresh"
                  size={14}
                  color={isDark ? '#F1F5F9' : '#0F172A'}
                />
                <Text style={styles.refreshButtonText}>
                  {overviewRefetching ? 'Refreshing...' : 'Refresh'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.configButton} onPress={handleOpenConnect}>
                <Icon name="settings" size={14} color="#AA001A" />
                <Text style={styles.configButtonText}>Settings</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.disconnectButton}
                onPress={() => setDisconnectModalOpen(true)}
              >
                <Text style={styles.disconnectButtonText}>Disconnect</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity style={styles.connectPrimaryButton} onPress={handleOpenConnect}>
              <Icon name="plus" size={16} color="#FFFFFF" />
              <Text style={styles.connectPrimaryButtonText}>Connect GA4 Property</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* 2. FILTER & METRIC TIMEBAR */}
      <View style={styles.subBar}>
        <View style={styles.subBarMeta}>
          {isConnected && (
            <Text style={styles.cacheNotice}>
              Property: <Text style={styles.cacheNoticeBold}>{configData?.propertyId}</Text>
              {configData?.measurementId && (
                <> • Measurement: <Text style={styles.cacheNoticeBold}>{configData.measurementId}</Text></>
              )}
              {configData?.lastSyncAt && (
                <> • Synced: {new Date(configData.lastSyncAt).toLocaleTimeString('en-IN')}</>
              )}
            </Text>
          )}
        </View>

        {/* Date Range Selector */}
        <View style={styles.dateRangePicker}>
          {(['today', '7D', '30D', '90D'] as const).map((range) => (
            <TouchableOpacity
              key={range}
              style={[
                styles.rangeButton,
                dateRange === range && styles.rangeButtonActive,
              ]}
              onPress={() => setDateRange(range)}
            >
              <Text
                style={[
                  styles.rangeButtonText,
                  dateRange === range && styles.rangeButtonTextActive,
                ]}
              >
                {range === 'today' ? 'Today' : range === '7D' ? 'Last 7 Days' : range === '30D' ? 'Last 30 Days' : 'Last 90 Days'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* 3. MAIN ANALYTICS CONTENT */}
      <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollInner}>
        {overviewLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#AA001A" />
            <Text style={styles.loadingText}>Fetching GA4 metrics report from Google API...</Text>
          </View>
        ) : !overviewData ? (
          <View style={styles.emptyContainer}>
            <Icon name="bar-chart" size={48} color={isDark ? '#64748B' : '#94A3B8'} />
            <Text style={styles.emptyTitle}>Google Analytics 4 is not configured</Text>
            <Text style={styles.emptyText}>
              Connect your GA4 Property ID and Service Account credentials to monitor website traffic,
              active sessions, and landing page conversions directly inside Hisaab Super Admin.
            </Text>
            <TouchableOpacity style={styles.connectPrimaryButton} onPress={handleOpenConnect}>
              <Icon name="plus" size={16} color="#FFFFFF" />
              <Text style={styles.connectPrimaryButtonText}>Connect Google Analytics 4</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.contentGrid}>
            {/* KPI STATS ROW */}
            <View style={styles.kpiRow}>
              <View style={styles.kpiCard}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiLabel}>Active Users</Text>
                  <Icon name="users" size={16} color="#3B82F6" />
                </View>
                <Text style={styles.kpiValue}>
                  {overviewData.traffic.activeUsers.toLocaleString('en-IN')}
                </Text>
                <Text style={styles.kpiSub}>Unique visitors in period</Text>
              </View>

              <View style={styles.kpiCard}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiLabel}>Total Sessions</Text>
                  <Icon name="activity" size={16} color="#10B981" />
                </View>
                <Text style={styles.kpiValue}>
                  {overviewData.traffic.sessions.toLocaleString('en-IN')}
                </Text>
                <Text style={styles.kpiSub}>User navigation sessions</Text>
              </View>

              <View style={styles.kpiCard}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiLabel}>Page / Screen Views</Text>
                  <Icon name="eye" size={16} color="#F59E0B" />
                </View>
                <Text style={styles.kpiValue}>
                  {overviewData.traffic.screenPageViews.toLocaleString('en-IN')}
                </Text>
                <Text style={styles.kpiSub}>Total page impressions</Text>
              </View>

              <View style={styles.kpiCard}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiLabel}>Avg Engagement Duration</Text>
                  <Icon name="calendar" size={16} color="#8B5CF6" />
                </View>
                <Text style={styles.kpiValue}>
                  {Math.round(overviewData.traffic.averageEngagementTimeSeconds)}s
                </Text>
                <Text style={styles.kpiSub}>Time spent per session</Text>
              </View>

              <View style={styles.kpiCard}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiLabel}>Engagement Rate</Text>
                  <Icon name="alert" size={16} color="#AA001A" />
                </View>
                <Text style={styles.kpiValue}>
                  {(overviewData.traffic.engagementRate * 100).toFixed(1)}%
                </Text>
                <Text style={styles.kpiSub}>Engaged sessions ratio</Text>
              </View>
            </View>

            {/* TWO COLUMNS: TRAFFIC SOURCES & TOP PAGES */}
            <View style={styles.twoColumnGrid}>
              {/* Traffic Sources */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Icon name="globe" size={18} color="#AA001A" />
                  <Text style={styles.cardTitle}>Traffic Acquisition Channels</Text>
                </View>
                {overviewData.trafficSources && overviewData.trafficSources.length > 0 ? (
                  <View style={styles.table}>
                    <View style={styles.tableHeaderRow}>
                      <Text style={[styles.th, { flex: 3 }]}>Source / Medium</Text>
                      <Text style={[styles.th, { flex: 1.5, textAlign: 'right' }]}>Users</Text>
                      <Text style={[styles.th, { flex: 1.5, textAlign: 'right' }]}>Sessions</Text>
                    </View>
                    {overviewData.trafficSources.map((item, idx) => (
                      <View key={idx} style={styles.tableRow}>
                        <View style={{ flex: 3 }}>
                          <Text style={styles.tdBold}>{item.source}</Text>
                        </View>
                        <Text style={[styles.td, { flex: 1.5, textAlign: 'right' }]}>
                          {item.users.toLocaleString('en-IN')}
                        </Text>
                        <Text
                          style={[
                            styles.tdBold,
                            { flex: 1.5, textAlign: 'right', color: '#3B82F6' },
                          ]}
                        >
                          {item.sessions.toLocaleString('en-IN')}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.noDataBox}>
                    <Text style={styles.noDataText}>No source attribution data in this date range.</Text>
                  </View>
                )}
              </View>

              {/* Top Pages */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Icon name="receipt" size={18} color="#AA001A" />
                  <Text style={styles.cardTitle}>Top Visited Pages & Routes</Text>
                </View>
                {overviewData.pages && overviewData.pages.length > 0 ? (
                  <View style={styles.table}>
                    <View style={styles.tableHeaderRow}>
                      <Text style={[styles.th, { flex: 3 }]}>Page Path</Text>
                      <Text style={[styles.th, { flex: 1.5, textAlign: 'right' }]}>Views</Text>
                      <Text style={[styles.th, { flex: 1.5, textAlign: 'right' }]}>Users</Text>
                    </View>
                    {overviewData.pages.map((page, idx) => (
                      <View key={idx} style={styles.tableRow}>
                        <View style={{ flex: 3 }}>
                          <Text style={styles.tdBold} numberOfLines={1}>
                            {page.path}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.tdBold,
                            { flex: 1.5, textAlign: 'right', color: '#10B981' },
                          ]}
                        >
                          {page.views.toLocaleString('en-IN')}
                        </Text>
                        <Text style={[styles.td, { flex: 1.5, textAlign: 'right' }]}>
                          {page.activeUsers.toLocaleString('en-IN')}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.noDataBox}>
                    <Text style={styles.noDataText}>No page views recorded in this date range.</Text>
                  </View>
                )}
              </View>
            </View>

            {/* TWO COLUMNS: DEVICES & GEOGRAPHY */}
            <View style={styles.twoColumnGrid}>
              {/* Devices */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Icon name="phone" size={18} color="#AA001A" />
                  <Text style={styles.cardTitle}>Device Breakdown</Text>
                </View>
                {overviewData.devices && overviewData.devices.length > 0 ? (
                  <View style={styles.deviceList}>
                    {overviewData.devices.map((dev, idx) => (
                      <View key={idx} style={styles.deviceRow}>
                        <View style={styles.deviceLabelCol}>
                          <Text style={styles.deviceCategory}>{dev.category.toUpperCase()}</Text>
                          <Text style={styles.deviceCount}>
                            {dev.users.toLocaleString('en-IN')} visitors
                          </Text>
                        </View>
                        <View style={styles.deviceBarContainer}>
                          <View
                            style={[
                              styles.deviceBar,
                              { width: `${Math.min(100, Math.max(5, dev.percentage))}%` },
                            ]}
                          />
                        </View>
                        <Text style={styles.devicePercentage}>{dev.percentage.toFixed(1)}%</Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.noDataBox}>
                    <Text style={styles.noDataText}>No device metrics recorded.</Text>
                  </View>
                )}
              </View>

              {/* Geography */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Icon name="store" size={18} color="#AA001A" />
                  <Text style={styles.cardTitle}>Geographic Distribution (Top Countries)</Text>
                </View>
                {overviewData.geo && overviewData.geo.length > 0 ? (
                  <View style={styles.table}>
                    <View style={styles.tableHeaderRow}>
                      <Text style={[styles.th, { flex: 3 }]}>Country</Text>
                      <Text style={[styles.th, { flex: 2, textAlign: 'right' }]}>Users</Text>
                      <Text style={[styles.th, { flex: 1.5, textAlign: 'right' }]}>Share</Text>
                    </View>
                    {overviewData.geo.map((geo, idx) => (
                      <View key={idx} style={styles.tableRow}>
                        <Text style={[styles.tdBold, { flex: 3 }]}>{geo.country}</Text>
                        <Text
                          style={[
                            styles.tdBold,
                            { flex: 2, textAlign: 'right', color: '#AA001A' },
                          ]}
                        >
                          {geo.users.toLocaleString('en-IN')}
                        </Text>
                        <Text style={[styles.td, { flex: 1.5, textAlign: 'right' }]}>
                          {geo.percentage.toFixed(1)}%
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.noDataBox}>
                    <Text style={styles.noDataText}>No regional traffic recorded.</Text>
                  </View>
                )}
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {/* 4. CONNECT / SETTINGS MODAL */}
      {connectModalOpen && (
        <Modal
          visible={true}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setConnectModalOpen(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderTitleGroup}>
                  <Icon name="bar-chart" size={20} color="#AA001A" />
                  <Text style={styles.modalTitle}>Connect Google Analytics 4 (GA4)</Text>
                </View>
                <TouchableOpacity onPress={() => setConnectModalOpen(false)}>
                  <Icon name="close" size={20} color={isDark ? '#94A3B8' : '#64748B'} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalBody}>
                <Text style={styles.modalDesc}>
                  Enter your Google Cloud Service Account details with read access to your GA4
                  property to automatically pull real-time audience and traffic analytics.
                </Text>

                {formError && (
                  <View style={styles.errorBanner}>
                    <Icon name="alert-circle" size={16} color="#EF4444" />
                    <Text style={styles.errorBannerText}>{formError}</Text>
                  </View>
                )}

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>GA4 Property ID *</Text>
                  <TextInput
                    style={styles.input}
                    value={propertyId}
                    onChangeText={setPropertyId}
                    placeholder="e.g. 345892104 (Numeric Property ID)"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                  <Text style={styles.formHelp}>
                    Found in Google Analytics Admin &gt; Property Settings &gt; Property Details.
                  </Text>
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Measurement ID (Web Stream)</Text>
                  <TextInput
                    style={styles.input}
                    value={measurementId}
                    onChangeText={setMeasurementId}
                    placeholder="e.g. G-XXXXXXXXXX"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Service Account Credentials (JSON Key)</Text>
                  <TextInput
                    style={[styles.input, { height: 120, fontFamily: 'monospace' }]}
                    value={credentialsJson}
                    onChangeText={setCredentialsJson}
                    multiline
                    placeholder={`{\n  "type": "service_account",\n  "private_key": "-----BEGIN PRIVATE KEY-----..."\n}`}
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                  <Text style={styles.formHelp}>
                    Private key is encrypted at rest and never exposed back in any API responses.
                  </Text>
                </View>
              </ScrollView>

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.secondaryButton}
                  onPress={() => setConnectModalOpen(false)}
                >
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.primaryButton, connectMutation.isPending && styles.buttonDisabled]}
                  disabled={connectMutation.isPending}
                  onPress={handleConnectSubmit}
                >
                  {connectMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Icon name="check" size={16} color="#FFFFFF" />
                      <Text style={styles.primaryButtonText}>Save & Connect GA4</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* 5. DISCONNECT CONFIRM MODAL */}
      {disconnectModalOpen && (
        <Modal
          visible={true}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setDisconnectModalOpen(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderTitleGroup}>
                  <Icon name="alert" size={20} color="#EF4444" />
                  <Text style={styles.modalTitle}>Disconnect Google Analytics</Text>
                </View>
                <TouchableOpacity onPress={() => setDisconnectModalOpen(false)}>
                  <Icon name="close" size={20} color={isDark ? '#94A3B8' : '#64748B'} />
                </TouchableOpacity>
              </View>

              <View style={styles.modalBody}>
                <Text style={styles.modalDesc}>
                  Are you sure you want to disconnect Google Analytics 4? This will purge cached
                  traffic metrics and remove property credentials from the admin console.
                </Text>
              </View>

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.secondaryButton}
                  onPress={() => setDisconnectModalOpen(false)}
                >
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.primaryButton,
                    { backgroundColor: '#EF4444' },
                    disconnectMutation.isPending && styles.buttonDisabled,
                  ]}
                  disabled={disconnectMutation.isPending}
                  onPress={() => disconnectMutation.mutate()}
                >
                  {disconnectMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryButtonText}>Confirm Disconnect</Text>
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
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flexWrap: 'wrap',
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
    statusBadge: {
      paddingVertical: 3,
      paddingHorizontal: 10,
      borderRadius: 12,
    },
    statusBadgeLabel: {
      fontSize: 11,
      fontWeight: '700',
    },
    statusBadgeConnected: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.2)' : '#D1FAE5',
    },
    statusBadgeTextConnected: {
      color: '#10B981',
      fontSize: 11,
      fontWeight: '700',
    },
    statusBadgeUnconfigured: {
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.2)' : '#E2E8F0',
    },
    statusBadgeTextUnconfigured: {
      color: isDark ? '#94A3B8' : '#64748B',
      fontSize: 11,
      fontWeight: '700',
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    refreshButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 7,
      paddingHorizontal: 12,
      borderRadius: 6,
      backgroundColor: isDark ? '#334155' : '#F1F5F9',
    },
    refreshButtonText: {
      fontSize: 13,
      fontWeight: '600',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    configButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 7,
      paddingHorizontal: 12,
      borderRadius: 6,
      backgroundColor: isDark ? 'rgba(170, 0, 26, 0.15)' : '#FEF2F2',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(170, 0, 26, 0.3)' : '#FCA5A5',
    },
    configButtonText: {
      fontSize: 13,
      fontWeight: '600',
      color: '#AA001A',
    },
    disconnectButton: {
      paddingVertical: 7,
      paddingHorizontal: 12,
      borderRadius: 6,
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEF2F2',
      borderWidth: 1,
      borderColor: isDark ? '#EF4444' : '#FECACA',
    },
    disconnectButtonText: {
      fontSize: 13,
      fontWeight: '600',
      color: '#EF4444',
    },
    connectPrimaryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: '#AA001A',
      paddingVertical: 8,
      paddingHorizontal: 16,
      borderRadius: 8,
    },
    connectPrimaryButtonText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '600',
    },
    subBar: {
      paddingHorizontal: 24,
      paddingVertical: 12,
      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#334155' : '#E2E8F0',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 12,
    },
    subBarMeta: {
      flex: 1,
    },
    cacheNotice: {
      fontSize: 12,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    cacheNoticeBold: {
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    dateRangePicker: {
      flexDirection: 'row',
      backgroundColor: isDark ? '#0F172A' : '#F1F5F9',
      borderRadius: 8,
      padding: 3,
      gap: 2,
    },
    rangeButton: {
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: 6,
    },
    rangeButtonActive: {
      backgroundColor: '#AA001A',
    },
    rangeButtonText: {
      fontSize: 12,
      fontWeight: '500',
      color: isDark ? '#94A3B8' : '#64748B',
    },
    rangeButtonTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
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
      padding: 48,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 16,
      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#E2E8F0',
      maxWidth: 600,
      alignSelf: 'center',
      marginVertical: 40,
    },
    emptyTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
      textAlign: 'center',
    },
    emptyText: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
      textAlign: 'center',
      lineHeight: 20,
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
      minWidth: 180,
      padding: 16,
      borderRadius: 12,
      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#E2E8F0',
    },
    kpiCardHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6,
    },
    kpiLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: isDark ? '#94A3B8' : '#64748B',
    },
    kpiValue: {
      fontSize: 24,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    kpiSub: {
      fontSize: 11,
      color: isDark ? '#64748B' : '#94A3B8',
      marginTop: 2,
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
    deviceList: {
      gap: 14,
    },
    deviceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    deviceLabelCol: {
      width: 100,
    },
    deviceCategory: {
      fontSize: 12,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    deviceCount: {
      fontSize: 11,
      color: isDark ? '#94A3B8' : '#64748B',
    },
    deviceBarContainer: {
      flex: 1,
      height: 10,
      backgroundColor: isDark ? '#0F172A' : '#E2E8F0',
      borderRadius: 5,
      overflow: 'hidden',
    },
    deviceBar: {
      height: '100%',
      backgroundColor: '#AA001A',
      borderRadius: 5,
    },
    devicePercentage: {
      width: 48,
      fontSize: 12,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
      textAlign: 'right',
    },
    noDataBox: {
      padding: 24,
      alignItems: 'center',
    },
    noDataText: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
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
      maxWidth: 520,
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
    modalBody: {
      padding: 20,
      maxHeight: 460,
    },
    modalDesc: {
      fontSize: 13,
      color: isDark ? '#94A3B8' : '#64748B',
      lineHeight: 19,
      marginBottom: 16,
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
    formGroup: {
      marginBottom: 14,
    },
    formLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: isDark ? '#F1F5F9' : '#0F172A',
      marginBottom: 6,
    },
    formHelp: {
      fontSize: 11,
      color: isDark ? '#64748B' : '#94A3B8',
      marginTop: 4,
    },
    input: {
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontSize: 13,
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
    primaryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: '#AA001A',
      paddingVertical: 9,
      paddingHorizontal: 18,
      borderRadius: 8,
    },
    primaryButtonText: {
      color: '#FFFFFF',
      fontWeight: '600',
      fontSize: 13,
    },
    secondaryButton: {
      paddingVertical: 9,
      paddingHorizontal: 16,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
      backgroundColor: 'transparent',
    },
    secondaryButtonText: {
      color: isDark ? '#F1F5F9' : '#0F172A',
      fontWeight: '500',
      fontSize: 13,
    },
    buttonDisabled: {
      opacity: 0.5,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEE2E2',
      borderColor: '#EF4444',
      borderWidth: 1,
      borderRadius: 8,
      padding: 10,
      marginBottom: 14,
    },
    errorBannerText: {
      fontSize: 12,
      color: '#EF4444',
    },
  });
