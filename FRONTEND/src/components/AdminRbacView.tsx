import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AdminRole,
  AdminPermission,
  AdminPermissionCategory,
  ALL_ADMIN_PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  ADMIN_ROLE_METADATA,
  AdminUserItemDTO,
  AdminRbacOverviewDTO,
  CreateAdminUserPayload,
  UpdateAdminUserPayload,
  UserStatus,
} from '@hisaab/contracts';
import {
  fetchAdminRbacOverview,
  fetchAdminRbacUsers,
  createAdminUser,
  issueAdminPin,
  updateAdminUser,
  revokeAdminAccess,
} from '../api/client';
import { Icon } from './primitives/Icon';
import { useTheme } from '../contexts/ThemeContext';

export type RbacViewTab = 'DIRECTORY' | 'MATRIX';

export const AdminRbacView: React.FC = () => {
  const { isDark } = useTheme();
  const { width } = useWindowDimensions();
  const isCompact = width < 720;
  const queryClient = useQueryClient();

  // Navigation & Filter state
  const [activeTab, setActiveTab] = useState<RbacViewTab>('DIRECTORY');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedAdmin, setSelectedAdmin] = useState<AdminUserItemDTO | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isRevokeModalOpen, setIsRevokeModalOpen] = useState(false);

  // Form states for Add Admin
  const [addName, setAddName] = useState('');
  const [addMobile, setAddMobile] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addRole, setAddRole] = useState<AdminRole>('ADMIN');
  const [addDepartment, setAddDepartment] = useState('');
  const [addTitle, setAddTitle] = useState('');
  const [addMfa, setAddMfa] = useState(false);
  const [addCustomPerms, setAddCustomPerms] = useState<AdminPermission[]>([]);
  const [addReason, setAddReason] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  // Form states for Edit Admin
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<AdminRole>('ADMIN');
  const [editDepartment, setEditDepartment] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editStatus, setEditStatus] = useState<UserStatus>('ACTIVE');
  const [editMfa, setEditMfa] = useState(false);
  const [editCustomPerms, setEditCustomPerms] = useState<AdminPermission[]>([]);
  const [editReason, setEditReason] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [issuedPin, setIssuedPin] = useState<{ mobile: string; pin: string; sms: boolean } | null>(null);

  // Form state for Revoke Admin
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeError, setRevokeError] = useState<string | null>(null);

  // Notification / Alert Banner
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 4000);
  };

  // 1. Fetch RBAC Overview
  const { data: rbacOverview, isLoading: isOverviewLoading } = useQuery<AdminRbacOverviewDTO>({
    queryKey: ['admin', 'rbac', 'overview'],
    queryFn: async () => {
      const res = await fetchAdminRbacOverview();
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    refetchInterval: 60000,
  });

  // 2. Fetch Administrators List
  const { data: adminUsers, isLoading: isUsersLoading, refetch: refetchUsers } = useQuery<AdminUserItemDTO[]>({
    queryKey: ['admin', 'admins', searchQuery, roleFilter, statusFilter],
    queryFn: async () => {
      const res = await fetchAdminRbacUsers({
        search: searchQuery || undefined,
        role: roleFilter !== 'ALL' ? roleFilter : undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
  });

  // 3. Create Admin Mutation
  const createMutation = useMutation({
    mutationFn: async (payload: CreateAdminUserPayload) => {
      const res = await createAdminUser(payload);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'rbac'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'admins'] });
      setIsAddModalOpen(false);
      resetAddForm();
      if (data.temporaryPin) {
        setIssuedPin({ mobile: data.mobile, pin: data.temporaryPin, sms: Boolean(data.pinSmsDelivered) });
      }
      showToast(
        data.pinSmsDelivered
          ? `PIN sent by SMS to ${data.mobile}.`
          : `SMS is not configured. The PIN is shown once for ${data.mobile}.`
      );
    },
    onError: (err: any) => {
      setAddError(err.message || 'Failed to provision administrator.');
    },
  });

  // 4. Update Admin Mutation
  const updateMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: UpdateAdminUserPayload }) => {
      const res = await updateAdminUser(id, payload);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'rbac'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'admins'] });
      setIsEditModalOpen(false);
      showToast(`Privileges for ${data.name || data.mobile} updated successfully.`);
    },
    onError: (err: any) => {
      setEditError(err.message || 'Failed to update administrator.');
    },
  });

  // 5. Revoke Admin Mutation
  const revokeMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const res = await revokeAdminAccess(id, reason);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'rbac'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'admins'] });
      setIsRevokeModalOpen(false);
      setRevokeReason('');
      showToast('Administrator privileges successfully revoked.');
    },
    onError: (err: any) => {
      setRevokeError(err.message || 'Failed to revoke administrator privileges.');
    },
  });

  const resetAddForm = () => {
    setAddName('');
    setAddMobile('');
    setAddEmail('');
    setAddRole('ADMIN');
    setAddDepartment('');
    setAddTitle('');
    setAddMfa(false);
    setAddCustomPerms([]);
    setAddReason('');
    setAddError(null);
  };

  const handleOpenEdit = (admin: AdminUserItemDTO) => {
    setSelectedAdmin(admin);
    setEditName(admin.name || '');
    setEditEmail(admin.email || '');
    setEditRole(admin.adminRole);
    setEditDepartment(admin.department || '');
    setEditTitle(admin.title || '');
    setEditStatus(admin.status);
    setEditMfa(admin.mfaEnforced ?? false);
    setEditCustomPerms(admin.permissions || []);
    setEditReason('');
    setEditError(null);
    setIsEditModalOpen(true);
  };

  const handleOpenRevoke = (admin: AdminUserItemDTO) => {
    setSelectedAdmin(admin);
    setRevokeReason('');
    setRevokeError(null);
    setIsRevokeModalOpen(true);
  };

  const handleToggleAddPerm = (perm: AdminPermission) => {
    setAddCustomPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleToggleEditPerm = (perm: AdminPermission) => {
    setEditCustomPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleAddSubmit = () => {
    setAddError(null);
    if (!addName.trim()) {
      setAddError('Administrator name is required.');
      return;
    }
    if (!addMobile.trim()) {
      setAddError('Valid Indian mobile number is required.');
      return;
    }
    if (!addReason.trim()) {
      setAddError('Documented justification reason is mandatory for audit logging.');
      return;
    }

    createMutation.mutate({
      name: addName.trim(),
      mobile: addMobile.trim(),
      email: addEmail.trim() || undefined,
      adminRole: addRole,
      department: addDepartment.trim() || undefined,
      title: addTitle.trim() || undefined,
      mfaEnforced: addMfa,
      customPermissions: addCustomPerms,
      reason: addReason.trim(),
    });
  };

  const handleEditSubmit = () => {
    if (!selectedAdmin) return;
    setEditError(null);
    if (!editReason.trim()) {
      setEditError('Documented justification reason is mandatory for audit logging.');
      return;
    }

    updateMutation.mutate({
      id: selectedAdmin.id,
      payload: {
        name: editName.trim() || undefined,
        email: editEmail.trim() || undefined,
        adminRole: editRole,
        department: editDepartment.trim() || undefined,
        title: editTitle.trim() || undefined,
        status: editStatus,
        mfaEnforced: editMfa,
        customPermissions: editCustomPerms,
        reason: editReason.trim(),
      },
    });
  };

  const handleRevokeSubmit = () => {
    if (!selectedAdmin) return;
    setRevokeError(null);
    if (!revokeReason.trim()) {
      setRevokeError('Documented justification reason is mandatory for revocation.');
      return;
    }

    revokeMutation.mutate({
      id: selectedAdmin.id,
      reason: revokeReason.trim(),
    });
  };

  // Group permissions by category for modals and matrix
  const permissionsByCategory = useMemo(() => {
    const map = new Map<AdminPermissionCategory, typeof ALL_ADMIN_PERMISSIONS>();
    for (const p of ALL_ADMIN_PERMISSIONS) {
      if (!map.has(p.category)) map.set(p.category, []);
      map.get(p.category)!.push(p);
    }
    return Array.from(map.entries());
  }, []);

  // Theme-aware color palette
  const c = useMemo(
    () => ({
      bg: isDark ? '#0B0F17' : '#F8FAFC',
      cardBg: isDark ? '#111827' : '#FFFFFF',
      border: isDark ? '#1F2937' : '#E2E8F0',
      text: isDark ? '#F9FAFB' : '#0F172A',
      subText: isDark ? '#9CA3AF' : '#64748B',
      inputBg: isDark ? '#1E293B' : '#F1F5F9',
      inputText: isDark ? '#F9FAFB' : '#0F172A',
      tableHeaderBg: isDark ? '#1E293B' : '#F8FAFC',
      rowHover: isDark ? '#1F2937' : '#F8FAFC',
      crimson: '#AA001A',
      crimsonLight: isDark ? '#3B070E' : '#FFEBEF',
      blue: '#0284C7',
      blueLight: isDark ? '#082F49' : '#E0F2FE',
      green: '#10B981',
      greenLight: isDark ? '#064E3B' : '#D1FAE5',
      yellow: '#EAB308',
      yellowLight: isDark ? '#422006' : '#FEF9C3',
      purple: '#8B5CF6',
      purpleLight: isDark ? '#2E1065' : '#EDE9FE',
    }),
    [isDark]
  );

  const issuePinMutation = useMutation({
    mutationFn: async () => {
      if (!selectedAdmin) throw new Error('Select an administrator first.');
      const res = await issueAdminPin(selectedAdmin.id, editReason.trim() || 'Issued a new temporary admin PIN');
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      if (data.temporaryPin) {
        setIssuedPin({ mobile: data.mobile, pin: data.temporaryPin, sms: Boolean(data.pinSmsDelivered) });
      }
      setIsEditModalOpen(false);
    },
    onError: (err: any) => setEditError(err.message || 'Could not issue a PIN.'),
  });

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: c.bg, width: '100%' }]}
      contentContainerStyle={[styles.contentPadding, { width: '100%' }]}
    >
      <Modal visible={!!issuedPin} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: c.cardBg, borderColor: c.border, maxWidth: 420 }]}>
            <Text style={[styles.modalTitle, { color: c.text }]}>Temporary admin PIN</Text>
            <Text style={[styles.checkboxSub, { color: c.subText, marginTop: 8 }]}>
              {issuedPin?.sms
                ? `Also sent by SMS to ${issuedPin.mobile}.`
                : `SMS is not configured, so this PIN was not texted. Give it to ${issuedPin?.mobile} directly. It is shown only once.`}
            </Text>
            <Text style={{ fontSize: 28, fontWeight: '800', letterSpacing: 6, color: c.text, marginVertical: 18, textAlign: 'center' }}>
              {issuedPin?.pin}
            </Text>
            <TouchableOpacity style={[styles.primaryButton, { backgroundColor: c.crimson, alignSelf: 'flex-end' }]} onPress={() => setIssuedPin(null)}>
              <Text style={styles.primaryButtonText}>I have copied it</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      {/* Toast Alert Banner */}
      {successToast && (
        <View style={[styles.toastBanner, { backgroundColor: c.greenLight, borderColor: c.green }]}>
          <Icon name="check-circle" size={18} color={c.green} />
          <Text style={[styles.toastText, { color: c.green }]}>{successToast}</Text>
        </View>
      )}

      {/* Header & Title */}
      <View style={[styles.headerCard, { backgroundColor: c.cardBg, borderColor: c.border }, isCompact && styles.headerCardCompact]}>
        <View style={[styles.headerLeft, isCompact && { width: '100%' }]}>
          <View style={[styles.iconBadge, { backgroundColor: c.crimsonLight }]}>
            <Icon name="shield" size={24} color={c.crimson} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.pageTitle, { color: c.text }]}>Hitasoft Super Admin Roles & RBAC</Text>
            <Text style={[styles.pageSubtitle, { color: c.subText }]}>
              Privileged access delegation, role assignment, and granular permission enforcement across Hisaab.
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.primaryButton, { backgroundColor: c.crimson }, isCompact && { alignSelf: 'flex-start' }]}
          onPress={() => {
            resetAddForm();
            setIsAddModalOpen(true);
          }}
        >
          <Icon name="plus" size={16} color="#FFFFFF" />
          <Text style={styles.primaryButtonText}>Add Administrator</Text>
        </TouchableOpacity>
      </View>

      {/* KPI Overview Grid */}
      <View style={styles.kpiGrid}>
        <View style={[styles.kpiCard, { backgroundColor: c.cardBg, borderColor: c.border }, isCompact && { minWidth: '100%' }]}>
          <Text style={[styles.kpiLabel, { color: c.subText }]}>Total Administrators</Text>
          <Text style={[styles.kpiValue, { color: c.text }]}>{rbacOverview?.totalAdmins ?? '—'}</Text>
          <Text style={[styles.kpiSub, { color: c.green }]}>
            {rbacOverview?.activeAdminsCount ?? 0} Active Staff
          </Text>
        </View>

        <View style={[styles.kpiCard, { backgroundColor: c.cardBg, borderColor: c.border }, isCompact && { minWidth: '100%' }]}>
          <View style={styles.kpiHeaderRow}>
            <Text style={[styles.kpiLabel, { color: c.subText }]}>Super Admins</Text>
            <View style={[styles.smallBadge, { backgroundColor: c.crimsonLight }]}>
              <Text style={[styles.smallBadgeText, { color: c.crimson }]}>MASTER</Text>
            </View>
          </View>
          <Text style={[styles.kpiValue, { color: c.crimson }]}>
            {rbacOverview?.superAdminsCount ?? '—'}
          </Text>
          <Text style={[styles.kpiSub, { color: c.subText }]}>Full Platform Authority</Text>
        </View>

        <View style={[styles.kpiCard, { backgroundColor: c.cardBg, borderColor: c.border }, isCompact && { minWidth: '100%' }]}>
          <View style={styles.kpiHeaderRow}>
            <Text style={[styles.kpiLabel, { color: c.subText }]}>Operations Admins</Text>
            <View style={[styles.smallBadge, { backgroundColor: c.blueLight }]}>
              <Text style={[styles.smallBadgeText, { color: c.blue }]}>OPS</Text>
            </View>
          </View>
          <Text style={[styles.kpiValue, { color: c.blue }]}>
            {rbacOverview?.adminsCount ?? '—'}
          </Text>
          <Text style={[styles.kpiSub, { color: c.subText }]}>Users, Stores, Corrections</Text>
        </View>

        <View style={[styles.kpiCard, { backgroundColor: c.cardBg, borderColor: c.border }, isCompact && { minWidth: '100%' }]}>
          <View style={styles.kpiHeaderRow}>
            <Text style={[styles.kpiLabel, { color: c.subText }]}>Support & Audit</Text>
            <View style={[styles.smallBadge, { backgroundColor: c.yellowLight }]}>
              <Text style={[styles.smallBadgeText, { color: c.yellow }]}>RESTRICTED</Text>
            </View>
          </View>
          <Text style={[styles.kpiValue, { color: c.yellow }]}>
            {(rbacOverview?.supportAgentsCount ?? 0) + (rbacOverview?.auditorsCount ?? 0)}
          </Text>
          <Text style={[styles.kpiSub, { color: c.subText }]}>
            {rbacOverview?.supportAgentsCount ?? 0} Support • {rbacOverview?.auditorsCount ?? 0} Auditor
          </Text>
        </View>
      </View>

      {/* Tabs Navigation */}
      <View style={[styles.tabsBar, { borderBottomColor: c.border }]}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'DIRECTORY' && [styles.tabButtonActive, { borderBottomColor: c.crimson }]]}
          onPress={() => setActiveTab('DIRECTORY')}
        >
          <Icon name="users" size={16} color={activeTab === 'DIRECTORY' ? c.crimson : c.subText} />
          <Text
            style={[
              styles.tabText,
              { color: activeTab === 'DIRECTORY' ? c.crimson : c.subText },
              activeTab === 'DIRECTORY' && styles.tabTextActive,
            ]}
          >
            Administrators Directory ({adminUsers?.length ?? 0})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'MATRIX' && [styles.tabButtonActive, { borderBottomColor: c.crimson }]]}
          onPress={() => setActiveTab('MATRIX')}
        >
          <Icon name="menu" size={16} color={activeTab === 'MATRIX' ? c.crimson : c.subText} />
          <Text
            style={[
              styles.tabText,
              { color: activeTab === 'MATRIX' ? c.crimson : c.subText },
              activeTab === 'MATRIX' && styles.tabTextActive,
            ]}
          >
            Roles & Permissions Matrix
          </Text>
        </TouchableOpacity>
      </View>

      {/* TAB 1: ADMINISTRATORS DIRECTORY */}
      {activeTab === 'DIRECTORY' && (
        <View style={styles.directoryContainer}>
          {/* Filters Bar */}
          <View style={[styles.filtersCard, { backgroundColor: c.cardBg, borderColor: c.border }]}>
            <View style={[styles.searchInputWrapper, { backgroundColor: c.inputBg, borderColor: c.border }]}>
              <Icon name="search" size={16} color={c.subText} />
              <TextInput
                style={[styles.searchInput, { color: c.inputText }]}
                placeholder="Search administrators by name, mobile, department, or title..."
                placeholderTextColor={c.subText}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Icon name="close" size={16} color={c.subText} />
                </TouchableOpacity>
              )}
            </View>

            {/* Role filter pills */}
            <View style={styles.pillsRow}>
              <Text style={[styles.filterLabel, { color: c.subText }]}>Role:</Text>
              {(['ALL', 'SUPER_ADMIN', 'ADMIN', 'SUPPORT_AGENT', 'AUDITOR'] as const).map((r) => (
                <TouchableOpacity
                  key={r}
                  style={[
                    styles.filterPill,
                    { borderColor: c.border },
                    roleFilter === r && [styles.filterPillActive, { backgroundColor: c.crimson, borderColor: c.crimson }],
                  ]}
                  onPress={() => setRoleFilter(r)}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      { color: c.subText },
                      roleFilter === r && [styles.filterPillTextActive, { color: '#FFFFFF' }],
                    ]}
                  >
                    {r === 'ALL' ? 'All Roles' : ADMIN_ROLE_METADATA[r].name}
                  </Text>
                </TouchableOpacity>
              ))}

              <View style={[styles.verticalDivider, { backgroundColor: c.border }]} />

              <Text style={[styles.filterLabel, { color: c.subText }]}>Status:</Text>
              {(['ALL', 'ACTIVE', 'SUSPENDED'] as const).map((s) => (
                <TouchableOpacity
                  key={s}
                  style={[
                    styles.filterPill,
                    { borderColor: c.border },
                    statusFilter === s && [styles.filterPillActive, { backgroundColor: c.blue, borderColor: c.blue }],
                  ]}
                  onPress={() => setStatusFilter(s)}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      { color: c.subText },
                      statusFilter === s && [styles.filterPillTextActive, { color: '#FFFFFF' }],
                    ]}
                  >
                    {s}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Directory Data Table */}
          {isUsersLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={c.crimson} />
              <Text style={[styles.loadingText, { color: c.subText }]}>Loading administrator roster...</Text>
            </View>
          ) : !adminUsers || adminUsers.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: c.cardBg, borderColor: c.border }]}>
              <Icon name="users" size={40} color={c.subText} />
              <Text style={[styles.emptyTitle, { color: c.text }]}>No Administrators Found</Text>
              <Text style={[styles.emptySub, { color: c.subText }]}>
                No administrative accounts match your search and filter criteria.
              </Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator>
            <View style={[styles.tableCard, { backgroundColor: c.cardBg, borderColor: c.border, minWidth: 720 }]}>
              {/* Table Header */}
              <View style={[styles.tableHeader, { backgroundColor: c.tableHeaderBg, borderBottomColor: c.border }]}>
                <Text style={[styles.th, { flex: 2.2, color: c.subText }]}>Administrator</Text>
                <Text style={[styles.th, { flex: 1.6, color: c.subText }]}>Role & Privileges</Text>
                <Text style={[styles.th, { flex: 1.6, color: c.subText }]}>Department & Title</Text>
                <Text style={[styles.th, { flex: 1.2, color: c.subText }]}>Status</Text>
                <Text style={[styles.th, { flex: 1.4, color: c.subText }]}>Assigned By</Text>
                <Text style={[styles.th, { flex: 1.2, textAlign: 'right', color: c.subText }]}>Actions</Text>
              </View>

              {/* Table Rows */}
              {adminUsers.map((admin) => {
                const roleMeta = ADMIN_ROLE_METADATA[admin.adminRole] || ADMIN_ROLE_METADATA.ADMIN;
                const isSuper = admin.adminRole === 'SUPER_ADMIN';

                return (
                  <View
                    key={admin.id}
                    style={[styles.tableRow, { borderBottomColor: c.border }]}
                  >
                    {/* Administrator Column */}
                    <View style={[styles.td, { flex: 2.2 }]}>
                      <View style={styles.userCell}>
                        <View style={[styles.userAvatar, { backgroundColor: isSuper ? c.crimsonLight : c.blueLight }]}>
                          <Text style={[styles.avatarInitial, { color: isSuper ? c.crimson : c.blue }]}>
                            {(admin.name || admin.mobile || 'A').charAt(0).toUpperCase()}
                          </Text>
                        </View>
                        <View>
                          <Text style={[styles.userName, { color: c.text }]}>{admin.name || 'Unnamed Admin'}</Text>
                          <Text style={[styles.userMobile, { color: c.subText }]}>{admin.mobile}</Text>
                          {admin.email && <Text style={[styles.userEmail, { color: c.subText }]}>{admin.email}</Text>}
                        </View>
                      </View>
                    </View>

                    {/* Role & Privileges Column */}
                    <View style={[styles.td, { flex: 1.6 }]}>
                      <View style={[styles.roleBadge, { backgroundColor: roleMeta.badgeColor + '20', borderColor: roleMeta.badgeColor }]}>
                        <Icon
                          name="shield"
                          size={12}
                          color={roleMeta.badgeColor}
                        />
                        <Text style={[styles.roleBadgeText, { color: roleMeta.badgeColor }]}>{roleMeta.name}</Text>
                      </View>
                      <Text style={[styles.permsCountText, { color: c.subText }]}>
                        {isSuper ? 'Unrestricted (*)' : `${admin.effectivePermissionsCount} Active Permissions`}
                      </Text>
                    </View>

                    {/* Department & Title */}
                    <View style={[styles.td, { flex: 1.6 }]}>
                      <Text style={[styles.deptText, { color: c.text }]}>{admin.department || '—'}</Text>
                      <Text style={[styles.titleText, { color: c.subText }]}>{admin.title || 'Platform Staff'}</Text>
                    </View>

                    {/* Status */}
                    <View style={[styles.td, { flex: 1.2 }]}>
                      <View
                        style={[
                          styles.statusBadge,
                          {
                            backgroundColor: admin.status === 'ACTIVE' ? c.greenLight : c.crimsonLight,
                            borderColor: admin.status === 'ACTIVE' ? c.green : c.crimson,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.statusDot,
                            { backgroundColor: admin.status === 'ACTIVE' ? c.green : c.crimson },
                          ]}
                        />
                        <Text
                          style={[
                            styles.statusBadgeText,
                            { color: admin.status === 'ACTIVE' ? c.green : c.crimson },
                          ]}
                        >
                          {admin.status}
                        </Text>
                      </View>
                      {admin.mfaEnforced && (
                        <View style={styles.mfaIndicatorRow}>
                          <Icon name="shield" size={10} color={c.green} />
                          <Text style={[styles.mfaIndicatorText, { color: c.green }]}>MFA Enforced</Text>
                        </View>
                      )}
                    </View>

                    {/* Assigned By */}
                    <View style={[styles.td, { flex: 1.4 }]}>
                      <Text style={[styles.assignedByText, { color: c.text }]}>
                        {admin.assignedByName || 'System / Direct'}
                      </Text>
                      <Text style={[styles.assignedDateText, { color: c.subText }]}>
                        {admin.assignedAt ? new Date(admin.assignedAt).toLocaleDateString() : 'Initial Setup'}
                      </Text>
                    </View>

                    {/* Actions Column */}
                    <View style={[styles.td, { flex: 1.2, flexDirection: 'row', justifyContent: 'flex-end', gap: 6 }]}>
                      <TouchableOpacity
                        style={[styles.actionIconButton, { backgroundColor: c.inputBg }]}
                        onPress={() => handleOpenEdit(admin)}
                        accessibilityLabel="Edit Privileges"
                      >
                        <Icon name="edit" size={14} color={c.blue} />
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.actionIconButton, { backgroundColor: c.inputBg }]}
                        onPress={() => handleOpenRevoke(admin)}
                        accessibilityLabel="Revoke Administrator"
                      >
                        <Icon name="trash" size={14} color={c.crimson} />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
            </ScrollView>
          )}
        </View>
      )}

      {/* TAB 2: ROLES & PERMISSIONS MATRIX */}
      {activeTab === 'MATRIX' && (
        <View style={styles.matrixContainer}>
          {/* Roles Taxonomy Cards */}
          <View style={styles.rolesCardsGrid}>
            {(['SUPER_ADMIN', 'ADMIN', 'SUPPORT_AGENT', 'AUDITOR'] as const).map((roleKey) => {
              const meta = ADMIN_ROLE_METADATA[roleKey];
              const defaultCount = ROLE_DEFAULT_PERMISSIONS[roleKey].length;

              return (
                <View
                  key={roleKey}
                  style={[
                    styles.roleOverviewCard,
                    { backgroundColor: c.cardBg, borderColor: c.border, borderTopColor: meta.badgeColor },
                  ]}
                >
                  <View style={styles.roleCardTop}>
                    <Text style={[styles.roleCardTitle, { color: c.text }]}>{meta.name}</Text>
                    <View style={[styles.roleCountPill, { backgroundColor: meta.badgeColor + '20' }]}>
                      <Text style={[styles.roleCountText, { color: meta.badgeColor }]}>
                        {defaultCount} Permissions
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.roleCardDesc, { color: c.subText }]}>{meta.description}</Text>
                </View>
              );
            })}
          </View>

          {/* Full Permissions Matrix Table */}
          <View style={[styles.tableCard, { backgroundColor: c.cardBg, borderColor: c.border, marginTop: 16 }]}>
            <View style={[styles.tableHeader, { backgroundColor: c.tableHeaderBg, borderBottomColor: c.border }]}>
              <Text style={[styles.th, { flex: 3.5, color: c.subText }]}>Permission & Operation</Text>
              <Text style={[styles.th, { flex: 1.2, textAlign: 'center', color: c.crimson }]}>Super Admin</Text>
              <Text style={[styles.th, { flex: 1.2, textAlign: 'center', color: c.blue }]}>Admin</Text>
              <Text style={[styles.th, { flex: 1.2, textAlign: 'center', color: c.yellow }]}>Support</Text>
              <Text style={[styles.th, { flex: 1.2, textAlign: 'center', color: c.green }]}>Auditor</Text>
            </View>

            {permissionsByCategory.map(([category, perms]) => (
              <View key={category} style={styles.categorySection}>
                {/* Category Header Row */}
                <View style={[styles.categoryHeaderRow, { backgroundColor: isDark ? '#1F2937' : '#F1F5F9' }]}>
                  <Text style={[styles.categoryHeaderText, { color: c.text }]}>
                    {category.replace('_', ' ')} ({perms.length})
                  </Text>
                </View>

                {perms.map((p) => {
                  const superHas = ROLE_DEFAULT_PERMISSIONS.SUPER_ADMIN.includes(p.key);
                  const adminHas = ROLE_DEFAULT_PERMISSIONS.ADMIN.includes(p.key);
                  const supportHas = ROLE_DEFAULT_PERMISSIONS.SUPPORT_AGENT.includes(p.key);
                  const auditorHas = ROLE_DEFAULT_PERMISSIONS.AUDITOR.includes(p.key);

                  return (
                    <View key={p.key} style={[styles.matrixRow, { borderBottomColor: c.border }]}>
                      <View style={{ flex: 3.5 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={[styles.permKeyText, { color: c.text }]}>{p.key}</Text>
                          {p.isDangerous && (
                            <View style={[styles.dangerBadge, { backgroundColor: c.crimsonLight }]}>
                              <Text style={[styles.dangerBadgeText, { color: c.crimson }]}>PRIVILEGED</Text>
                            </View>
                          )}
                        </View>
                        <Text style={[styles.permDescText, { color: c.subText }]}>{p.description}</Text>
                      </View>

                      {/* Super Admin */}
                      <View style={[styles.matrixCell, { flex: 1.2 }]}>
                        {superHas ? (
                          <Icon name="check-circle" size={18} color={c.green} />
                        ) : (
                          <Text style={{ color: c.subText }}>—</Text>
                        )}
                      </View>

                      {/* Admin */}
                      <View style={[styles.matrixCell, { flex: 1.2 }]}>
                        {adminHas ? (
                          <Icon name="check-circle" size={18} color={c.green} />
                        ) : (
                          <Text style={{ color: c.subText }}>—</Text>
                        )}
                      </View>

                      {/* Support Agent */}
                      <View style={[styles.matrixCell, { flex: 1.2 }]}>
                        {supportHas ? (
                          <Icon name="check-circle" size={18} color={c.green} />
                        ) : (
                          <Text style={{ color: c.subText }}>—</Text>
                        )}
                      </View>

                      {/* Auditor */}
                      <View style={[styles.matrixCell, { flex: 1.2 }]}>
                        {auditorHas ? (
                          <Icon name="check-circle" size={18} color={c.green} />
                        ) : (
                          <Text style={{ color: c.subText }}>—</Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      )}

      {/* MODAL 1: ADD ADMINISTRATOR */}
      <Modal visible={isAddModalOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: c.cardBg, borderColor: c.border }]}>
            <View style={[styles.modalHeader, { borderBottomColor: c.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={[styles.iconBadge, { backgroundColor: c.crimsonLight }]}>
                  <Icon name="plus" size={20} color={c.crimson} />
                </View>
                <View>
                  <Text style={[styles.modalTitle, { color: c.text }]}>Provision New Administrator</Text>
                  <Text style={[styles.modalSub, { color: c.subText }]}>
                    Assign administrative privileges and configure role-based access limits.
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setIsAddModalOpen(false)}>
                <Icon name="close" size={20} color={c.subText} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} contentContainerStyle={{ padding: 20 }}>
              {addError && (
                <View style={[styles.errorBox, { backgroundColor: c.crimsonLight, borderColor: c.crimson }]}>
                  <Icon name="alert" size={16} color={c.crimson} />
                  <Text style={[styles.errorBoxText, { color: c.crimson }]}>{addError}</Text>
                </View>
              )}

              {/* Basic Identity */}
              <View style={styles.formRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLabel, { color: c.text }]}>Full Name *</Text>
                  <TextInput
                    style={[styles.modalInput, { backgroundColor: c.inputBg, color: c.inputText, borderColor: c.border }]}
                    placeholder="e.g. Ramesh Balaji"
                    placeholderTextColor={c.subText}
                    value={addName}
                    onChangeText={setAddName}
                  />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLabel, { color: c.text }]}>Indian Mobile Number *</Text>
                  <TextInput
                    style={[styles.modalInput, { backgroundColor: c.inputBg, color: c.inputText, borderColor: c.border }]}
                    placeholder="e.g. 9876543210"
                    placeholderTextColor={c.subText}
                    keyboardType="phone-pad"
                    value={addMobile}
                    onChangeText={setAddMobile}
                  />
                </View>
              </View>

              <View style={{ marginTop: 14 }}>
                <Text style={[styles.fieldLabel, { color: c.text }]}>Corporate Email Address (Optional)</Text>
                <TextInput
                  style={[styles.modalInput, { backgroundColor: c.inputBg, color: c.inputText, borderColor: c.border }]}
                  placeholder="e.g. admin@hitasoft.com"
                  placeholderTextColor={c.subText}
                  keyboardType="email-address"
                  value={addEmail}
                  onChangeText={setAddEmail}
                />
              </View>

              {/* Role Selector */}
              <View style={{ marginTop: 16 }}>
                <Text style={[styles.fieldLabel, { color: c.text }]}>Administrative Role *</Text>
                <View style={styles.roleSelectorGrid}>
                  {(['SUPER_ADMIN', 'ADMIN', 'SUPPORT_AGENT', 'AUDITOR'] as const).map((r) => {
                    const isSelected = addRole === r;
                    const meta = ADMIN_ROLE_METADATA[r];
                    return (
                      <TouchableOpacity
                        key={r}
                        style={[
                          styles.roleOptionCard,
                          { backgroundColor: c.inputBg, borderColor: isSelected ? meta.badgeColor : c.border },
                          isSelected && { borderWidth: 2 },
                        ]}
                        onPress={() => setAddRole(r)}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <Text style={[styles.roleOptionTitle, { color: isSelected ? meta.badgeColor : c.text }]}>
                            {meta.name}
                          </Text>
                          {isSelected && <Icon name="check-circle" size={16} color={meta.badgeColor} />}
                        </View>
                        <Text style={[styles.roleOptionDesc, { color: c.subText }]}>{meta.description}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Department & Title */}
              <View style={[styles.formRow, { marginTop: 14 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLabel, { color: c.text }]}>Department</Text>
                  <TextInput
                    style={[styles.modalInput, { backgroundColor: c.inputBg, color: c.inputText, borderColor: c.border }]}
                    placeholder="e.g. Platform Operations"
                    placeholderTextColor={c.subText}
                    value={addDepartment}
                    onChangeText={setAddDepartment}
                  />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLabel, { color: c.text }]}>Designation / Title</Text>
                  <TextInput
                    style={[styles.modalInput, { backgroundColor: c.inputBg, color: c.inputText, borderColor: c.border }]}
                    placeholder="e.g. Lead Administrator"
                    placeholderTextColor={c.subText}
                    value={addTitle}
                    onChangeText={setAddTitle}
                  />
                </View>
              </View>

              {/* MFA Toggle */}
              <TouchableOpacity
                style={[styles.checkboxRow, { marginTop: 16 }]}
                onPress={() => setAddMfa(!addMfa)}
              >
                <View
                  style={[
                    styles.checkbox,
                    { borderColor: addMfa ? c.crimson : c.border, backgroundColor: addMfa ? c.crimson : c.inputBg },
                  ]}
                >
                  {addMfa && <Icon name="check" size={14} color="#FFFFFF" />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.checkboxLabel, { color: c.text }]}>Enforce Multi-Factor Authentication (MFA)</Text>
                  <Text style={[styles.checkboxSub, { color: c.subText }]}>
                    Requires secondary OTP confirmation before access to sensitive platform modules.
                  </Text>
                  <Text style={[styles.checkboxSub, { color: c.subText, marginTop: 8 }]}>
                    A random 6-digit login PIN is generated and sent by SMS to the mobile number above. It is not shown here.
                  </Text>
                </View>
              </TouchableOpacity>

              {/* Justification Reason */}
              <View style={{ marginTop: 16 }}>
                <Text style={[styles.fieldLabel, { color: c.text }]}>Documented Justification Reason *</Text>
                <TextInput
                  style={[
                    styles.modalInput,
                    { height: 70, backgroundColor: c.inputBg, color: c.inputText, borderColor: c.border },
                  ]}
                  placeholder="Mandatory justification reason for compliance audit log..."
                  placeholderTextColor={c.subText}
                  multiline
                  value={addReason}
                  onChangeText={setAddReason}
                />
              </View>
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: c.border }]}>
              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: c.border }]}
                onPress={() => setIsAddModalOpen(false)}
              >
                <Text style={[styles.secondaryButtonText, { color: c.text }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryButton, { backgroundColor: c.crimson }]}
                onPress={handleAddSubmit}
                disabled={createMutation.isPending}
              >
                {createMutation.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Icon name="check" size={16} color="#FFFFFF" />
                    <Text style={styles.primaryButtonText}>Provision Administrator</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL 2: EDIT ADMINISTRATOR PRIVILEGES */}
      <Modal visible={isEditModalOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: c.cardBg, borderColor: c.border }]}>
            <View style={[styles.modalHeader, { borderBottomColor: c.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={[styles.iconBadge, { backgroundColor: c.blueLight }]}>
                  <Icon name="edit" size={20} color={c.blue} />
                </View>
                <View>
                  <Text style={[styles.modalTitle, { color: c.text }]}>Edit Privileges & Permissions</Text>
                  <Text style={[styles.modalSub, { color: c.subText }]}>
                    {selectedAdmin?.name || selectedAdmin?.mobile} ({selectedAdmin?.adminRole})
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setIsEditModalOpen(false)}>
                <Icon name="close" size={20} color={c.subText} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} contentContainerStyle={{ padding: 20 }}>
              {editError && (
                <View style={[styles.errorBox, { backgroundColor: c.crimsonLight, borderColor: c.crimson }]}>
                  <Icon name="alert" size={16} color={c.crimson} />
                  <Text style={[styles.errorBoxText, { color: c.crimson }]}>{editError}</Text>
                </View>
              )}

              {/* Role Selection */}
              <View>
                <Text style={[styles.fieldLabel, { color: c.text }]}>Change Administrative Role</Text>
                <View style={styles.roleSelectorGrid}>
                  {(['SUPER_ADMIN', 'ADMIN', 'SUPPORT_AGENT', 'AUDITOR'] as const).map((r) => {
                    const isSelected = editRole === r;
                    const meta = ADMIN_ROLE_METADATA[r];
                    return (
                      <TouchableOpacity
                        key={r}
                        style={[
                          styles.roleOptionCard,
                          { backgroundColor: c.inputBg, borderColor: isSelected ? meta.badgeColor : c.border },
                          isSelected && { borderWidth: 2 },
                        ]}
                        onPress={() => setEditRole(r)}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <Text style={[styles.roleOptionTitle, { color: isSelected ? meta.badgeColor : c.text }]}>
                            {meta.name}
                          </Text>
                          {isSelected && <Icon name="check-circle" size={16} color={meta.badgeColor} />}
                        </View>
                        <Text style={[styles.roleOptionDesc, { color: c.subText }]}>{meta.description}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Department & Title */}
              <View style={[styles.formRow, { marginTop: 14 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLabel, { color: c.text }]}>Department</Text>
                  <TextInput
                    style={[styles.modalInput, { backgroundColor: c.inputBg, color: c.inputText, borderColor: c.border }]}
                    value={editDepartment}
                    onChangeText={setEditDepartment}
                    placeholder="e.g. Operations"
                    placeholderTextColor={c.subText}
                  />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLabel, { color: c.text }]}>Title</Text>
                  <TextInput
                    style={[styles.modalInput, { backgroundColor: c.inputBg, color: c.inputText, borderColor: c.border }]}
                    value={editTitle}
                    onChangeText={setEditTitle}
                    placeholder="e.g. Senior Manager"
                    placeholderTextColor={c.subText}
                  />
                </View>
              </View>

              {/* Status Toggle */}
              <View style={{ marginTop: 14 }}>
                <Text style={[styles.fieldLabel, { color: c.text }]}>Account Status</Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    style={[
                      styles.filterPill,
                      { borderColor: c.border },
                      editStatus === 'ACTIVE' && { backgroundColor: c.green, borderColor: c.green },
                    ]}
                    onPress={() => setEditStatus('ACTIVE')}
                  >
                    <Text style={{ color: editStatus === 'ACTIVE' ? '#FFFFFF' : c.subText, fontWeight: '600' }}>
                      ACTIVE
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.filterPill,
                      { borderColor: c.border },
                      editStatus === 'SUSPENDED' && { backgroundColor: c.crimson, borderColor: c.crimson },
                    ]}
                    onPress={() => setEditStatus('SUSPENDED')}
                  >
                    <Text style={{ color: editStatus === 'SUSPENDED' ? '#FFFFFF' : c.subText, fontWeight: '600' }}>
                      SUSPENDED
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Justification Reason */}
              <View style={{ marginTop: 16 }}>
                <Text style={[styles.fieldLabel, { color: c.text }]}>Documented Justification Reason *</Text>
                <TextInput
                  style={[
                    styles.modalInput,
                    { height: 70, backgroundColor: c.inputBg, color: c.inputText, borderColor: c.border },
                  ]}
                  placeholder="Mandatory reason for updating privileges in compliance audit..."
                  placeholderTextColor={c.subText}
                  multiline
                  value={editReason}
                  onChangeText={setEditReason}
                />
              </View>
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: c.border }]}>
              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: c.border }]}
                onPress={() => setIsEditModalOpen(false)}
              >
                <Text style={[styles.secondaryButtonText, { color: c.text }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: c.border }]}
                onPress={() => issuePinMutation.mutate()}
                disabled={issuePinMutation.isPending}
              >
                <Text style={[styles.secondaryButtonText, { color: c.text }]}>
                  {issuePinMutation.isPending ? 'Issuing…' : 'Issue new PIN'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryButton, { backgroundColor: c.blue }]}
                onPress={handleEditSubmit}
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Icon name="check" size={16} color="#FFFFFF" />
                    <Text style={styles.primaryButtonText}>Save Privileges</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL 3: REVOKE ADMINISTRATOR ACCESS */}
      <Modal visible={isRevokeModalOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 520, backgroundColor: c.cardBg, borderColor: c.border }]}>
            <View style={[styles.modalHeader, { borderBottomColor: c.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={[styles.iconBadge, { backgroundColor: c.crimsonLight }]}>
                  <Icon name="alert" size={20} color={c.crimson} />
                </View>
                <View>
                  <Text style={[styles.modalTitle, { color: c.text }]}>Revoke Administrator Privileges</Text>
                  <Text style={[styles.modalSub, { color: c.subText }]}>
                    {selectedAdmin?.name || selectedAdmin?.mobile}
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setIsRevokeModalOpen(false)}>
                <Icon name="close" size={20} color={c.subText} />
              </TouchableOpacity>
            </View>

            <View style={{ padding: 20 }}>
              <View style={[styles.warningBanner, { backgroundColor: c.crimsonLight, borderColor: c.crimson }]}>
                <Text style={[styles.warningBannerText, { color: c.crimson }]}>
                  ⚠️ CAUTION: Revoking administrative authority will immediately terminate all active administrative
                  sessions, invalidate refresh tokens, and remove all privileged access for this account.
                </Text>
              </View>

              {revokeError && (
                <View style={[styles.errorBox, { backgroundColor: c.crimsonLight, borderColor: c.crimson, marginTop: 12 }]}>
                  <Text style={[styles.errorBoxText, { color: c.crimson }]}>{revokeError}</Text>
                </View>
              )}

              <View style={{ marginTop: 14 }}>
                <Text style={[styles.fieldLabel, { color: c.text }]}>Mandatory Revocation Reason *</Text>
                <TextInput
                  style={[
                    styles.modalInput,
                    { height: 80, backgroundColor: c.inputBg, color: c.inputText, borderColor: c.border },
                  ]}
                  placeholder="Document reason for revoking administrative access (e.g. employee departure)..."
                  placeholderTextColor={c.subText}
                  multiline
                  value={revokeReason}
                  onChangeText={setRevokeReason}
                />
              </View>
            </View>

            <View style={[styles.modalFooter, { borderTopColor: c.border }]}>
              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: c.border }]}
                onPress={() => setIsRevokeModalOpen(false)}
              >
                <Text style={[styles.secondaryButtonText, { color: c.text }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryButton, { backgroundColor: c.crimson }]}
                onPress={handleRevokeSubmit}
                disabled={revokeMutation.isPending}
              >
                {revokeMutation.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Icon name="trash" size={16} color="#FFFFFF" />
                    <Text style={styles.primaryButtonText}>Confirm Revocation</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentPadding: {
    padding: 20,
    gap: 16,
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    gap: 8,
  },
  toastText: {
    fontSize: 14,
    fontWeight: '600',
  },
  headerCard: {
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 16,
    width: '100%',
  },
  headerCardCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  pageSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    gap: 8,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  kpiGrid: {
    flexDirection: 'row',
    gap: 12,
    flexWrap: 'wrap',
  },
  kpiCard: {
    flex: 1,
    minWidth: 200,
    padding: 16,
    borderRadius: 10,
    borderWidth: 1,
  },
  kpiHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: '800',
    marginVertical: 4,
  },
  kpiSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  smallBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  smallBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  tabsBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    gap: 20,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 8,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabButtonActive: {
    borderBottomWidth: 2,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
  },
  tabTextActive: {
    fontWeight: '700',
  },
  directoryContainer: {
    gap: 16,
  },
  filtersCard: {
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    gap: 12,
  },
  searchInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    padding: 0,
  },
  pillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
  },
  filterPillActive: {},
  filterPillText: {
    fontSize: 12,
    fontWeight: '500',
  },
  filterPillTextActive: {
    fontWeight: '700',
  },
  verticalDivider: {
    width: 1,
    height: 18,
    marginHorizontal: 4,
  },
  loadingContainer: {
    padding: 40,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
  },
  emptyCard: {
    padding: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 13,
  },
  tableCard: {
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tableHeader: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  th: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  td: {
    justifyContent: 'center',
  },
  userCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  userAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 16,
    fontWeight: '700',
  },
  userName: {
    fontSize: 14,
    fontWeight: '600',
  },
  userMobile: {
    fontSize: 12,
  },
  userEmail: {
    fontSize: 11,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    gap: 4,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  permsCountText: {
    fontSize: 11,
    marginTop: 3,
  },
  deptText: {
    fontSize: 13,
    fontWeight: '600',
  },
  titleText: {
    fontSize: 12,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  mfaIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  mfaIndicatorText: {
    fontSize: 10,
    fontWeight: '600',
  },
  assignedByText: {
    fontSize: 12,
    fontWeight: '500',
  },
  assignedDateText: {
    fontSize: 11,
  },
  actionIconButton: {
    width: 32,
    height: 32,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matrixContainer: {
    gap: 16,
  },
  rolesCardsGrid: {
    flexDirection: 'row',
    gap: 12,
    flexWrap: 'wrap',
  },
  roleOverviewCard: {
    flex: 1,
    minWidth: 220,
    padding: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderTopWidth: 4,
  },
  roleCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  roleCardTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  roleCountPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  roleCountText: {
    fontSize: 10,
    fontWeight: '700',
  },
  roleCardDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  categorySection: {
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  categoryHeaderRow: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  categoryHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  matrixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  matrixCell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  permKeyText: {
    fontSize: 13,
    fontWeight: '600',
  },
  permDescText: {
    fontSize: 11,
    marginTop: 1,
  },
  dangerBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  dangerBadgeText: {
    fontSize: 9,
    fontWeight: '700',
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
    maxWidth: 680,
    maxHeight: '90%',
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  modalSub: {
    fontSize: 12,
    marginTop: 1,
  },
  modalBody: {
    flexShrink: 1,
  },
  modalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    gap: 12,
  },
  formRow: {
    flexDirection: 'row',
    gap: 14,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  modalInput: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  roleSelectorGrid: {
    gap: 8,
  },
  roleOptionCard: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
  },
  roleOptionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  roleOptionDesc: {
    fontSize: 11,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  checkboxSub: {
    fontSize: 11,
    marginTop: 1,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
    gap: 8,
    marginBottom: 14,
  },
  errorBoxText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  warningBanner: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  warningBannerText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
});
