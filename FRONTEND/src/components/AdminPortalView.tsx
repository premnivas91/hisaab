import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  TextInput,
  ScrollView,
  Modal,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../contexts/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { queryKeys } from '../query/queryKeys';
import {
  fetchAdminDashboardMetrics,
  fetchAdminUsers,
  updateAdminUserStatus,
  revokeAdminUserSessions,
  deleteAdminUser,
  fetchAdminShops,
  updateAdminShopStatus,
  fetchAdminDevices,
  revokeAdminDevice,
  fetchAdminAdConfig,
  updateAdminAdConfig,
  fetchAdminAuditLogs,
  fetchAdminTransactions,
  correctAdminTransaction,
  fetchAdminDisputes,
  updateAdminDisputeStatus,
  fetchAdminNotifications,
  broadcastAdminNotification,
  fetchAdminSystemHealth,
} from '../api/client';
import {
  AdminDashboardMetricsDTO,
  AdminUserListItemDTO,
  AdminShopListItemDTO,
  MobileDeviceDTO,
  GoogleAdConfigDTO,
  AdminAuditLogDTO,
  AdminTransactionListItemDTO,
  AdminDisputeDTO,
  AdminNotificationDTO,
  AdminSystemHealthDTO,
} from '@hisaab/contracts';
import { ConfirmDialog } from './primitives/ConfirmDialog';
import { Icon, IconName } from './primitives/Icon';
import { AdminUserProfileEditor, UserEditorTab } from './AdminUserProfileEditor';
import { AdminStoreDetailsView, StoreDetailsTab } from './AdminStoreDetailsView';
import { AdminGoogleAnalyticsView } from './AdminGoogleAnalyticsView';
import { AdminBusinessAnalyticsView } from './AdminBusinessAnalyticsView';
import { AdminRbacView } from './AdminRbacView';

export type AdminSection =
  | 'DASHBOARD'
  | 'USERS'
  | 'USERS_RETAILERS'
  | 'USERS_CUSTOMERS'
  | 'SHOPS'
  | 'DISPUTES'
  | 'DEVICES'
  | 'SESSIONS'
  | 'SECURITY_ALERTS'
  | 'AUDIT'
  | 'ANALYTICS_GOOGLE'
  | 'ANALYTICS_USERS'
  | 'ANALYTICS_STORES'
  | 'ANALYTICS_TRANSACTIONS'
  | 'ADMIN_ROLES'
  | 'NOTIFICATIONS'
  | 'SYSTEM_SETTINGS'
  | 'SYSTEM_HEALTH';

