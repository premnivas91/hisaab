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
  AdminUserDetailsDTO,
  AdminUserShopAssociationDTO,
  AdminUserCustomerAssociationDTO,
  AdminUserDeviceSessionDTO,
  AdminUserAuditLogItemDTO,
  UserStatus,
} from '@hisaab/contracts';
import {
  fetchAdminUserDetails,
  updateAdminUserProfile,
  updateAdminUserStatus,
  requestAdminUserMobileChange,
  verifyAdminUserMobileChange,
  revokeAdminUserSessions,
} from '../api/client';
import { Icon } from './primitives/Icon';
import { ConfirmDialog } from './primitives/ConfirmDialog';
import { useKeyboard } from '../hooks/useKeyboard';

export type UserEditorTab =
  | 'OVERVIEW'
  | 'STORES'
  | 'TRANSACTIONS'
  | 'DEVICES'
  | 'SECURITY'
  | 'AUDIT';

interface AdminUserProfileEditorProps {
  userId: string;
  onBack: () => void;
  initialTab?: UserEditorTab;
  isDark: boolean;
}

const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം' },
  { code: 'mr', label: 'Marathi', native: 'मराठी' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  { code: 'or', label: 'Odia', native: 'ଓଡ଼ିଆ' },
  { code: 'ur', label: 'Urdu', native: 'اردو' },
];