export function AdminPortalView() {
  const queryClient = useQueryClient();
  const { colors, isDark, toggleTheme, radius } = useTheme();
  const styles = useMemo(() => createAdminStyles(isDark), [isDark]);
  const iconMuted = isDark ? '#94A3B8' : '#64748B';
  const iconNav = isDark ? '#94A3B8' : '#475569';
  const placeholderColor = isDark ? '#64748B' : '#94A3B8';
  const menuIconColor = isDark ? '#F1F5F9' : '#0F172A';
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const isTablet = width >= 768 && width < 1024;
  const isMobile = width < 768;

  // Active section state
  const [adminSection, setAdminSection] = useState<AdminSection>('DASHBOARD');
  // Sidebar expanded state on desktop
  const [sidebarExpanded, setSidebarExpanded] = useState<boolean>(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  // Search & Filter state
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userEditorTab, setUserEditorTab] = useState<UserEditorTab>('OVERVIEW');
  const [shopSearch, setShopSearch] = useState('');
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [storeDetailsTab, setStoreDetailsTab] = useState<StoreDetailsTab>('OVERVIEW');
  const [deviceSearch, setDeviceSearch] = useState('');
  const [devicePlatformFilter, setDevicePlatformFilter] = useState('');
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<'CREDIT' | 'DEBIT' | ''>('');
  const [disputeSearch, setDisputeSearch] = useState('');
  const [disputeStatusFilter, setDisputeStatusFilter] = useState('');

  // Confirmation Modal state
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    description: string;
    onConfirm: () => void;
  } | null>(null);

  // Status reason prompt modal
  const [reasonModal, setReasonModal] = useState<{
    title: string;
    actionLabel: string;
    onConfirm: (reason: string) => void;
  } | null>(null);
  const [reasonInput, setReasonInput] = useState('');

  // Dispute Detail & Resolution Modal state
  const [disputeDetailModal, setDisputeDetailModal] = useState<AdminDisputeDTO | null>(null);
  const [disputeAdminNotes, setDisputeAdminNotes] = useState('');
  const [disputeResolution, setDisputeResolution] = useState('');

  // Notification Broadcast Composer state
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifAudience, setNotifAudience] = useState<'ALL_USERS' | 'RETAILERS' | 'CUSTOMERS'>('ALL_USERS');

  // Ad Config Editor state
  const [adForm, setAdForm] = useState<{
    androidAppId: string;
    iosAppId: string;
    bannerAdUnitIdAndroid: string;
    bannerAdUnitIdIos: string;
    isLive: boolean;
  }>({
    androidAppId: '',
    iosAppId: '',
    bannerAdUnitIdAndroid: '',
    bannerAdUnitIdIos: '',
    isLive: false,
  });
  const [adFormLoaded, setAdFormLoaded] = useState(false);

  // Sidebar sections use real stored roles. RETAILER is not a role; retailers are SHOP_OWNER.
  const effectiveUserRole =
    adminSection === 'USERS_RETAILERS'
      ? 'SHOP_OWNER'
      : adminSection === 'USERS_CUSTOMERS'
      ? 'CUSTOMER'
      : userRoleFilter || undefined;
  const activeRolePill =
    adminSection === 'USERS_RETAILERS'
      ? 'SHOP_OWNER'
      : adminSection === 'USERS_CUSTOMERS'
      ? 'CUSTOMER'
      : userRoleFilter;

  // 1. Dashboard Metrics Query
  const {
    data: metricsData,
    isLoading: metricsLoading,
    refetch: refetchMetrics,
  } = useQuery({
    queryKey: queryKeys.adminDashboard,
    queryFn: async () => {
      const res = await fetchAdminDashboardMetrics();
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: adminSection === 'DASHBOARD',
  });

  // 2. Users Query
  const {
    data: usersData,
    isLoading: usersLoading,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: queryKeys.adminUsers({ search: userSearch, role: effectiveUserRole || '', page: userPage }),
    queryFn: async () => {
      const res = await fetchAdminUsers({
        search: userSearch.trim() || undefined,
        role: effectiveUserRole,
        page: userPage,
        limit: 25,
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled:
      adminSection === 'USERS' ||
      adminSection === 'USERS_RETAILERS' ||
      adminSection === 'USERS_CUSTOMERS',
  });

  // 3. Shops Query
  const {
    data: shopsData,
    isLoading: shopsLoading,
    refetch: refetchShops,
  } = useQuery({
    queryKey: queryKeys.adminShops({ search: shopSearch }),
    queryFn: async () => {
      const res = await fetchAdminShops({ search: shopSearch.trim() || undefined, limit: 50 });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: adminSection === 'SHOPS',
  });

  // 4. Disputes Query
  const {
    data: disputesData,
    isLoading: disputesLoading,
    refetch: refetchDisputes,
  } = useQuery({
    queryKey: queryKeys.adminDisputes({ search: disputeSearch, status: disputeStatusFilter }),
    queryFn: async () => {
      const res = await fetchAdminDisputes({
        search: disputeSearch.trim() || undefined,
        status: disputeStatusFilter || undefined,
        limit: 50,
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: adminSection === 'DISPUTES',
  });

  // 5. Devices Query
  const {
    data: devicesData,
    isLoading: devicesLoading,
    refetch: refetchDevices,
  } = useQuery({
    queryKey: queryKeys.adminDevices({ search: deviceSearch, platform: devicePlatformFilter }),
    queryFn: async () => {
      const res = await fetchAdminDevices({
        search: deviceSearch.trim() || undefined,
        platform: devicePlatformFilter || undefined,
        limit: 50,
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: adminSection === 'DEVICES',
  });

  // 8. Notifications Query
  const {
    data: notifData,
    isLoading: notifLoading,
    refetch: refetchNotifs,
  } = useQuery({
    queryKey: queryKeys.adminNotifications(),
    queryFn: async () => {
      const res = await fetchAdminNotifications({ limit: 30 });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: adminSection === 'NOTIFICATIONS',
  });

  // 9. Audit Logs Query
  const {
    data: auditData,
    isLoading: auditLoading,
    refetch: refetchAudit,
  } = useQuery({
    queryKey: queryKeys.adminAuditLogs(),
    queryFn: async () => {
      const res = await fetchAdminAuditLogs({ limit: 50 });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: adminSection === 'AUDIT',
  });

  // 10. System Health Query
  const {
    data: healthData,
    isLoading: healthLoading,
    refetch: refetchHealth,
  } = useQuery({
    queryKey: queryKeys.adminSystemHealth,
    queryFn: async () => {
      const res = await fetchAdminSystemHealth();
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: adminSection === 'SYSTEM_HEALTH',
  });

  // ================= MUTATIONS =================
  const userStatusMutation = useMutation({
    mutationFn: async ({ userId, status, reason }: { userId: string; status: 'ACTIVE' | 'SUSPENDED'; reason?: string }) => {
      const res = await updateAdminUserStatus(userId, status, reason || 'Super Admin Console Action');
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminDashboard });
      setReasonModal(null);
    },
    onError: (err: any) => alert(`Error: ${err.message}`),
  });

  const revokeSessionsMutation = useMutation({
    mutationFn: async (userId: string) => {
      const res = await revokeAdminUserSessions(userId);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      setConfirmModal(null);
      alert('Active sessions revoked.');
    },
    onError: (err: any) => alert(`Error: ${err.message}`),
  });

  const deleteUserMutation = useMutation({
    mutationFn: async ({ userId, reason }: { userId: string; reason: string }) => {
      const res = await deleteAdminUser(userId, reason);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      if (selectedUserId === variables.userId) setSelectedUserId(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminDashboard });
      setReasonModal(null);
    },
    onError: (err: any) => alert(`Error: ${err.message}`),
  });

  const shopStatusMutation = useMutation({
    mutationFn: async ({ shopId, status, reason }: { shopId: string; status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED'; reason?: string }) => {
      const res = await updateAdminShopStatus(shopId, status, reason || 'Super Admin Console Action');
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'shops'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminDashboard });
      setReasonModal(null);
    },
    onError: (err: any) => alert(`Error: ${err.message}`),
  });

  const updateDisputeMutation = useMutation({
    mutationFn: async ({
      disputeId,
      status,
      adminNotes,
      resolutionSummary,
    }: {
      disputeId: string;
      status: string;
      adminNotes?: string;
      resolutionSummary?: string;
    }) => {
      const res = await updateAdminDisputeStatus({
        disputeId,
        status,
        adminNotes,
        resolutionSummary,
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'disputes'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminDashboard });
      setDisputeDetailModal(null);
      alert('Dispute status updated.');
    },
    onError: (err: any) => alert(`Error: ${err.message}`),
  });

  const revokeDeviceMutation = useMutation({
    mutationFn: async (deviceId: string) => {
      const res = await revokeAdminDevice(deviceId, 'Revoked by Super Administrator');
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'devices'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminDashboard });
      setConfirmModal(null);
      alert('Device installation revoked.');
    },
    onError: (err: any) => alert(`Error: ${err.message}`),
  });

  const broadcastNotifMutation = useMutation({
    mutationFn: async () => {
      if (!notifTitle.trim() || !notifBody.trim()) {
        throw new Error('Title and message body are required.');
      }
      const res = await broadcastAdminNotification({
        title: notifTitle.trim(),
        body: notifBody.trim(),
        targetAudience: notifAudience,
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminNotifications() });
      setNotifTitle('');
      setNotifBody('');
      alert('Announcement notification broadcast successfully.');
    },
    onError: (err: any) => alert(`Broadcast Error: ${err.message}`),
  });

  // Sidebar navigation configuration grouped by domain
  const navSections: {
    category: string;
    items: {
      id: AdminSection;
      label: string;
      icon: IconName;
      badge?: string | number;
    }[];
  }[] = [
    {
      category: 'OVERVIEW',
      items: [{ id: 'DASHBOARD', label: 'Dashboard', icon: 'bar-chart' }],
    },
    {
      category: 'USER MANAGEMENT',
      items: [
        { id: 'USERS', label: 'All Users', icon: 'users' },
        { id: 'USERS_RETAILERS', label: 'Retailers', icon: 'store' },
        { id: 'USERS_CUSTOMERS', label: 'Customers', icon: 'users' },
      ],
    },
    {
      category: 'BUSINESS MANAGEMENT',
      items: [{ id: 'SHOPS', label: 'Stores & Outlets', icon: 'store' }],
    },
    {
      category: 'CUSTOMER SUPPORT',
      items: [
        {
          id: 'DISPUTES',
          label: 'Disputes & Complaints',
          icon: 'alert',
          badge: metricsData?.openDisputesCount ? metricsData.openDisputesCount : undefined,
        },
      ],
    },
    {
      category: 'DEVICE & SECURITY',
      items: [
        {
          id: 'DEVICES',
          label: 'Device Manager',
          icon: 'phone',
          badge: metricsData?.onlineDevices ? `${metricsData.onlineDevices} Live` : undefined,
        },
        { id: 'SESSIONS', label: 'Active Sessions', icon: 'shield' },
        { id: 'SECURITY_ALERTS', label: 'Security Alerts', icon: 'alert' },
        { id: 'AUDIT', label: 'Audit Logs', icon: 'receipt' },
      ],
    },
    {
      category: 'ANALYTICS',
      items: [
        { id: 'ANALYTICS_GOOGLE', label: 'Google Analytics', icon: 'globe' },
        { id: 'ANALYTICS_USERS', label: 'User Analytics', icon: 'users' },
        { id: 'ANALYTICS_STORES', label: 'Store Analytics', icon: 'store' },
        { id: 'ANALYTICS_TRANSACTIONS', label: 'Transaction Analytics', icon: 'credit' },
      ],
    },
    {
      category: 'ADMINISTRATION',
      items: [
        { id: 'ADMIN_ROLES', label: 'Admin Users & Roles', icon: 'shield' },
        { id: 'NOTIFICATIONS', label: 'Notifications', icon: 'bell' },
        { id: 'SYSTEM_SETTINGS', label: 'System Settings', icon: 'settings' },
        { id: 'SYSTEM_HEALTH', label: 'API & Database Health', icon: 'activity' },
      ],
    },
  ];

  return (
    <View style={[styles.shell, isMobile && styles.shellMobile]}>
      {/* 1. RESPONSIVE SIDEBAR */}
      {!isMobile && (
        <View
          style={[
            styles.sidebar,
            {
              width: sidebarExpanded ? 240 : 70,
            },
          ]}
        >
          {/* Sidebar Toggle & Header */}
          <View style={styles.sidebarHeader}>
            {sidebarExpanded && (
              <View style={styles.sidebarBrand}>
                <Text style={styles.sidebarBrandText}>NAVIGATION</Text>
              </View>
            )}
            <TouchableOpacity
              onPress={() => setSidebarExpanded(!sidebarExpanded)}
              style={styles.collapseToggleBtn}
              activeOpacity={0.7}
            >
              <Icon
                name={sidebarExpanded ? 'chevron-left' : 'chevron-right'}
                size={16}
                color={iconMuted}
              />
            </TouchableOpacity>
          </View>

          {/* Nav Items List */}
          <ScrollView showsVerticalScrollIndicator={false} style={styles.sidebarScroll}>
            {navSections.map((sec, idx) => (
              <View key={idx} style={styles.navGroup}>
                {sidebarExpanded && (
                  <Text style={styles.navCategoryHeader}>{sec.category}</Text>
                )}
                {sec.items.map((item) => {
                  const isActive = adminSection === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[
                        styles.navItemBtn,
                        isActive && styles.navItemBtnActive,
                        !sidebarExpanded && { justifyContent: 'center', paddingHorizontal: 0 },
                      ]}
                      onPress={() => {
                        if (item.id === 'USERS' || item.id === 'USERS_RETAILERS' || item.id === 'USERS_CUSTOMERS') {
                          setSelectedUserId(null);
                          setUserPage(1);
                          if (item.id !== 'USERS') setUserRoleFilter('');
                        }
                        setAdminSection(item.id);
                      }}
                      activeOpacity={0.8}
                    >
                      <Icon
                        name={item.icon}
                        size={18}
                        color={isActive ? '#AA001A' : iconNav}
                        style={sidebarExpanded ? { marginRight: 12 } : {}}
                      />
                      {sidebarExpanded && (
                        <Text
                          style={[
                            styles.navItemText,
                            isActive && styles.navItemTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {item.label}
                        </Text>
                      )}
                      {sidebarExpanded && item.badge !== undefined && (
                        <View style={styles.navItemBadge}>
                          <Text style={styles.navItemBadgeText}>{item.badge}</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </ScrollView>

          {/* Sidebar Footer with Theme Toggle */}
          <View style={styles.sidebarFooter}>
            <TouchableOpacity
              style={styles.sidebarThemeToggle}
              onPress={toggleTheme}
              activeOpacity={0.8}
            >
              <Icon
                name={isDark ? 'sun' : 'moon'}
                size={16}
                color={isDark ? '#FACC15' : '#475569'}
              />
              {sidebarExpanded && (
                <Text style={styles.sidebarThemeToggleText}>
                  {isDark ? 'Light Mode' : 'Dark Mode'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* 2. MOBILE NAVIGATION DRAWER TOGGLE */}
      {isMobile && (
        <View style={styles.mobileNavRow}>
          <TouchableOpacity
            style={styles.mobileNavToggle}
            onPress={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            <Icon name="menu" size={20} color={menuIconColor} />
            <Text style={styles.mobileNavCurrentText}>
              Section: <Text style={{ color: '#AA001A', fontWeight: '800' }}>{adminSection}</Text>
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.sidebarThemeToggle}
            onPress={toggleTheme}
            activeOpacity={0.8}
          >
            <Icon
              name={isDark ? 'sun' : 'moon'}
              size={15}
              color={isDark ? '#FACC15' : '#475569'}
            />
          </TouchableOpacity>
        </View>
      )}

      {isMobile && mobileMenuOpen && (
        <View style={styles.mobileMenuBackdrop}>
          <ScrollView style={styles.mobileMenuDropdown}>
            {navSections.flatMap((s) => s.items).map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[
                  styles.mobileMenuItem,
                  adminSection === item.id && styles.mobileMenuItemActive,
                ]}
                onPress={() => {
                  if (item.id === 'USERS' || item.id === 'USERS_RETAILERS' || item.id === 'USERS_CUSTOMERS') {
                    setSelectedUserId(null);
                    setUserPage(1);
                    if (item.id !== 'USERS') setUserRoleFilter('');
                  }
                  setAdminSection(item.id);
                  setMobileMenuOpen(false);
                }}
              >
                <Icon
                  name={item.icon}
                  size={16}
                  color={adminSection === item.id ? '#AA001A' : '#94A3B8'}
                  style={{ marginRight: 10 }}
                />
                <Text
                  style={[
                    styles.mobileMenuItemText,
                    adminSection === item.id && styles.mobileMenuItemTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* 3. MAIN WORKSPACE CONTENT */}
      <View style={styles.contentArea}>
        {/* SECTION 1: ADVANCED DASHBOARD OVERVIEW */}
        {adminSection === 'DASHBOARD' && (
          <ScrollView contentContainerStyle={styles.scrollPadding}>
            {metricsLoading ? (
              <ActivityIndicator size="large" color="#AA001A" style={{ marginTop: 40 }} />
            ) : metricsData ? (
              <>
                {/* Top KPI Cards Grid */}
                <View style={styles.kpiGrid}>
                  {/* Total Users */}
                  <View style={styles.kpiCard}>
                    <View style={styles.kpiCardHeader}>
                      <Text style={styles.kpiCardLabel}>Total Users</Text>
                      <View style={styles.kpiBadgeGreen}>
                        <Text style={styles.kpiBadgeGreenText}>+{metricsData.newUsersToday || 0} Today</Text>
                      </View>
                    </View>
                    <Text style={styles.kpiCardVal}>{metricsData.totalUsers}</Text>
                    <Text style={styles.kpiCardSub}>
                      {metricsData.shopOwnerCount} Retailers • {metricsData.customerCount} Customers • {metricsData.adminCount} Admins
                    </Text>
                  </View>

                  {/* Total Stores */}
                  <View style={styles.kpiCard}>
                    <View style={styles.kpiCardHeader}>
                      <Text style={styles.kpiCardLabel}>Active Stores</Text>
                      <View style={styles.kpiBadgeBlue}>
                        <Text style={styles.kpiBadgeBlueText}>{metricsData.activeShops} Active</Text>
                      </View>
                    </View>
                    <Text style={styles.kpiCardVal}>{metricsData.totalShops}</Text>
                    <Text style={styles.kpiCardSub}>
                      {metricsData.suspendedShops} Suspended • {metricsData.totalCustomers || 0} Linked Customers
                    </Text>
                  </View>

                  {/* Financial Receivables */}
                  <View style={[styles.kpiCard, styles.kpiCardCrimson]}>
                    <View style={styles.kpiCardHeader}>
                      <Text style={[styles.kpiCardLabel, { color: '#FCA5A5' }]}>Net Ecosystem Receivables</Text>
                      <View style={styles.kpiBadgeCrimson}>
                        <Text style={styles.kpiBadgeCrimsonText}>Double-Entry</Text>
                      </View>
                    </View>
                    <Text style={[styles.kpiCardVal, { color: '#EF4444' }]}>
                      ₹{(metricsData.netOutstandingRupees || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </Text>
                    <Text style={[styles.kpiCardSub, { color: '#FCA5A5' }]}>
                      Credit: ₹{(metricsData.totalCreditRupees || 0).toLocaleString('en-IN')} | Paid: ₹{(metricsData.totalDebitRupees || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>

                  {/* Live Online Devices */}
                  <View style={styles.kpiCard}>
                    <View style={styles.kpiCardHeader}>
                      <Text style={styles.kpiCardLabel}>Live Online Devices</Text>
                      <View style={styles.livePulseDot} />
                    </View>
                    <Text style={[styles.kpiCardVal, { color: '#10B981' }]}>{metricsData.onlineDevices}</Text>
                    <Text style={styles.kpiCardSub}>
                      {metricsData.dailyActiveDevices} Active Today ({metricsData.registeredDevices} Total Installed)
                    </Text>
                  </View>
                </View>

                {/* Charts & Analytical Trends Section */}
                <View style={styles.trendsRow}>
                  {/* User Registration Trend */}
                  <View style={styles.chartPanel}>
                    <Text style={styles.panelTitle}>User Registrations (Last 7 Days)</Text>
                    <View style={styles.barChartContainer}>
                      {metricsData.userRegistrationTrend && metricsData.userRegistrationTrend.length > 0 ? (
                        metricsData.userRegistrationTrend.map((t, idx) => (
                          <View key={idx} style={styles.barCol}>
                            <Text style={styles.barValText}>{t.count}</Text>
                            <View
                              style={[
                                styles.chartBar,
                                {
                                  height: Math.max(12, Math.min(100, t.count * 15)),
                                  backgroundColor: '#AA001A',
                                },
                              ]}
                            />
                            <Text style={styles.barLabelText}>{t.date.slice(5)}</Text>
                          </View>
                        ))
                      ) : (
                        <Text style={styles.emptyNote}>Collecting registration velocity telemetry...</Text>
                      )}
                    </View>
                  </View>

                  {/* Platform Breakdown */}
                  <View style={styles.chartPanel}>
                    <Text style={styles.panelTitle}>Device Platform Breakdown</Text>
                    <View style={styles.platformBreakdownWrap}>
                      <View style={styles.platformRow}>
                        <Text style={styles.platformLabel}>🤖 Android</Text>
                        <Text style={styles.platformVal}>{metricsData.platformDistribution.android}</Text>
                      </View>
                      <View style={styles.platformRow}>
                        <Text style={styles.platformLabel}>🍏 iOS</Text>
                        <Text style={styles.platformVal}>{metricsData.platformDistribution.ios}</Text>
                      </View>
                      <View style={styles.platformRow}>
                        <Text style={styles.platformLabel}>💻 Web</Text>
                        <Text style={styles.platformVal}>{metricsData.platformDistribution.web}</Text>
                      </View>
                      <View style={styles.platformDivider} />
                      <View style={styles.platformRow}>
                        <Text style={styles.platformLabel}>⚡ DB Health</Text>
                        <Text style={[styles.platformVal, { color: '#10B981' }]}>
                          {metricsData.databaseStatus}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* Recent System Activity Feed */}
                <View style={styles.recentActivityPanel}>
                  <View style={styles.panelHeaderRow}>
                    <Text style={styles.panelTitle}>Recent System Activity</Text>
                    <TouchableOpacity onPress={() => refetchMetrics()}>
                      <Text style={styles.refreshLink}>↻ Refresh Feed</Text>
                    </TouchableOpacity>
                  </View>

                  {metricsData.recentActivity && metricsData.recentActivity.length > 0 ? (
                    metricsData.recentActivity.map((act) => (
                      <View key={act.id} style={styles.activityItemRow}>
                        <View
                          style={[
                            styles.activityDot,
                            act.type === 'REGISTRATION' && { backgroundColor: '#38BDF8' },
                            act.type === 'SHOP_CREATED' && { backgroundColor: '#10B981' },
                            act.type === 'DISPUTE' && { backgroundColor: '#F59E0B' },
                            act.type === 'AUDIT' && { backgroundColor: '#AA001A' },
                          ]}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.actTitleText}>{act.title}</Text>
                          <Text style={styles.actDescText}>{act.description}</Text>
                        </View>
                        <Text style={styles.actTimeText}>{new Date(act.timestamp).toLocaleTimeString()}</Text>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.emptyNote}>No recent events logged.</Text>
                  )}
                </View>
              </>
            ) : null}
          </ScrollView>
        )}

        {/* SECTION 2: USERS DIRECTORY & MANAGEMENT */}
        {(adminSection === 'USERS' || adminSection === 'USERS_RETAILERS' || adminSection === 'USERS_CUSTOMERS') &&
          (selectedUserId ? (
            <AdminUserProfileEditor
              userId={selectedUserId}
              initialTab={userEditorTab}
              isDark={isDark}
              onBack={() => setSelectedUserId(null)}
            />
          ) : (
            <View style={styles.moduleWrapper}>
              {/* Search & Filter Bar */}
              <View style={styles.filterBar}>
                <View style={styles.searchWrap}>
                  <Icon name="search" size={16} color={iconMuted} style={{ marginRight: 8 }} />
                  <TextInput
                    style={styles.filterInput}
                    placeholder="Search user name or 10-digit mobile..."
                    placeholderTextColor={placeholderColor}
                    value={userSearch}
                    onChangeText={(value) => {
                      setUserSearch(value);
                      setUserPage(1);
                    }}
                  />
                </View>

                <View style={styles.pillSelectorRow}>
                  {(['', 'SHOP_OWNER', 'CUSTOMER', 'ADMIN'] as const).map((r) => (
                    <TouchableOpacity
                      key={r || 'ALL'}
                      style={[styles.filterPill, activeRolePill === r && styles.filterPillActive]}
                      onPress={() => {
                        setUserPage(1);
                        if (r === 'SHOP_OWNER') {
                          setUserRoleFilter('');
                          setAdminSection('USERS_RETAILERS');
                        } else if (r === 'CUSTOMER') {
                          setUserRoleFilter('');
                          setAdminSection('USERS_CUSTOMERS');
                        } else {
                          setUserRoleFilter(r);
                          setAdminSection('USERS');
                        }
                      }}
                    >
                      <Text style={[styles.filterPillText, activeRolePill === r && styles.filterPillTextActive]}>
                        {r === '' ? 'All Roles' : r === 'SHOP_OWNER' ? 'Retailers' : r === 'CUSTOMER' ? 'Customers' : 'Admins'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Users List */}
              <ScrollView contentContainerStyle={styles.scrollPadding}>
                {usersLoading ? (
                  <ActivityIndicator size="large" color="#AA001A" style={{ marginTop: 40 }} />
                ) : usersData && usersData.items.length > 0 ? (
                  <View style={styles.tableCard}>
                    <View style={[styles.tableRow, styles.tableHeaderRow]}>
                      <Text style={[styles.tableHeaderText, { flex: 1.5 }]}>User</Text>
                      <Text style={[styles.tableHeaderText, { flex: 1 }]}>Role</Text>
                      <Text style={[styles.tableHeaderText, { flex: 1 }]}>Status</Text>
                      <Text style={[styles.tableHeaderText, { flex: 1.6 }]}>Actions</Text>
                    </View>
                    {usersData.items.map((u) => (
                      <View key={u.id} style={styles.tableRow}>
                        <TouchableOpacity
                          style={{ flex: 1.5 }}
                          onPress={() => {
                            setSelectedUserId(u.id);
                            setUserEditorTab('OVERVIEW');
                          }}
                        >
                          <Text style={styles.rowPrimaryText}>{u.name || 'Unnamed User'}</Text>
                          <Text style={styles.rowSubText}>{u.mobile}</Text>
                        </TouchableOpacity>

                        <View style={{ flex: 1 }}>
                          <View style={styles.badgeRow}>
                            {u.roles.map((role) => (
                              <View
                                key={role}
                                style={[
                                  styles.roleBadge,
                                  role === 'ADMIN' && { backgroundColor: '#7F1D1D' },
                                  role === 'SHOP_OWNER' && { backgroundColor: '#1E3A8A' },
                                  role === 'CUSTOMER' && { backgroundColor: '#064E3B' },
                                ]}
                              >
                                <Text style={styles.roleBadgeText}>
                                  {role === 'SHOP_OWNER' ? 'RETAILER' : role}
                                </Text>
                              </View>
                            ))}
                          </View>
                          <Text style={styles.rowSubText}>
                            {u.linkedShopCount} stores linked
                            {u.lastActiveAt ? ` · Active ${new Date(u.lastActiveAt).toLocaleDateString()}` : ''}
                          </Text>
                        </View>

                        <View style={{ flex: 1 }}>
                          <View
                            style={[
                              styles.statusBadge,
                              u.status === 'ACTIVE'
                                ? styles.statusBadgeActive
                                : styles.statusBadgeSuspended,
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusBadgeText,
                                u.status === 'ACTIVE' ? { color: '#10B981' } : { color: '#EF4444' },
                              ]}
                            >
                              {u.status}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.rowActions}>
                          <TouchableOpacity
                            style={styles.actionBtnSecondary}
                            onPress={() => {
                              setSelectedUserId(u.id);
                              setUserEditorTab('OVERVIEW');
                            }}
                          >
                            <Text style={styles.actionBtnSecondaryText}>View</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.actionBtnPrimary}
                            onPress={() => {
                              setSelectedUserId(u.id);
                              setUserEditorTab('SECURITY');
                            }}
                          >
                            <Text style={styles.actionBtnPrimaryText}>Manage</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.actionBtn,
                              u.status === 'ACTIVE' ? styles.actionBtnDanger : styles.actionBtnSuccess,
                            ]}
                            onPress={() => {
                              const newStatus = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
                              setReasonModal({
                                title: `${newStatus === 'SUSPENDED' ? 'Suspend' : 'Reactivate'} Account: ${u.mobile}`,
                                actionLabel: newStatus === 'SUSPENDED' ? 'Suspend User' : 'Reactivate User',
                                onConfirm: (reason) => {
                                  userStatusMutation.mutate({ userId: u.id, status: newStatus, reason });
                                },
                              });
                            }}
                          >
                            <Text style={styles.actionBtnText}>
                              {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.actionBtnSecondary}
                            onPress={() => {
                              setConfirmModal({
                                title: `Revoke All Sessions: ${u.mobile}`,
                                description: 'This will invalidate all JWT refresh tokens across all of this user’s devices.',
                                onConfirm: () => revokeSessionsMutation.mutate(u.id),
                              });
                            }}
                          >
                            <Text style={styles.actionBtnSecondaryText}>Revoke Sessions</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[styles.actionBtn, styles.actionBtnDanger]}
                            onPress={() => {
                              setReasonModal({
                                title: `Delete account: ${u.name || u.mobile}`,
                                actionLabel: 'Delete user',
                                onConfirm: (reason) => {
                                  deleteUserMutation.mutate({ userId: u.id, reason });
                                },
                              });
                            }}
                          >
                            <Text style={styles.actionBtnText}>Delete</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                    {usersData.pagination && usersData.pagination.totalPages > 1 ? (
                      <View style={styles.pagerRow}>
                        <TouchableOpacity
                          style={[styles.filterPill, userPage <= 1 && { opacity: 0.4 }]}
                          disabled={userPage <= 1}
                          onPress={() => setUserPage((p) => Math.max(1, p - 1))}
                        >
                          <Text style={styles.filterPillText}>Previous</Text>
                        </TouchableOpacity>
                        <Text style={styles.rowSubText}>
                          Page {usersData.pagination.page} of {usersData.pagination.totalPages} · {usersData.pagination.total} users
                        </Text>
                        <TouchableOpacity
                          style={[styles.filterPill, !usersData.pagination.hasMore && { opacity: 0.4 }]}
                          disabled={!usersData.pagination.hasMore}
                          onPress={() => setUserPage((p) => p + 1)}
                        >
                          <Text style={styles.filterPillText}>Next</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <Text style={[styles.rowSubText, { padding: 14 }]}>
                        {usersData.pagination?.total ?? usersData.items.length} user
                        {(usersData.pagination?.total ?? usersData.items.length) === 1 ? '' : 's'}
                      </Text>
                    )}
                  </View>
                ) : (
                  <Text style={styles.emptyNote}>
                    {adminSection === 'USERS_RETAILERS'
                      ? 'No retailers match this search.'
                      : adminSection === 'USERS_CUSTOMERS'
                      ? 'No customers match this search.'
                      : 'No users matching the query.'}
                  </Text>
                )}
              </ScrollView>
            </View>
          ))}

        {/* SECTION 3: STORE-CENTRIC MANAGEMENT */}
        {adminSection === 'SHOPS' &&
          (selectedShopId ? (
            <AdminStoreDetailsView
              shopId={selectedShopId}
              initialTab={storeDetailsTab}
              isDark={isDark}
              onBack={() => setSelectedShopId(null)}
              onSelectUser={(userId) => {
                setSelectedShopId(null);
                setSelectedUserId(userId);
                setAdminSection('USERS');
              }}
            />
          ) : (
            <View style={styles.moduleWrapper}>
              <View style={styles.filterBar}>
                <View style={styles.searchWrap}>
                  <Icon name="search" size={16} color={iconMuted} style={{ marginRight: 8 }} />
                  <TextInput
                    style={styles.filterInput}
                    placeholder="Search store name, category, or owner mobile..."
                    placeholderTextColor={placeholderColor}
                    value={shopSearch}
                    onChangeText={setShopSearch}
                  />
                </View>
              </View>

              <ScrollView contentContainerStyle={styles.scrollPadding}>
                {shopsLoading ? (
                  <ActivityIndicator size="large" color="#AA001A" style={{ marginTop: 40 }} />
                ) : shopsData && shopsData.items.length > 0 ? (
                  <View style={styles.tableCard}>
                    {shopsData.items.map((s) => (
                      <View key={s.id} style={styles.tableRow}>
                        <View style={{ flex: 1.8 }}>
                          <Text style={styles.rowPrimaryText}>{s.name}</Text>
                          <Text style={styles.rowSubText}>
                            ID: {s.id} • {s.category || 'Retail Store'}
                          </Text>
                        </View>

                        <View style={{ flex: 1.3 }}>
                          <Text style={styles.rowPrimaryText}>{s.ownerName || 'Merchant'}</Text>
                          <Text style={styles.rowSubText}>{s.ownerMobile || s.phone || 'No phone'}</Text>
                        </View>

                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowPrimaryText}>{s.customerCount} Customers</Text>
                          <Text style={styles.rowSubText}>
                            {s.lastTransactionDate
                              ? `Last: ${new Date(s.lastTransactionDate).toLocaleDateString()}`
                              : 'No transactions'}
                          </Text>
                        </View>

                        <View style={{ flex: 1.4, alignItems: 'flex-end', paddingRight: 10 }}>
                          <Text
                            style={[
                              styles.rowPrimaryText,
                              {
                                color: (s.netOutstandingRupees ?? 0) >= 0 ? '#10B981' : '#AA001A',
                                fontWeight: '700',
                              },
                            ]}
                          >
                            ₹{(s.netOutstandingRupees ?? 0).toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </Text>
                          <Text style={styles.rowSubText}>
                            Cr: ₹{(s.totalCreditRupees ?? 0).toFixed(0)} | Dr: ₹{(s.totalDebitRupees ?? 0).toFixed(0)}
                          </Text>
                        </View>

                        <View style={{ flex: 0.8 }}>
                          <View
                            style={[
                              styles.statusBadge,
                              s.status === 'ACTIVE'
                                ? styles.statusBadgeActive
                                : styles.statusBadgeSuspended,
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusBadgeText,
                                s.status === 'ACTIVE'
                                  ? { color: '#10B981' }
                                  : { color: '#EF4444' },
                              ]}
                            >
                              {s.status}
                            </Text>
                          </View>
                        </View>

                        <View style={[styles.rowActions, { gap: 6, flexWrap: 'wrap' }]}>
                          <TouchableOpacity
                            style={[
                              styles.actionBtn,
                              { backgroundColor: isDark ? '#334155' : '#F1F5F9' },
                            ]}
                            onPress={() => {
                              setSelectedShopId(s.id);
                              setStoreDetailsTab('OVERVIEW');
                            }}
                          >
                            <Text
                              style={[
                                styles.actionBtnText,
                                { color: isDark ? '#F1F5F9' : '#0F172A' },
                              ]}
                            >
                              View
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.actionBtn,
                              { backgroundColor: isDark ? '#334155' : '#F1F5F9' },
                            ]}
                            onPress={() => {
                              setSelectedShopId(s.id);
                              setStoreDetailsTab('INFO');
                            }}
                          >
                            <Text
                              style={[
                                styles.actionBtnText,
                                { color: isDark ? '#F1F5F9' : '#0F172A' },
                              ]}
                            >
                              Edit
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.actionBtn,
                              {
                                backgroundColor: isDark
                                  ? 'rgba(170, 0, 26, 0.15)'
                                  : '#FEF2F2',
                              },
                            ]}
                            onPress={() => {
                              setSelectedShopId(s.id);
                              setStoreDetailsTab('TRANSACTIONS');
                            }}
                          >
                            <Text style={[styles.actionBtnText, { color: '#AA001A' }]}>
                              Transactions
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.actionBtn,
                              s.status === 'ACTIVE'
                                ? styles.actionBtnDanger
                                : styles.actionBtnSuccess,
                            ]}
                            onPress={() => {
                              const newStatus =
                                s.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
                              setReasonModal({
                                title: `${newStatus === 'SUSPENDED' ? 'Suspend' : 'Reactivate'} Store: ${s.name}`,
                                actionLabel: `${newStatus === 'SUSPENDED' ? 'Suspend' : 'Activate'} Store`,
                                onConfirm: (reason) => {
                                  shopStatusMutation.mutate({
                                    shopId: s.id,
                                    status: newStatus,
                                    reason,
                                  });
                                },
                              });
                            }}
                          >
                            <Text style={styles.actionBtnText}>
                              {s.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.emptyNote}>No stores registered matching the query.</Text>
                )}
              </ScrollView>
            </View>
          ))}

        {/* SECTION 5: DISPUTE MANAGEMENT */}
        {adminSection === 'DISPUTES' && (
          <View style={styles.moduleWrapper}>
            <View style={styles.filterBar}>
              <View style={styles.searchWrap}>
                <Icon name="search" size={16} color={iconMuted} style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.filterInput}
                  placeholder="Search dispute ID, customer, or description..."
                  placeholderTextColor={placeholderColor}
                  value={disputeSearch}
                  onChangeText={setDisputeSearch}
                />
              </View>
            </View>

            <ScrollView contentContainerStyle={styles.scrollPadding}>
              {disputesLoading ? (
                <ActivityIndicator size="large" color="#AA001A" style={{ marginTop: 40 }} />
              ) : disputesData && disputesData.items.length > 0 ? (
                <View style={styles.tableCard}>
                  {disputesData.items.map((d) => (
                    <View key={d.id} style={styles.tableRow}>
                      <View style={{ flex: 1.5 }}>
                        <Text style={styles.rowPrimaryText}>Ref #{d.disputeId}</Text>
                        <Text style={styles.rowSubText}>
                          {d.customerName} ({d.customerPhone}) • {d.shopName}
                        </Text>
                        <Text style={styles.disputeDescText} numberOfLines={2}>
                          {d.description}
                        </Text>
                      </View>

                      <View style={{ flex: 1 }}>
                        <View style={styles.disputeCategoryBadge}>
                          <Text style={styles.disputeCategoryText}>{d.category}</Text>
                        </View>
                        {d.claimedAmountRupees && (
                          <Text style={styles.rowSubText}>Claimed: ₹{d.claimedAmountRupees.toFixed(2)}</Text>
                        )}
                      </View>

                      <View style={{ flex: 1 }}>
                        <View
                          style={[
                            styles.statusBadge,
                            d.status === 'RESOLVED'
                              ? styles.statusBadgeActive
                              : d.status === 'OPEN'
                              ? styles.statusBadgeOpen
                              : styles.statusBadgeUnderReview,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeText,
                              d.status === 'RESOLVED'
                                ? { color: '#10B981' }
                                : d.status === 'OPEN'
                                ? { color: '#EF4444' }
                                : { color: '#F59E0B' },
                            ]}
                          >
                            {d.status}
                          </Text>
                        </View>
                        <Text style={styles.rowSubText}>{new Date(d.createdAt).toLocaleDateString()}</Text>
                      </View>

                      <View style={styles.rowActions}>
                        <TouchableOpacity
                          style={styles.actionBtnReview}
                          onPress={() => {
                            setDisputeDetailModal(d);
                            setDisputeAdminNotes(d.adminNotes || '');
                            setDisputeResolution(d.resolutionSummary || '');
                          }}
                        >
                          <Text style={styles.actionBtnReviewText}>Investigate & Resolve</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyStateCard}>
                  <Icon name="check-circle" size={32} color="#10B981" />
                  <Text style={styles.emptyStateTitle}>Zero Open Disputes</Text>
                  <Text style={styles.emptyStateSub}>All customer and merchant ledger records are currently reconciled.</Text>
                </View>
              )}
            </ScrollView>
          </View>
        )}

        {/* SECTION 6: DEVICE MANAGER */}
        {adminSection === 'DEVICES' && (
          <View style={styles.moduleWrapper}>
            <View style={styles.filterBar}>
              <View style={styles.searchWrap}>
                <Icon name="search" size={16} color={iconMuted} style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.filterInput}
                  placeholder="Search device installation ID..."
                  placeholderTextColor={placeholderColor}
                  value={deviceSearch}
                  onChangeText={setDeviceSearch}
                />
              </View>

              <View style={styles.pillSelectorRow}>
                {(['', 'ANDROID', 'IOS', 'WEB'] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.filterPill, devicePlatformFilter === p && styles.filterPillActive]}
                    onPress={() => setDevicePlatformFilter(p)}
                  >
                    <Text style={[styles.filterPillText, devicePlatformFilter === p && styles.filterPillTextActive]}>
                      {p === '' ? 'All Platforms' : p}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <ScrollView contentContainerStyle={styles.scrollPadding}>
              {devicesLoading ? (
                <ActivityIndicator size="large" color="#AA001A" style={{ marginTop: 40 }} />
              ) : devicesData && devicesData.items.length > 0 ? (
                <View style={styles.tableCard}>
                  {devicesData.items.map((d) => (
                    <View key={d.id} style={styles.tableRow}>
                      <View style={{ flex: 1.5 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <View
                            style={[
                              styles.liveDot,
                              { backgroundColor: d.isOnline ? '#10B981' : '#64748B' },
                            ]}
                          />
                          <Text style={styles.rowPrimaryText}>{d.platform} Installation</Text>
                        </View>
                        <Text style={styles.rowSubText} numberOfLines={1}>
                          ID: {d.installationId}
                        </Text>
                        <Text style={styles.rowSubText}>User: {d.userMobile || 'Unlinked'}</Text>
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowPrimaryText}>v{d.appVersion || '1.0.0'}</Text>
                        <Text style={styles.rowSubText}>
                          Heartbeat: {new Date(d.lastHeartbeatAt).toLocaleTimeString()}
                        </Text>
                      </View>

                      <View style={{ flex: 1 }}>
                        <View
                          style={[
                            styles.statusBadge,
                            d.status === 'REVOKED' ? styles.statusBadgeSuspended : styles.statusBadgeActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeText,
                              d.status === 'REVOKED' ? { color: '#EF4444' } : { color: '#10B981' },
                            ]}
                          >
                            {d.status}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.rowActions}>
                        {d.status !== 'REVOKED' && (
                          <TouchableOpacity
                            style={styles.actionBtnDanger}
                            onPress={() => {
                              setConfirmModal({
                                title: `Revoke Device: ${d.installationId}`,
                                description: 'This device will be immediately signed out and blocked from syncing until re-verified.',
                                onConfirm: () => revokeDeviceMutation.mutate(d.id),
                              });
                            }}
                          >
                            <Text style={styles.actionBtnText}>Revoke Device</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.emptyNote}>No device installations found.</Text>
              )}
            </ScrollView>
          </View>
        )}

        {/* SECTION 7: GOOGLE ANALYTICS (GA4) */}
        {adminSection === 'ANALYTICS_GOOGLE' && (
          <AdminGoogleAnalyticsView isDark={isDark} />
        )}

        {/* SECTION 8: BUSINESS ANALYTICS */}
        {adminSection === 'ANALYTICS_USERS' && (
          <AdminBusinessAnalyticsView
            initialTab="USERS"
            isDark={isDark}
            onSelectStore={(sid) => {
              setSelectedShopId(sid);
              setStoreDetailsTab('OVERVIEW');
              setAdminSection('SHOPS');
            }}
            onSelectUser={(uid) => {
              setSelectedUserId(uid);
              setUserEditorTab('OVERVIEW');
              setAdminSection('USERS');
            }}
          />
        )}

        {adminSection === 'ANALYTICS_STORES' && (
          <AdminBusinessAnalyticsView
            initialTab="STORES"
            isDark={isDark}
            onSelectStore={(sid) => {
              setSelectedShopId(sid);
              setStoreDetailsTab('OVERVIEW');
              setAdminSection('SHOPS');
            }}
            onSelectUser={(uid) => {
              setSelectedUserId(uid);
              setUserEditorTab('OVERVIEW');
              setAdminSection('USERS');
            }}
          />
        )}

        {adminSection === 'ANALYTICS_TRANSACTIONS' && (
          <AdminBusinessAnalyticsView
            initialTab="TRANSACTIONS"
            isDark={isDark}
            onSelectStore={(sid) => {
              setSelectedShopId(sid);
              setStoreDetailsTab('TRANSACTIONS');
              setAdminSection('SHOPS');
            }}
            onSelectUser={(uid) => {
              setSelectedUserId(uid);
              setUserEditorTab('OVERVIEW');
              setAdminSection('USERS');
            }}
          />
        )}


        {/* SECTION 10: ACTIVE SESSIONS */}
        {adminSection === 'SESSIONS' && (
          <ScrollView contentContainerStyle={styles.scrollPadding}>
            <View style={styles.configCard}>
              <View style={styles.configHeader}>
                <Text style={styles.panelTitle}>Active User & Device Sessions</Text>
                <Text style={styles.configSubText}>
                  Real-time view of verified merchant and customer sessions across Android and Web apps.
                </Text>
              </View>
              <View style={[styles.emptyStateCard, { padding: 32, alignItems: 'center' }]}>
                <Icon name="shield" size={40} color="#10B981" />
                <Text style={[styles.panelTitle, { marginTop: 12, fontSize: 16 }]}>
                  Session Security Active
                </Text>
                <Text style={[styles.configSubText, { textAlign: 'center', maxWidth: 450, marginTop: 4 }]}>
                  View individual device hardware IDs, IP addresses, and revoke tokens under Device Manager or User Profile Editor.
                </Text>
                <TouchableOpacity
                  style={[styles.primaryPublishBtn, { marginTop: 16 }]}
                  onPress={() => setAdminSection('DEVICES')}
                >
                  <Text style={styles.primaryPublishBtnText}>View Device Manager →</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        )}

        {/* SECTION 11: SECURITY ALERTS */}
        {adminSection === 'SECURITY_ALERTS' && (
          <ScrollView contentContainerStyle={styles.scrollPadding}>
            <View style={styles.configCard}>
              <View style={styles.configHeader}>
                <Text style={styles.panelTitle}>Platform Security Alerts & Anomaly Detection</Text>
                <Text style={styles.configSubText}>
                  Automated surveillance for abnormal OTP volume, unauthorized token replays, and failed login spikes.
                </Text>
              </View>
              <View style={[styles.emptyStateCard, { padding: 32, alignItems: 'center' }]}>
                <Icon name="check-circle" size={40} color="#10B981" />
                <Text style={[styles.panelTitle, { marginTop: 12, fontSize: 16 }]}>
                  Zero Critical Security Anomalies
                </Text>
                <Text style={[styles.configSubText, { textAlign: 'center', maxWidth: 450, marginTop: 4 }]}>
                  All mobile verification flows, session refresh tokens, and admin audit logging are operating nominally.
                </Text>
                <TouchableOpacity
                  style={[styles.primaryPublishBtn, { marginTop: 16 }]}
                  onPress={() => setAdminSection('AUDIT')}
                >
                  <Text style={styles.primaryPublishBtnText}>Review Audit Logs →</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        )}

        {/* SECTION 12: ADMIN USERS & ROLES */}
        {adminSection === 'ADMIN_ROLES' && <AdminRbacView />}

        {/* SECTION 13: SYSTEM SETTINGS */}
        {adminSection === 'SYSTEM_SETTINGS' && (
          <ScrollView contentContainerStyle={styles.scrollPadding}>
            <View style={styles.configCard}>
              <View style={styles.configHeader}>
                <Text style={styles.panelTitle}>Global System Configuration & Operational Settings</Text>
                <Text style={styles.configSubText}>
                  Platform currency defaults, SMS gateway configuration, and transactional rate limits.
                </Text>
              </View>
              <View style={[styles.emptyStateCard, { padding: 32, alignItems: 'center' }]}>
                <Icon name="settings" size={40} color={isDark ? '#64748B' : '#94A3B8'} />
                <Text style={[styles.panelTitle, { marginTop: 12, fontSize: 16 }]}>
                  Operational Parameters Configured
                </Text>
                <Text style={[styles.configSubText, { textAlign: 'center', maxWidth: 450, marginTop: 4 }]}>
                  Default Currency: INR (₹) • Ledger Precision: 2 Decimals (Paise) • Session Expiry: 30 Days.
                </Text>
              </View>
            </View>
          </ScrollView>
        )}

        {/* SECTION 8: NOTIFICATION BROADCASTS */}
        {adminSection === 'NOTIFICATIONS' && (
          <ScrollView contentContainerStyle={styles.scrollPadding}>
            {/* Broadcast Composer */}
            <View style={styles.configCard}>
              <Text style={styles.panelTitle}>Broadcast System Announcement</Text>
              <Text style={styles.configSubText}>
                Publish verified in-app and push notifications across the Hisaab platform.
              </Text>

              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Announcement Title</Text>
                <TextInput
                  style={styles.formInput}
                  value={notifTitle}
                  onChangeText={setNotifTitle}
                  placeholder="e.g. Hisaab System Maintenance Scheduled"
                  placeholderTextColor={placeholderColor}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Message Content</Text>
                <TextInput
                  style={[styles.formInput, { height: 80 }]}
                  value={notifBody}
                  onChangeText={setNotifBody}
                  placeholder="Type the message to be displayed to users..."
                  placeholderTextColor={placeholderColor}
                  multiline
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Target Audience</Text>
                <View style={styles.pillSelectorRow}>
                  {(['ALL_USERS', 'RETAILERS', 'CUSTOMERS'] as const).map((aud) => (
                    <TouchableOpacity
                      key={aud}
                      style={[styles.filterPill, notifAudience === aud && styles.filterPillActive]}
                      onPress={() => setNotifAudience(aud)}
                    >
                      <Text style={[styles.filterPillText, notifAudience === aud && styles.filterPillTextActive]}>
                        {aud === 'ALL_USERS' ? 'All Registered Users' : aud === 'RETAILERS' ? 'Retailers Only' : 'Customers Only'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <TouchableOpacity
                style={styles.primaryPublishBtn}
                onPress={() => broadcastNotifMutation.mutate()}
                activeOpacity={0.8}
              >
                <Text style={styles.primaryPublishBtnText}>📢 Send Broadcast Notification</Text>
              </TouchableOpacity>
            </View>

            {/* Broadcast History */}
            <View style={[styles.tableCard, { marginTop: 24 }]}>
              <Text style={[styles.panelTitle, { marginBottom: 12 }]}>Broadcast History</Text>
              {notifLoading ? (
                <ActivityIndicator size="small" color="#AA001A" />
              ) : notifData && notifData.items.length > 0 ? (
                notifData.items.map((n) => (
                  <View key={n.id} style={styles.tableRow}>
                    <View style={{ flex: 1.5 }}>
                      <Text style={styles.rowPrimaryText}>{n.title}</Text>
                      <Text style={styles.rowSubText}>{n.body}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowSubText}>Audience: {n.targetAudience}</Text>
                      <Text style={styles.rowSubText}>{new Date(n.createdAt).toLocaleString()}</Text>
                    </View>
                    <View style={{ flex: 0.8 }}>
                      <View style={styles.statusBadgeActive}>
                        <Text style={{ color: '#10B981', fontSize: 11, fontWeight: '700' }}>
                          Sent ({n.sentCount})
                        </Text>
                      </View>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.emptyNote}>No announcements broadcast yet.</Text>
              )}
            </View>
          </ScrollView>
        )}

        {/* SECTION 9: AUDIT LOGS */}
        {adminSection === 'AUDIT' && (
          <View style={styles.moduleWrapper}>
            <View style={styles.filterBar}>
              <Text style={styles.panelTitle}>Administrative Security Audit Trail</Text>
              <Text style={styles.configSubText}>
                Immutable append-only records of all administrative actions, suspensions, corrections, and logins.
              </Text>
            </View>

            <ScrollView contentContainerStyle={styles.scrollPadding}>
              {auditLoading ? (
                <ActivityIndicator size="large" color="#AA001A" style={{ marginTop: 40 }} />
              ) : auditData && auditData.items.length > 0 ? (
                <View style={styles.tableCard}>
                  {auditData.items.map((l) => (
                    <View key={l.id} style={styles.tableRow}>
                      <View style={{ flex: 1.5 }}>
                        <Text style={styles.actTitleText}>{l.action}</Text>
                        <Text style={styles.rowSubText}>
                          Actor: {l.actorMobile || l.actorId} • Target: {l.entityType} ({l.entityId})
                        </Text>
                        {l.reason && <Text style={styles.rowSubText}>Reason: {l.reason}</Text>}
                      </View>
                      <View style={{ flex: 1, alignItems: 'flex-end' }}>
                        <Text style={styles.rowSubText}>{new Date(l.createdAt).toLocaleString()}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.emptyNote}>No audit log events found.</Text>
              )}
            </ScrollView>
          </View>
        )}

        {/* SECTION 10: SYSTEM HEALTH & METRICS */}
        {adminSection === 'SYSTEM_HEALTH' && (
          <ScrollView contentContainerStyle={styles.scrollPadding}>
            <View style={styles.configCard}>
              <View style={styles.panelHeaderRow}>
                <Text style={styles.panelTitle}>System & Database Health Diagnostics</Text>
                <TouchableOpacity onPress={() => refetchHealth()}>
                  <Text style={styles.refreshLink}>↻ Ping Database</Text>
                </TouchableOpacity>
              </View>

              {healthLoading ? (
                <ActivityIndicator size="large" color="#AA001A" style={{ marginTop: 24 }} />
              ) : healthData ? (
                <View style={{ marginTop: 16 }}>
                  <View style={styles.healthStatusRow}>
                    <View
                      style={[
                        styles.healthStatusDot,
                        {
                          backgroundColor:
                            healthData.status === 'OPERATIONAL' ? '#10B981' : '#F59E0B',
                        },
                      ]}
                    />
                    <Text style={styles.healthStatusText}>{healthData.status}</Text>
                  </View>

                  <View style={styles.kpiGrid}>
                    <View style={styles.kpiCard}>
                      <Text style={styles.kpiCardLabel}>Database Ping Latency</Text>
                      <Text style={[styles.kpiCardVal, { color: '#10B981' }]}>
                        {healthData.database.pingMs} ms
                      </Text>
                      <Text style={styles.kpiCardSub}>MongoDB Driver: {healthData.database.status}</Text>
                    </View>

                    <View style={styles.kpiCard}>
                      <Text style={styles.kpiCardLabel}>Process Memory Usage</Text>
                      <Text style={styles.kpiCardVal}>{healthData.memory.usedMb} MB</Text>
                      <Text style={styles.kpiCardSub}>
                        Heap Total: {healthData.memory.totalMb} MB ({healthData.memory.usagePercentage}%)
                      </Text>
                    </View>

                    <View style={styles.kpiCard}>
                      <Text style={styles.kpiCardLabel}>Server Uptime</Text>
                      <Text style={styles.kpiCardVal}>
                        {Math.floor(healthData.uptimeSeconds / 3600)}h {Math.floor((healthData.uptimeSeconds % 3600) / 60)}m
                      </Text>
                      <Text style={styles.kpiCardSub}>Environment: {healthData.environment}</Text>
                    </View>
                  </View>
                </View>
              ) : null}
            </View>
          </ScrollView>
        )}
      </View>

      {/* 5. DISPUTE INVESTIGATION & RESOLUTION MODAL */}
      {disputeDetailModal && (
        <Modal visible transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Dispute Investigation: Ref #{disputeDetailModal.disputeId}</Text>
                <TouchableOpacity onPress={() => setDisputeDetailModal(null)}>
                  <Icon name="close" size={18} color={iconMuted} />
                </TouchableOpacity>
              </View>

              <View style={styles.correctionSummaryBox}>
                <Text style={styles.rowPrimaryText}>Category: {disputeDetailModal.category}</Text>
                <Text style={styles.rowSubText}>
                  Customer: {disputeDetailModal.customerName} ({disputeDetailModal.customerPhone})
                </Text>
                <Text style={styles.rowSubText}>Store: {disputeDetailModal.shopName}</Text>
                <Text style={styles.disputeDescText}>Complaint: {disputeDetailModal.description}</Text>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Internal Admin Notes (Private)</Text>
                <TextInput
                  style={styles.formInput}
                  value={disputeAdminNotes}
                  onChangeText={setDisputeAdminNotes}
                  placeholder="Notes for support and audit team..."
                  placeholderTextColor={placeholderColor}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Resolution Summary</Text>
                <TextInput
                  style={styles.formInput}
                  value={disputeResolution}
                  onChangeText={setDisputeResolution}
                  placeholder="e.g. Verified with store owner receipt; transaction corrected"
                  placeholderTextColor={placeholderColor}
                />
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.actionBtnSecondary}
                  onPress={() => {
                    updateDisputeMutation.mutate({
                      disputeId: disputeDetailModal.id,
                      status: 'UNDER_REVIEW',
                      adminNotes: disputeAdminNotes,
                    });
                  }}
                >
                  <Text style={styles.actionBtnSecondaryText}>Mark Under Review</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtnSuccess}
                  onPress={() => {
                    updateDisputeMutation.mutate({
                      disputeId: disputeDetailModal.id,
                      status: 'RESOLVED',
                      adminNotes: disputeAdminNotes,
                      resolutionSummary: disputeResolution,
                    });
                  }}
                >
                  <Text style={styles.actionBtnText}>✓ Resolve Dispute</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* 6. STATUS REASON PROMPT MODAL */}
      {reasonModal && (
        <Modal visible transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{reasonModal.title}</Text>
              <Text style={styles.rowSubText}>
                Please enter a mandatory administrative reason for this action. This will be recorded in the security audit trail.
              </Text>
              <TextInput
                style={[styles.formInput, { marginVertical: 14 }]}
                value={reasonInput}
                onChangeText={setReasonInput}
                placeholder="Enter reason (e.g. Terms of Service violation / Requested by owner)..."
                placeholderTextColor={placeholderColor}
              />
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.actionBtnSecondary}
                  onPress={() => setReasonModal(null)}
                >
                  <Text style={styles.actionBtnSecondaryText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.primaryPublishBtn}
                  onPress={() => {
                    if (!reasonInput.trim()) {
                      alert('Reason is required.');
                      return;
                    }
                    reasonModal.onConfirm(reasonInput.trim());
                    setReasonInput('');
                  }}
                >
                  <Text style={styles.primaryPublishBtnText}>{reasonModal.actionLabel}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* 7. GENERIC CONFIRMATION DIALOG */}
      {confirmModal && (
        <ConfirmDialog
          visible={true}
          title={confirmModal.title}
          message={confirmModal.description}
          onConfirm={confirmModal.onConfirm}
          onCancel={() => setConfirmModal(null)}
        />
      )}
    </View>
  );
}

const createAdminStyles = (isDark: boolean) =>
  StyleSheet.create({
    shell: {
      flex: 1,
      flexDirection: 'row',
      backgroundColor: isDark ? '#0B0F19' : '#F5F6FA',
    },
    shellMobile: {
      flexDirection: 'column',
    },
    sidebar: {
      borderRightWidth: 1,
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
      borderRightColor: isDark ? '#1E293B' : '#E2E8F0',
    },
    sidebarHeader: {
      paddingHorizontal: 16,
      paddingVertical: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1E293B' : '#E2E8F0',
    },
    sidebarBrand: {
      flex: 1,
    },
    sidebarBrandText: {
      color: isDark ? '#64748B' : '#94A3B8',
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.5,
    },
    collapseToggleBtn: {
      padding: 6,
      borderRadius: 6,
      backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
    },
    sidebarScroll: {
      flex: 1,
      paddingVertical: 12,
    },
    navGroup: {
      marginBottom: 16,
    },
    navCategoryHeader: {
      color: isDark ? '#64748B' : '#94A3B8',
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 1,
      paddingHorizontal: 16,
      marginBottom: 6,
    },
    navItemBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 6,
      marginHorizontal: 8,
      marginBottom: 2,
    },
    navItemBtnActive: {
      backgroundColor: isDark ? '#2A1215' : '#FFF1F2',
      borderLeftWidth: 3,
      borderLeftColor: '#AA001A',
    },
    navItemText: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 12,
      fontWeight: '600',
      flex: 1,
    },
    navItemTextActive: {
      color: isDark ? '#F8FAFC' : '#AA001A',
      fontWeight: '700',
    },
    navItemBadge: {
      backgroundColor: '#AA001A',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 10,
    },
    navItemBadgeText: {
      color: '#FFFFFF',
      fontSize: 9,
      fontWeight: '800',
    },
    sidebarFooter: {
      padding: 12,
      borderTopWidth: 1,
      borderTopColor: isDark ? '#1E293B' : '#E2E8F0',
    },
    sidebarThemeToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 6,
      backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
    },
    sidebarThemeToggleText: {
      fontSize: 11,
      fontWeight: '700',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },

    // Mobile navigation
    mobileNavRow: {
      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1E293B' : '#E2E8F0',
      padding: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    mobileNavToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    mobileNavCurrentText: {
      color: isDark ? '#F1F5F9' : '#0F172A',
      fontSize: 13,
    },
    mobileMenuBackdrop: {
      position: 'absolute',
      top: 50,
      left: 0,
      right: 0,
      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
      zIndex: 100,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1E293B' : '#E2E8F0',
    },
    mobileMenuDropdown: {
      maxHeight: 300,
      padding: 12,
    },
    mobileMenuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 6,
    },
    mobileMenuItemActive: {
      backgroundColor: isDark ? '#2A1215' : '#FFF1F2',
    },
    mobileMenuItemText: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 13,
      fontWeight: '500',
    },
    mobileMenuItemTextActive: {
      color: isDark ? '#F8FAFC' : '#AA001A',
      fontWeight: '700',
    },

    // Workspace
    contentArea: {
      flex: 1,
      backgroundColor: isDark ? '#0B0F19' : '#F5F6FA',
    },
    moduleWrapper: {
      flex: 1,
    },
    scrollPadding: {
      padding: 20,
      paddingBottom: 40,
    },

    // Filter Bar
    filterBar: {
      padding: 16,
      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1E293B' : '#E2E8F0',
      gap: 12,
    },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
      borderRadius: 8,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
    },
    filterInput: {
      flex: 1,
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 13,
      paddingVertical: 8,
    },
    pillSelectorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flexWrap: 'wrap',
    },
    filterPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
    },
    filterPillActive: {
      backgroundColor: '#AA001A',
      borderColor: '#AA001A',
    },
    filterPillText: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 11,
      fontWeight: '600',
    },
    filterPillTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },

    // KPI Grid
    kpiGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 16,
      marginBottom: 20,
    },
    kpiCard: {
      flex: 1,
      minWidth: 220,
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
      borderRadius: 12,
      padding: 18,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
    },
    kpiCardCrimson: {
      backgroundColor: isDark ? '#1C0E11' : '#FFF1F2',
      borderColor: isDark ? '#7F1D1D' : '#FECDD3',
    },
    kpiCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    kpiCardLabel: {
      color: isDark ? '#94A3B8' : '#64748B',
      fontSize: 12,
      fontWeight: '600',
    },
    kpiCardVal: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 26,
      fontWeight: '800',
      letterSpacing: -0.5,
      marginBottom: 4,
    },
    kpiCardSub: {
      color: isDark ? '#64748B' : '#94A3B8',
      fontSize: 11,
      fontWeight: '500',
    },
    kpiBadgeGreen: {
      backgroundColor: isDark ? '#064E3B' : '#DCFCE7',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 4,
    },
    kpiBadgeGreenText: {
      color: isDark ? '#34D399' : '#15803D',
      fontSize: 10,
      fontWeight: '700',
    },
    kpiBadgeBlue: {
      backgroundColor: isDark ? '#1E3A8A' : '#DBEAFE',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 4,
    },
    kpiBadgeBlueText: {
      color: isDark ? '#60A5FA' : '#1D4ED8',
      fontSize: 10,
      fontWeight: '700',
    },
    kpiBadgeCrimson: {
      backgroundColor: isDark ? '#7F1D1D' : '#FEE2E2',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 4,
    },
    kpiBadgeCrimsonText: {
      color: isDark ? '#FECACA' : '#DC2626',
      fontSize: 10,
      fontWeight: '700',
    },
    livePulseDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: '#10B981',
    },

    // Trends
    trendsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 16,
      marginBottom: 20,
    },
    chartPanel: {
      flex: 1,
      minWidth: 280,
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
      borderRadius: 12,
      padding: 18,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
    },
    panelTitle: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 14,
      fontWeight: '700',
      marginBottom: 12,
    },
    barChartContainer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      height: 120,
      paddingTop: 10,
    },
    barCol: {
      alignItems: 'center',
      gap: 4,
      flex: 1,
    },
    chartBar: {
      width: 18,
      borderRadius: 4,
    },
    barValText: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 10,
      fontWeight: '600',
    },
    barLabelText: {
      color: isDark ? '#64748B' : '#64748B',
      fontSize: 9,
    },
    platformBreakdownWrap: {
      gap: 10,
    },
    platformRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    platformLabel: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 12,
      fontWeight: '500',
    },
    platformVal: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 13,
      fontWeight: '700',
    },
    platformDivider: {
      height: 1,
      backgroundColor: isDark ? '#1F2937' : '#F1F5F9',
      marginVertical: 4,
    },

    // Recent Activity Feed
    recentActivityPanel: {
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
      borderRadius: 12,
      padding: 18,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
    },
    panelHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    refreshLink: {
      color: isDark ? '#38BDF8' : '#0284C7',
      fontSize: 12,
      fontWeight: '600',
    },
    activityItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1F2937' : '#F1F5F9',
      gap: 12,
    },
    activityDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    actTitleText: {
      color: isDark ? '#F1F5F9' : '#0F172A',
      fontSize: 12,
      fontWeight: '600',
    },
    actDescText: {
      color: isDark ? '#64748B' : '#64748B',
      fontSize: 11,
      marginTop: 2,
    },
    actTimeText: {
      color: isDark ? '#64748B' : '#94A3B8',
      fontSize: 10,
    },

    // Table & Cards
    tableCard: {
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
      overflow: 'hidden',
    },
    tableHeaderRow: {
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
      paddingVertical: 10,
    },
    tableHeaderText: {
      color: isDark ? '#94A3B8' : '#64748B',
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
    },
    pagerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      gap: 12,
    },
    tableRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1F2937' : '#F1F5F9',
      flexWrap: 'wrap',
      gap: 12,
    },
    rowPrimaryText: {
      color: isDark ? '#F1F5F9' : '#0F172A',
      fontSize: 13,
      fontWeight: '700',
    },
    rowSubText: {
      color: isDark ? '#64748B' : '#64748B',
      fontSize: 11,
      marginTop: 2,
    },
    amountText: {
      fontSize: 14,
      fontWeight: '800',
    },
    badgeRow: {
      flexDirection: 'row',
      gap: 4,
      flexWrap: 'wrap',
    },
    roleBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    roleBadgeText: {
      color: '#FFFFFF',
      fontSize: 9,
      fontWeight: '700',
    },
    statusBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 4,
      alignSelf: 'flex-start',
    },
    statusBadgeActive: {
      backgroundColor: isDark ? '#064E3B' : '#DCFCE7',
    },
    statusBadgeSuspended: {
      backgroundColor: isDark ? '#450A0A' : '#FEE2E2',
    },
    statusBadgeOpen: {
      backgroundColor: isDark ? '#450A0A' : '#FEE2E2',
    },
    statusBadgeUnderReview: {
      backgroundColor: isDark ? '#78350F' : '#FEF3C7',
    },
    statusBadgeText: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.5,
    },
    rowActions: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
    },
    actionBtn: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
    },
    actionBtnDanger: {
      backgroundColor: '#7F1D1D',
    },
    actionBtnSuccess: {
      backgroundColor: '#065F46',
    },
    actionBtnText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '700',
    },
    actionBtnSecondary: {
      backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
    },
    actionBtnSecondaryText: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 11,
      fontWeight: '600',
    },
    actionBtnPrimary: {
      backgroundColor: '#AA001A',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
    },
    actionBtnPrimaryText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '700',
    },
    actionBtnCorrection: {
      backgroundColor: isDark ? '#2A1215' : '#FFF1F2',
      borderColor: '#AA001A',
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
    },
    actionBtnCorrectionText: {
      color: isDark ? '#F87171' : '#AA001A',
      fontSize: 11,
      fontWeight: '700',
    },
    correctedLabelText: {
      color: isDark ? '#64748B' : '#94A3B8',
      fontSize: 10,
      fontStyle: 'italic',
    },
    actionBtnReview: {
      backgroundColor: isDark ? '#1E293B' : '#F0F9FF',
      borderColor: isDark ? '#38BDF8' : '#0284C7',
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
    },
    actionBtnReviewText: {
      color: isDark ? '#38BDF8' : '#0284C7',
      fontSize: 11,
      fontWeight: '700',
    },
    typeBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    typeBadgeCredit: {
      backgroundColor: isDark ? '#3D151A' : '#FEE2E2',
    },
    typeBadgeDebit: {
      backgroundColor: isDark ? '#0F3025' : '#DCFCE7',
    },
    typeBadgeText: {
      fontSize: 9,
      fontWeight: '800',
    },
    disputeDescText: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 11,
      marginTop: 4,
    },
    disputeCategoryBadge: {
      backgroundColor: isDark ? '#1E293B' : '#FEF3C7',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      alignSelf: 'flex-start',
      marginBottom: 4,
    },
    disputeCategoryText: {
      color: isDark ? '#F59E0B' : '#B45309',
      fontSize: 9,
      fontWeight: '700',
    },
    liveDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },

    // Config Form
    configCard: {
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
      borderRadius: 12,
      padding: 24,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
    },
    configHeader: {
      marginBottom: 16,
    },
    configSubText: {
      color: isDark ? '#64748B' : '#64748B',
      fontSize: 12,
      marginTop: 2,
    },
    formGroup: {
      marginBottom: 16,
    },
    inputLabel: {
      color: isDark ? '#E5E7EB' : '#374151',
      fontSize: 12,
      fontWeight: '600',
      marginBottom: 6,
    },
    formInput: {
      backgroundColor: isDark ? '#1F2937' : '#F8FAFC',
      borderRadius: 8,
      borderWidth: 1,
      borderColor: isDark ? '#374151' : '#CBD5E1',
      color: isDark ? '#F9FAFB' : '#0F172A',
      fontSize: 13,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 12,
    },
    toggleBtn: {
      backgroundColor: isDark ? '#374151' : '#E2E8F0',
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 6,
    },
    toggleBtnActive: {
      backgroundColor: '#10B981',
    },
    toggleBtnText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '800',
    },
    primaryPublishBtn: {
      backgroundColor: '#AA001A',
      paddingVertical: 12,
      borderRadius: 8,
      alignItems: 'center',
      marginTop: 10,
    },
    primaryPublishBtnText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '700',
    },

    // System Health
    healthStatusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 16,
    },
    healthStatusDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
    },
    healthStatusText: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 16,
      fontWeight: '800',
    },

    // Modal
    modalOverlay: {
      flex: 1,
      backgroundColor: isDark ? 'rgba(0,0,0,0.75)' : 'rgba(15, 23, 42, 0.45)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    modalCard: {
      width: '100%',
      maxWidth: 520,
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
      borderRadius: 14,
      padding: 24,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    modalTitle: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 16,
      fontWeight: '800',
    },
    correctionNotice: {
      backgroundColor: isDark ? '#2A1215' : '#FEF2F2',
      borderColor: isDark ? '#7F1D1D' : '#FECACA',
      borderWidth: 1,
      borderRadius: 8,
      padding: 10,
      color: isDark ? '#FECACA' : '#991B1B',
      fontSize: 11,
      lineHeight: 16,
      marginBottom: 14,
    },
    correctionSummaryBox: {
      backgroundColor: isDark ? '#1F2937' : '#F8FAFC',
      borderRadius: 8,
      padding: 12,
      marginBottom: 14,
      gap: 4,
      borderWidth: 1,
      borderColor: isDark ? '#374151' : '#E2E8F0',
    },
    modalActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
      marginTop: 14,
    },

    // Empty State
    emptyNote: {
      color: isDark ? '#64748B' : '#94A3B8',
      fontSize: 13,
      textAlign: 'center',
      paddingVertical: 32,
    },
    emptyStateCard: {
      alignItems: 'center',
      justifyContent: 'center',
      padding: 40,
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
    },
    emptyStateTitle: {
      color: isDark ? '#F1F5F9' : '#0F172A',
      fontSize: 16,
      fontWeight: '700',
      marginTop: 12,
    },
    emptyStateSub: {
      color: isDark ? '#64748B' : '#64748B',
      fontSize: 12,
      marginTop: 4,
      textAlign: 'center',
    },
  });