export function AdminUserProfileEditor({
  userId,
  onBack,
  initialTab = 'OVERVIEW',
  isDark,
}: AdminUserProfileEditorProps) {
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { isKeyboardVisible } = useKeyboard();
  const isDesktop = width >= 1024;
  const styles = useMemo(() => createEditorStyles(isDark), [isDark]);

  const [activeTab, setActiveTab] = useState<UserEditorTab>(initialTab);

  // Edit form state
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formLang, setFormLang] = useState('en');
  const [formAvatar, setFormAvatar] = useState('');
  const [formReason, setFormReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Mobile Change state
  const [newMobile, setNewMobile] = useState('');
  const [mobileOtp, setMobileOtp] = useState('');
  const [mobileChangeReason, setMobileChangeReason] = useState('');
  const [mobileOtpDispatched, setMobileOtpDispatched] = useState(false);
  const [mobileDevOtp, setMobileDevOtp] = useState<string | undefined>(undefined);
  const [mobileError, setMobileError] = useState<string | null>(null);
  const [mobileSuccess, setMobileSuccess] = useState<string | null>(null);

  // Account Status modal state
  const [statusModalVisible, setStatusModalVisible] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<UserStatus>('ACTIVE');
  const [statusReason, setStatusReason] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);

  // Revoke session confirm
  const [showRevokeConfirm, setShowRevokeConfirm] = useState(false);

  // Query: User Details
  const {
    data: user,
    isLoading,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ['admin', 'users', userId],
    queryFn: async () => {
      const res = await fetchAdminUserDetails(userId);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: !!userId,
  });

  // Populate form on data load
  useEffect(() => {
    if (user) {
      setFormName(user.name || '');
      setFormEmail(user.email || '');
      setFormLang(user.preferredLanguage || 'en');
      setFormAvatar(user.avatarUrl || '');
      setSelectedStatus(user.status);
    }
  }, [user]);

  // Mutations
  const updateProfileMutation = useMutation({
    mutationFn: async () => {
      setFormError(null);
      setFormSuccess(null);

      // Validation
      const trimmedName = formName.trim();
      if (!trimmedName) {
        throw new Error('Full Name cannot be empty.');
      }
      if (formEmail.trim()) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(formEmail.trim())) {
          throw new Error('Please enter a valid email address.');
        }
      }

      const res = await updateAdminUserProfile(userId, {
        name: trimmedName,
        email: formEmail.trim() || undefined,
        preferredLanguage: formLang,
        avatarUrl: formAvatar.trim() || undefined,
        reason: formReason.trim() || 'Profile details updated via Super Admin',
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      setFormSuccess('User profile details updated successfully.');
      queryClient.setQueryData(['admin', 'users', userId], data);
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      setTimeout(() => setFormSuccess(null), 4000);
    },
    onError: (err: any) => {
      setFormError(err.message || 'Failed to update profile.');
    },
  });

  const requestOtpMutation = useMutation({
    mutationFn: async () => {
      setMobileError(null);
      setMobileSuccess(null);
      const digits = newMobile.replace(/\D/g, '');
      if (digits.length !== 10) {
        throw new Error('Please enter a valid 10-digit Indian mobile number (e.g. 9876543210).');
      }
      const res = await requestAdminUserMobileChange(userId, digits);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      setMobileOtpDispatched(true);
      setMobileDevOtp(data._devOtp);
      setMobileSuccess(`Verification OTP dispatched to ${data.mobile}.`);
    },
    onError: (err: any) => {
      setMobileError(err.message || 'Failed to dispatch OTP.');
    },
  });

  const verifyMobileMutation = useMutation({
    mutationFn: async () => {
      setMobileError(null);
      setMobileSuccess(null);
      if (!mobileOtp.trim()) {
        throw new Error('Please enter the 6-digit OTP code.');
      }
      if (!mobileChangeReason.trim()) {
        throw new Error('A documented reason is mandatory when modifying a primary mobile number.');
      }
      const res = await verifyAdminUserMobileChange(
        userId,
        newMobile.trim(),
        mobileOtp.trim(),
        mobileChangeReason.trim()
      );
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      setMobileSuccess(data.message || 'Mobile number updated successfully.');
      setMobileOtpDispatched(false);
      setNewMobile('');
      setMobileOtp('');
      setMobileChangeReason('');
      refetch();
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err: any) => {
      setMobileError(err.message || 'Failed to verify mobile update.');
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async () => {
      setStatusError(null);
      if (!statusReason.trim()) {
        throw new Error('A documented reason is mandatory when updating user account status.');
      }
      const res = await updateAdminUserStatus(userId, selectedStatus, statusReason.trim());
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      setStatusModalVisible(false);
      setStatusReason('');
      refetch();
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    },
    onError: (err: any) => {
      setStatusError(err.message || 'Failed to update user status.');
    },
  });

  const revokeSessionsMutation = useMutation({
    mutationFn: async () => {
      const res = await revokeAdminUserSessions(userId);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      setShowRevokeConfirm(false);
      refetch();
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err: any) => {
      alert(`Revoke failed: ${err.message}`);
    },
  });

  if (isLoading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#AA001A" />
        <Text style={[styles.mutedText, { marginTop: 12 }]}>Loading user profile...</Text>
      </View>
    );
  }

  if (!user) {
    return (
      <View style={[styles.container, { padding: 32, alignItems: 'center' }]}>
        <Text style={styles.errorBannerText}>User record could not be loaded.</Text>
        <TouchableOpacity style={[styles.btnSecondary, { marginTop: 16 }]} onPress={onBack}>
          <Text style={styles.btnSecondaryText}>← Back to Users Directory</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const statusColor =
    user.status === 'ACTIVE'
      ? '#10B981'
      : user.status === 'SUSPENDED'
      ? '#EF4444'
      : user.status === 'PENDING_VERIFICATION'
      ? '#F59E0B'
      : '#6B7280';

  return (
    <View style={styles.container}>
      {/* Top Header / Breadcrumb */}
      <View style={styles.topNav}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Icon name="chevron-left" size={18} color={isDark ? '#F8FAFC' : '#0F172A'} />
          <Text style={styles.backBtnText}>All Users</Text>
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            style={styles.refreshIconBtn}
            onPress={() => refetch()}
            disabled={isRefetching}
          >
            <Icon
              name="refresh"
              size={15}
              color={isDark ? '#94A3B8' : '#64748B'}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btnSecondary, { paddingVertical: 6, paddingHorizontal: 12 }]}
            onPress={() => {
              setSelectedStatus(user.status);
              setStatusReason('');
              setStatusError(null);
              setStatusModalVisible(true);
            }}
          >
            <Text style={styles.btnSecondaryText}>Change Status</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btnSecondary, { paddingVertical: 6, paddingHorizontal: 12 }]}
            onPress={() => setShowRevokeConfirm(true)}
          >
            <Text style={styles.btnSecondaryText}>Revoke Sessions</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* User Hero Banner */}
        <View style={styles.heroCard}>
          <View style={styles.heroMain}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>
                {user.name ? user.name.slice(0, 2).toUpperCase() : 'U'}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 200 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={styles.heroName}>{user.name || 'Unnamed User'}</Text>
                <View style={[styles.statusBadge, { borderColor: statusColor }]}>
                  <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                  <Text style={[styles.statusText, { color: statusColor }]}>{user.status}</Text>
                </View>
              </View>
              <Text style={styles.heroPhone}>{user.mobile}</Text>
              {user.email && <Text style={styles.heroEmail}>{user.email}</Text>}
              <View style={styles.roleBadgesRow}>
                {user.roles.map((r: string) => (
                  <View
                    key={r}
                    style={[
                      styles.roleBadge,
                      r === 'ADMIN' && { backgroundColor: '#7F1D1D' },
                      r === 'SHOP_OWNER' && { backgroundColor: '#1E3A8A' },
                      r === 'CUSTOMER' && { backgroundColor: '#064E3B' },
                    ]}
                  >
                    <Text style={styles.roleBadgeText}>{r}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>

          {/* Quick Metrics Strip */}
          <View style={styles.metricsStrip}>
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>{user.stats.totalShopsCount}</Text>
              <Text style={styles.metricLabel}>Stores Owned</Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>{user.stats.totalLinkedStoresCount}</Text>
              <Text style={styles.metricLabel}>Linked Merchants</Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={[styles.metricVal, { color: '#AA001A' }]}>
                ₹{(user.stats.totalReceivablesMinor / 100).toFixed(2)}
              </Text>
              <Text style={styles.metricLabel}>Receivables</Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={[styles.metricVal, { color: '#10B981' }]}>
                ₹{(user.stats.totalDueMinor / 100).toFixed(2)}
              </Text>
              <Text style={styles.metricLabel}>Total Due</Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>
                {user.devices.filter((d: AdminUserDeviceSessionDTO) => d.isOnline).length} / {user.devices.length}
              </Text>
              <Text style={styles.metricLabel}>Active Devices</Text>
            </View>
          </View>
        </View>

        {/* Tab Selector Navigation */}
        <View style={styles.tabBar}>
          {(
            [
              { id: 'OVERVIEW', label: 'Overview & Profile' },
              { id: 'STORES', label: `Stores (${user.shops.length + user.customerLinks.length})` },
              { id: 'TRANSACTIONS', label: `Ledger (${user.recentTransactions.length})` },
              { id: 'DEVICES', label: `Devices (${user.devices.length})` },
              { id: 'SECURITY', label: 'Security & Phone Change' },
              { id: 'AUDIT', label: `Audit Log (${user.changeHistory.length})` },
            ] as const
          ).map((t) => (
            <TouchableOpacity
              key={t.id}
              style={[styles.tabItem, activeTab === t.id && styles.tabItemActive]}
              onPress={() => setActiveTab(t.id)}
            >
              <Text
                style={[styles.tabItemText, activeTab === t.id && styles.tabItemTextActive]}
              >
                {t.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* TAB 1: OVERVIEW & PROFILE */}
        {activeTab === 'OVERVIEW' && (
          <View style={[styles.gridRow, { flexDirection: isDesktop ? 'row' : 'column' }]}>
            {/* Left Card: Editable Personal Information */}
            <View style={[styles.card, { flex: 1.2 }]}>
              <Text style={styles.cardHeaderTitle}>Edit Personal Information</Text>
              <Text style={styles.cardHeaderSub}>
                Update the user's primary KYC profile details. All changes are logged to the security audit trail.
              </Text>

              {formSuccess && (
                <View style={styles.successBanner}>
                  <Text style={styles.successBannerText}>{formSuccess}</Text>
                </View>
              )}
              {formError && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{formError}</Text>
                </View>
              )}

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Full Name *</Text>
                <TextInput
                  style={styles.textInput}
                  value={formName}
                  onChangeText={setFormName}
                  placeholder="Enter user full legal name..."
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Email Address</Text>
                <TextInput
                  style={styles.textInput}
                  value={formEmail}
                  onChangeText={setFormEmail}
                  placeholder="name@example.com"
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Preferred Language</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <TouchableOpacity
                        key={l.code}
                        style={[
                          styles.langPill,
                          formLang === l.code && styles.langPillActive,
                        ]}
                        onPress={() => setFormLang(l.code)}
                      >
                        <Text
                          style={[
                            styles.langPillText,
                            formLang === l.code && styles.langPillTextActive,
                          ]}
                        >
                          {l.native} ({l.code})
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Profile Avatar URL</Text>
                <TextInput
                  style={styles.textInput}
                  value={formAvatar}
                  onChangeText={setFormAvatar}
                  placeholder="https://..."
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  autoCapitalize="none"
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Reason for Edit (Optional note)</Text>
                <TextInput
                  style={styles.textInput}
                  value={formReason}
                  onChangeText={setFormReason}
                  placeholder="Documented justification for profile change..."
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                />
              </View>

              <TouchableOpacity
                style={[
                  styles.btnPrimary,
                  updateProfileMutation.isPending && { opacity: 0.7 },
                  { marginTop: 8 },
                ]}
                onPress={() => updateProfileMutation.mutate()}
                disabled={updateProfileMutation.isPending}
              >
                {updateProfileMutation.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.btnPrimaryText}>Save Profile Changes</Text>
                )}
              </TouchableOpacity>
            </View>

            {/* Right Card: Read-Only Account Information */}
            <View style={[styles.card, { flex: 1 }]}>
              <Text style={styles.cardHeaderTitle}>Account Information</Text>
              <Text style={styles.cardHeaderSub}>
                Immutable account identifiers, authentication telemetry, and lifecycle metadata.
              </Text>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>User ID</Text>
                <Text style={styles.infoValMono}>{user.id}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Primary Phone</Text>
                <Text style={styles.infoVal}>{user.mobile}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Mobile Verified</Text>
                <Text style={[styles.infoVal, { color: user.isMobileVerified ? '#10B981' : '#F59E0B' }]}>
                  {user.isMobileVerified ? '✓ Verified (OTP)' : 'Pending'}
                </Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Email Verified</Text>
                <Text style={styles.infoVal}>
                  {user.isEmailVerified ? '✓ Verified' : 'Unverified'}
                </Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Primary Store ID</Text>
                <Text style={styles.infoValMono}>{user.primaryShopId || 'None assigned'}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Token Version</Text>
                <Text style={styles.infoVal}>{user.tokenVersion} (Active Epoch)</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Registration Date</Text>
                <Text style={styles.infoVal}>
                  {new Date(user.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Last Active Timestamp</Text>
                <Text style={styles.infoVal}>
                  {user.lastLoginAt
                    ? new Date(user.lastLoginAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'No telemetry recorded'}
                </Text>
              </View>

              <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.infoLabel}>Last Updated</Text>
                <Text style={styles.infoVal}>
                  {new Date(user.updatedAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* TAB 2: STORES & ASSOCIATIONS */}
        {activeTab === 'STORES' && (
          <View style={{ gap: 20 }}>
            {/* Owned Stores */}
            <View style={styles.card}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View>
                  <Text style={styles.cardHeaderTitle}>Owned Outlets & Stores (Retailer)</Text>
                  <Text style={styles.cardHeaderSub}>
                    Physical or digital stores registered under this merchant identity.
                  </Text>
                </View>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>{user.shops.length} Stores</Text>
                </View>
              </View>

              {user.shops.length > 0 ? (
                <View style={styles.table}>
                  <View style={styles.tableHeaderRow}>
                    <Text style={[styles.tableHeaderCell, { flex: 1.5 }]}>Store Name</Text>
                    <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Category</Text>
                    <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Contact Phone</Text>
                    <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Customers</Text>
                    <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Receivables</Text>
                    <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Status</Text>
                  </View>
                  {user.shops.map((s: AdminUserShopAssociationDTO) => (
                    <View key={s.id} style={styles.tableBodyRow}>
                      <View style={{ flex: 1.5 }}>
                        <Text style={styles.rowPrimaryText}>{s.name}</Text>
                        {s.isPrimary && (
                          <Text style={[styles.rowSubText, { color: '#AA001A', fontWeight: '700' }]}>
                            ★ Primary Store
                          </Text>
                        )}
                      </View>
                      <Text style={[styles.rowSubText, { flex: 1 }]}>{s.category || 'Retail'}</Text>
                      <Text style={[styles.rowSubText, { flex: 1 }]}>{s.contactPhone || '—'}</Text>
                      <Text style={[styles.rowPrimaryText, { flex: 1 }]}>{s.customerCount}</Text>
                      <Text style={[styles.amountText, { flex: 1, color: '#AA001A' }]}>
                        ₹{(s.totalReceivablesMinor / 100).toFixed(2)}
                      </Text>
                      <View style={{ flex: 1 }}>
                        <View
                          style={[
                            styles.statusBadge,
                            {
                              borderColor: s.status === 'ACTIVE' ? '#10B981' : '#EF4444',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusText,
                              { color: s.status === 'ACTIVE' ? '#10B981' : '#EF4444' },
                            ]}
                          >
                            {s.status}
                          </Text>
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.emptyText}>No owned stores registered to this user account.</Text>
              )}
            </View>

            {/* Linked Customer Store Relationships */}
            <View style={styles.card}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View>
                  <Text style={styles.cardHeaderTitle}>Linked Merchant Ledgers (Customer)</Text>
                  <Text style={styles.cardHeaderSub}>
                    Stores where this user maintains an active credit / debit account relationship.
                  </Text>
                </View>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>{user.customerLinks.length} Merchants</Text>
                </View>
              </View>

              {user.customerLinks.length > 0 ? (
                <View style={styles.table}>
                  <View style={styles.tableHeaderRow}>
                    <Text style={[styles.tableHeaderCell, { flex: 1.5 }]}>Merchant Store</Text>
                    <Text style={[styles.tableHeaderCell, { flex: 1.2 }]}>Ledger Name</Text>
                    <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Current Balance</Text>
                    <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Account Linking</Text>
                    <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Invitation</Text>
                  </View>
                  {user.customerLinks.map((cl: AdminUserCustomerAssociationDTO, idx: number) => (
                    <View key={cl.shopId + idx} style={styles.tableBodyRow}>
                      <Text style={[styles.rowPrimaryText, { flex: 1.5 }]}>{cl.shopName}</Text>
                      <Text style={[styles.rowSubText, { flex: 1.2 }]}>{cl.customerName}</Text>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.amountText,
                            { color: cl.currentBalanceMinor > 0 ? '#AA001A' : '#10B981' },
                          ]}
                        >
                          ₹{(cl.currentBalanceMinor / 100).toFixed(2)}
                        </Text>
                        <Text style={styles.rowSubText}>
                          {cl.currentBalanceMinor > 0 ? 'Credit Due' : 'Settled'}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <View
                          style={[
                            styles.statusBadge,
                            {
                              borderColor: cl.linkingStatus === 'LINKED' ? '#10B981' : '#F59E0B',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusText,
                              { color: cl.linkingStatus === 'LINKED' ? '#10B981' : '#F59E0B' },
                            ]}
                          >
                            {cl.linkingStatus}
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.rowSubText, { flex: 1 }]}>{cl.invitationStatus}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.emptyText}>No linked merchant ledgers found for this customer.</Text>
              )}
            </View>
          </View>
        )}

        {/* TAB 3: TRANSACTIONS */}
        {activeTab === 'TRANSACTIONS' && (
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Text style={styles.cardHeaderTitle}>Recent Transactions Ledger</Text>
                <Text style={styles.cardHeaderSub}>
                  Combined chronological ledger entries across merchant store credit and customer payments.
                </Text>
              </View>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{user.recentTransactions.length} Entries</Text>
              </View>
            </View>

            {user.recentTransactions.length > 0 ? (
              <View style={styles.table}>
                <View style={styles.tableHeaderRow}>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Type</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1.2 }]}>Store</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1.2 }]}>Counterparty</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Amount (₹)</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Date</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Status</Text>
                </View>
                {user.recentTransactions.map((tx: any) => (
                  <View key={tx.id} style={styles.tableBodyRow}>
                    <View style={{ flex: 1 }}>
                      <View
                        style={[
                          styles.typeBadge,
                          tx.type === 'CREDIT' ? styles.typeBadgeCredit : styles.typeBadgeDebit,
                        ]}
                      >
                        <Text
                          style={[
                            styles.typeBadgeText,
                            tx.type === 'CREDIT' ? { color: '#EF4444' } : { color: '#10B981' },
                          ]}
                        >
                          {tx.type}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.rowPrimaryText, { flex: 1.2 }]}>{tx.shopName || 'Store'}</Text>
                    <View style={{ flex: 1.2 }}>
                      <Text style={styles.rowPrimaryText}>{tx.customerName}</Text>
                      <Text style={styles.rowSubText}>{tx.customerPhone}</Text>
                    </View>
                    <Text
                      style={[
                        styles.amountText,
                        { flex: 1, color: tx.type === 'CREDIT' ? '#AA001A' : '#10B981' },
                      ]}
                    >
                      {tx.type === 'CREDIT' ? '+' : '-'} ₹{tx.amountRupees.toFixed(2)}
                    </Text>
                    <Text style={[styles.rowSubText, { flex: 1 }]}>
                      {new Date(tx.effectiveDate).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.rowSubText,
                          {
                            color: tx.status === 'FINALIZED' ? '#10B981' : '#F59E0B',
                            fontWeight: '700',
                          },
                        ]}
                      >
                        {tx.status}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.emptyText}>No financial transactions recorded for this user.</Text>
            )}
          </View>
        )}

        {/* TAB 4: DEVICES & ACTIVE SESSIONS */}
        {activeTab === 'DEVICES' && (
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Text style={styles.cardHeaderTitle}>Registered Devices & Active Sessions</Text>
                <Text style={styles.cardHeaderSub}>
                  Hardware telemetry, operating system distribution, and real-time connectivity status.
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.btnSecondary, { paddingVertical: 6, paddingHorizontal: 12 }]}
                onPress={() => setShowRevokeConfirm(true)}
              >
                <Text style={styles.btnSecondaryText}>Force Revoke All Sessions</Text>
              </TouchableOpacity>
            </View>

            {user.devices.length > 0 ? (
              <View style={styles.table}>
                <View style={styles.tableHeaderRow}>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Platform</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1.5 }]}>Installation UUID</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>App Version</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Connection</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1.2 }]}>Last Heartbeat</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Session Status</Text>
                </View>
                {user.devices.map((d: AdminUserDeviceSessionDTO) => (
                  <View key={d.id} style={styles.tableBodyRow}>
                    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.rowPrimaryText}>{d.platform}</Text>
                    </View>
                    <Text style={[styles.infoValMono, { flex: 1.5 }]}>{d.installationId}</Text>
                    <Text style={[styles.rowSubText, { flex: 1 }]}>
                      v{d.appVersion} {d.buildNumber ? `(${d.buildNumber})` : ''}
                    </Text>
                    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View
                        style={[
                          styles.statusDot,
                          { backgroundColor: d.isOnline ? '#10B981' : '#64748B' },
                        ]}
                      />
                      <Text
                        style={[
                          styles.rowSubText,
                          { color: d.isOnline ? '#10B981' : '#64748B', fontWeight: '600' },
                        ]}
                      >
                        {d.isOnline ? 'Online' : 'Offline'}
                      </Text>
                    </View>
                    <Text style={[styles.rowSubText, { flex: 1.2 }]}>
                      {d.lastHeartbeatAt
                        ? new Date(d.lastHeartbeatAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <View
                        style={[
                          styles.statusBadge,
                          { borderColor: d.status === 'ACTIVE' ? '#10B981' : '#EF4444' },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusText,
                            { color: d.status === 'ACTIVE' ? '#10B981' : '#EF4444' },
                          ]}
                        >
                          {d.status}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.emptyText}>No registered mobile or web devices found for this user.</Text>
            )}
          </View>
        )}

        {/* TAB 5: SECURITY & MOBILE NUMBER CHANGE */}
        {activeTab === 'SECURITY' && (
          <View style={{ gap: 20 }}>
            {/* Critical Security Workflow: Mobile Number Change */}
            <View style={styles.card}>
              <View style={styles.warningAlertBox}>
                <Text style={styles.warningAlertTitle}>
                  ⚠️ Critical Security Control: Phone Number Modification
                </Text>
                <Text style={styles.warningAlertText}>
                  Changing a user's mobile number alters their primary authentication identifier.
                  To protect against unauthorized account takeovers, an OTP challenge must be successfully
                  verified on the new phone number.
                  Account merging is strictly forbidden—if the new number belongs to an existing account, the operation is blocked.
                  Upon verification, all active sessions on previous devices will be immediately revoked.
                </Text>
              </View>

              <Text style={[styles.cardHeaderTitle, { marginTop: 16 }]}>
                Update Primary Mobile Number
              </Text>
              <Text style={styles.cardHeaderSub}>
                Current verified phone number: <Text style={{ fontWeight: '800' }}>{user.mobile}</Text>
              </Text>

              {mobileSuccess && (
                <View style={styles.successBanner}>
                  <Text style={styles.successBannerText}>{mobileSuccess}</Text>
                </View>
              )}
              {mobileError && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{mobileError}</Text>
                </View>
              )}

              {/* Step 1: Request OTP */}
              {!mobileOtpDispatched ? (
                <View style={{ marginTop: 12, maxWidth: 500 }}>
                  <Text style={styles.formLabel}>New Indian Mobile Number *</Text>
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                    <View style={styles.prefixBox}>
                      <Text style={styles.prefixText}>+91</Text>
                    </View>
                    <TextInput
                      style={[styles.textInput, { flex: 1 }]}
                      value={newMobile}
                      onChangeText={setNewMobile}
                      placeholder="10-digit mobile number (e.g. 9876543210)"
                      placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                      keyboardType="phone-pad"
                      maxLength={10}
                    />
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.btnPrimary,
                      requestOtpMutation.isPending && { opacity: 0.7 },
                      { marginTop: 14 },
                    ]}
                    onPress={() => requestOtpMutation.mutate()}
                    disabled={requestOtpMutation.isPending}
                  >
                    {requestOtpMutation.isPending ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.btnPrimaryText}>Send Verification OTP Code</Text>
                    )}
                  </TouchableOpacity>
                </View>
              ) : (
                /* Step 2: Verify OTP */
                <View style={{ marginTop: 12, maxWidth: 500 }}>
                  <View style={{ marginBottom: 12 }}>
                    <Text style={styles.formLabel}>Verification Code (Sent to +91{newMobile}) *</Text>
                    {mobileDevOtp && (
                      <View style={styles.devOtpBadge}>
                        <Text style={styles.devOtpBadgeText}>
                          Dev OTP Code: {mobileDevOtp}
                        </Text>
                      </View>
                    )}
                    <TextInput
                      style={[styles.textInput, { letterSpacing: 4, fontWeight: '800', fontSize: 16 }]}
                      value={mobileOtp}
                      onChangeText={setMobileOtp}
                      placeholder="6-digit OTP code"
                      placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                      keyboardType="number-pad"
                      maxLength={6}
                    />
                  </View>

                  <View style={{ marginBottom: 12 }}>
                    <Text style={styles.formLabel}>Mandatory Administrative Reason *</Text>
                    <TextInput
                      style={styles.textInput}
                      value={mobileChangeReason}
                      onChangeText={setMobileChangeReason}
                      placeholder="Documented KYC justification for phone change..."
                      placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                    />
                  </View>

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity
                      style={[styles.btnSecondary, { flex: 1 }]}
                      onPress={() => setMobileOtpDispatched(false)}
                    >
                      <Text style={styles.btnSecondaryText}>Change Number</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.btnPrimary,
                        verifyMobileMutation.isPending && { opacity: 0.7 },
                        { flex: 1.5 },
                      ]}
                      onPress={() => verifyMobileMutation.mutate()}
                      disabled={verifyMobileMutation.isPending}
                    >
                      {verifyMobileMutation.isPending ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.btnPrimaryText}>Verify & Update Number</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>

            {/* Account Status Card */}
            <View style={styles.card}>
              <Text style={styles.cardHeaderTitle}>Account Lifecycle Status Management</Text>
              <Text style={styles.cardHeaderSub}>
                Transition the account state across Active, Suspended, Pending Verification, or Deactivated.
              </Text>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
                <Text style={styles.infoLabel}>Current Status:</Text>
                <View style={[styles.statusBadge, { borderColor: statusColor }]}>
                  <Text style={[styles.statusText, { color: statusColor }]}>{user.status}</Text>
                </View>
                <TouchableOpacity
                  style={[styles.btnSecondary, { paddingVertical: 6, paddingHorizontal: 12 }]}
                  onPress={() => {
                    setSelectedStatus(user.status);
                    setStatusReason('');
                    setStatusError(null);
                    setStatusModalVisible(true);
                  }}
                >
                  <Text style={styles.btnSecondaryText}>Update Account Status</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* TAB 6: AUDIT LOG */}
        {activeTab === 'AUDIT' && (
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Text style={styles.cardHeaderTitle}>Administrative Audit & Change History</Text>
                <Text style={styles.cardHeaderSub}>
                  Immutable audit records of all profile adjustments, status updates, and phone number changes.
                </Text>
              </View>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{user.changeHistory.length} Logs</Text>
              </View>
            </View>

            {user.changeHistory.length > 0 ? (
              <View style={styles.table}>
                <View style={styles.tableHeaderRow}>
                  <Text style={[styles.tableHeaderCell, { flex: 1.4 }]}>Action</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1.2 }]}>Actor</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1.8 }]}>Reason / Details</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1.2 }]}>Timestamp</Text>
                </View>
                {user.changeHistory.map((a: AdminUserAuditLogItemDTO) => (
                  <View key={a.id} style={styles.tableBodyRow}>
                    <View style={{ flex: 1.4 }}>
                      <Text style={styles.rowPrimaryText}>{a.action}</Text>
                      {a.metadata && (
                        <Text style={[styles.infoValMono, { fontSize: 10, marginTop: 2 }]}>
                          {JSON.stringify(a.metadata).slice(0, 80)}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1.2 }}>
                      <Text style={styles.rowPrimaryText}>{a.actorName || 'Administrator'}</Text>
                      <Text style={styles.rowSubText}>{a.actorMobile || a.actorId}</Text>
                    </View>
                    <Text style={[styles.rowSubText, { flex: 1.8 }]}>{a.reason || '—'}</Text>
                    <Text style={[styles.rowSubText, { flex: 1.2 }]}>
                      {new Date(a.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.emptyText}>No audit log entries recorded for this user.</Text>
            )}
          </View>
        )}
      </ScrollView>

      {/* Account Status Modal */}
      {statusModalVisible && (
        <Modal visible transparent animationType="fade">
          <View
            style={[
              styles.modalOverlay,
              {
                justifyContent: isKeyboardVisible && !isDesktop ? 'flex-start' : 'center',
                paddingTop: isKeyboardVisible && !isDesktop ? 60 : 0,
              },
            ]}
          >
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Update Account Status: {user.mobile}</Text>
              <Text style={styles.cardHeaderSub}>
                Select the target account lifecycle status and provide a mandatory administrative justification.
              </Text>

              {statusError && (
                <View style={[styles.errorBanner, { marginVertical: 10 }]}>
                  <Text style={styles.errorBannerText}>{statusError}</Text>
                </View>
              )}

              <Text style={[styles.formLabel, { marginTop: 12 }]}>Target Status *</Text>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginVertical: 8 }}>
                {(['ACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION', 'DEACTIVATED'] as const).map((st) => (
                  <TouchableOpacity
                    key={st}
                    style={[
                      styles.langPill,
                      selectedStatus === st && styles.langPillActive,
                      selectedStatus === st && st === 'SUSPENDED' && { backgroundColor: '#7F1D1D' },
                    ]}
                    onPress={() => setSelectedStatus(st)}
                  >
                    <Text
                      style={[
                        styles.langPillText,
                        selectedStatus === st && styles.langPillTextActive,
                      ]}
                    >
                      {st}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.formLabel, { marginTop: 10 }]}>Mandatory Documented Reason *</Text>
              <TextInput
                style={[styles.textInput, { marginVertical: 8 }]}
                value={statusReason}
                onChangeText={setStatusReason}
                placeholder="Reason for account status change..."
                placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
              />

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, justifyContent: 'flex-end' }}>
                <TouchableOpacity
                  style={styles.btnSecondary}
                  onPress={() => setStatusModalVisible(false)}
                >
                  <Text style={styles.btnSecondaryText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.btnPrimary,
                    updateStatusMutation.isPending && { opacity: 0.7 },
                  ]}
                  onPress={() => updateStatusMutation.mutate()}
                  disabled={updateStatusMutation.isPending}
                >
                  {updateStatusMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.btnPrimaryText}>Confirm Status Update</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Revoke Sessions Confirmation */}
      {showRevokeConfirm && (
        <ConfirmDialog
          visible={true}
          title={`Revoke All Sessions for ${user.mobile}`}
          message="This will immediately invalidate all active JWT refresh tokens and terminate sessions on all devices registered to this user."
          onConfirm={() => revokeSessionsMutation.mutate()}
          onCancel={() => setShowRevokeConfirm(false)}
        />
      )}
    </View>
  );
}

const createEditorStyles = (isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: isDark ? '#0B0F19' : '#F5F6FA',
    },
    topNav: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 14,
      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1E293B' : '#E2E8F0',
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    backBtnText: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 14,
      fontWeight: '700',
    },
    refreshIconBtn: {
      padding: 8,
      borderRadius: 6,
      backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
    },
    scrollContent: {
      padding: 20,
      paddingBottom: 40,
      gap: 20,
    },
    heroCard: {
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
      padding: 20,
      gap: 20,
    },
    heroMain: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      flexWrap: 'wrap',
    },
    avatarCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: '#AA001A',
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      color: '#FFFFFF',
      fontSize: 22,
      fontWeight: '800',
    },
    heroName: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 20,
      fontWeight: '800',
    },
    heroPhone: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 14,
      fontWeight: '600',
      marginTop: 2,
    },
    heroEmail: {
      color: isDark ? '#64748B' : '#64748B',
      fontSize: 12,
      marginTop: 1,
    },
    roleBadgesRow: {
      flexDirection: 'row',
      gap: 6,
      marginTop: 8,
      flexWrap: 'wrap',
    },
    roleBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 4,
    },
    roleBadgeText: {
      color: '#FFFFFF',
      fontSize: 10,
      fontWeight: '700',
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 12,
      borderWidth: 1,
    },
    statusDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    statusText: {
      fontSize: 11,
      fontWeight: '800',
    },
    metricsStrip: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
      borderRadius: 8,
      padding: 14,
      gap: 16,
      borderWidth: 1,
      borderColor: isDark ? '#1E293B' : '#E2E8F0',
    },
    metricItem: {
      flex: 1,
      minWidth: 120,
    },
    metricVal: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 18,
      fontWeight: '800',
    },
    metricLabel: {
      color: isDark ? '#94A3B8' : '#64748B',
      fontSize: 11,
      fontWeight: '600',
      marginTop: 2,
    },
    tabBar: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    tabItem: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 8,
      backgroundColor: isDark ? '#1E293B' : '#E2E8F0',
    },
    tabItemActive: {
      backgroundColor: '#AA001A',
    },
    tabItemText: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 12,
      fontWeight: '700',
    },
    tabItemTextActive: {
      color: '#FFFFFF',
    },
    gridRow: {
      gap: 20,
    },
    card: {
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
      padding: 20,
    },
    cardHeaderTitle: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 16,
      fontWeight: '800',
    },
    cardHeaderSub: {
      color: isDark ? '#94A3B8' : '#64748B',
      fontSize: 12,
      marginTop: 2,
      marginBottom: 16,
    },
    formGroup: {
      marginBottom: 14,
    },
    formLabel: {
      color: isDark ? '#E2E8F0' : '#334155',
      fontSize: 12,
      fontWeight: '700',
      marginBottom: 6,
    },
    textInput: {
      backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
      borderRadius: 8,
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 13,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    langPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
    },
    langPillActive: {
      backgroundColor: '#AA001A',
      borderColor: '#AA001A',
    },
    langPillText: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 11,
      fontWeight: '600',
    },
    langPillTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    btnPrimary: {
      backgroundColor: '#AA001A',
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    btnPrimaryText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '700',
    },
    btnSecondary: {
      backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    btnSecondaryText: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 12,
      fontWeight: '700',
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1F2937' : '#F1F5F9',
    },
    infoLabel: {
      color: isDark ? '#94A3B8' : '#64748B',
      fontSize: 12,
      fontWeight: '600',
    },
    infoVal: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 12,
      fontWeight: '700',
    },
    infoValMono: {
      color: isDark ? '#38BDF8' : '#0284C7',
      fontSize: 11,
      fontFamily: 'monospace',
      fontWeight: '600',
    },
    countBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 12,
      backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
    },
    countBadgeText: {
      color: isDark ? '#94A3B8' : '#475569',
      fontSize: 11,
      fontWeight: '700',
    },
    table: {
      borderRadius: 8,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
      overflow: 'hidden',
    },
    tableHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1F2937' : '#E2E8F0',
    },
    tableHeaderCell: {
      color: isDark ? '#94A3B8' : '#64748B',
      fontSize: 11,
      fontWeight: '700',
    },
    tableBodyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1F2937' : '#F1F5F9',
    },
    rowPrimaryText: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 12,
      fontWeight: '700',
    },
    rowSubText: {
      color: isDark ? '#94A3B8' : '#64748B',
      fontSize: 11,
      marginTop: 2,
    },
    amountText: {
      fontSize: 12,
      fontWeight: '800',
    },
    typeBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      alignSelf: 'flex-start',
    },
    typeBadgeCredit: {
      backgroundColor: isDark ? '#3D151A' : '#FEE2E2',
    },
    typeBadgeDebit: {
      backgroundColor: isDark ? '#0D3325' : '#DCFCE7',
    },
    typeBadgeText: {
      fontSize: 9,
      fontWeight: '800',
    },
    emptyText: {
      color: isDark ? '#64748B' : '#94A3B8',
      fontSize: 12,
      fontStyle: 'italic',
      marginTop: 8,
    },
    warningAlertBox: {
      backgroundColor: isDark ? '#2C1810' : '#FFFBEB',
      borderColor: isDark ? '#B45309' : '#FDE68A',
      borderWidth: 1,
      borderRadius: 8,
      padding: 14,
      gap: 4,
    },
    warningAlertTitle: {
      color: isDark ? '#FDE68A' : '#92400E',
      fontSize: 13,
      fontWeight: '800',
    },
    warningAlertText: {
      color: isDark ? '#FCD34D' : '#78350F',
      fontSize: 11,
      lineHeight: 16,
    },
    prefixBox: {
      backgroundColor: isDark ? '#1E293B' : '#E2E8F0',
      borderWidth: 1,
      borderColor: isDark ? '#334155' : '#CBD5E1',
      borderRadius: 8,
      paddingHorizontal: 12,
      justifyContent: 'center',
    },
    prefixText: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 13,
      fontWeight: '700',
    },
    devOtpBadge: {
      backgroundColor: '#AA001A',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 4,
      alignSelf: 'flex-start',
      marginBottom: 6,
    },
    devOtpBadgeText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '800',
    },
    successBanner: {
      backgroundColor: isDark ? '#064E3B' : '#DCFCE7',
      borderColor: isDark ? '#059669' : '#86EFAC',
      borderWidth: 1,
      borderRadius: 6,
      padding: 10,
      marginBottom: 12,
    },
    successBannerText: {
      color: isDark ? '#34D399' : '#15803D',
      fontSize: 12,
      fontWeight: '700',
    },
    errorBanner: {
      backgroundColor: isDark ? '#450A0A' : '#FEE2E2',
      borderColor: isDark ? '#DC2626' : '#FCA5A5',
      borderWidth: 1,
      borderRadius: 6,
      padding: 10,
      marginBottom: 12,
    },
    errorBannerText: {
      color: isDark ? '#F87171' : '#B91C1C',
      fontSize: 12,
      fontWeight: '700',
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    modalCard: {
      width: '100%',
      maxWidth: 480,
      backgroundColor: isDark ? '#111827' : '#FFFFFF',
      borderRadius: 12,
      padding: 20,
      borderWidth: 1,
      borderColor: isDark ? '#1F2937' : '#E2E8F0',
    },
    modalTitle: {
      color: isDark ? '#F8FAFC' : '#0F172A',
      fontSize: 16,
      fontWeight: '800',
      marginBottom: 4,
    },
    mutedText: {
      color: isDark ? '#94A3B8' : '#64748B',
      fontSize: 12,
    },
  });
