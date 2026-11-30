import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  ScrollView,
  Modal,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useKeyboard } from '../hooks/useKeyboard';
import { useShop } from '../context/ShopContext';
import { useLanguage } from '../context/LanguageContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../query/queryKeys';
import { fetchShopCustomers, addShopCustomer } from '../api/client';
import { ShopCustomerDTO } from '@hisaab/contracts';
import { Icon } from './primitives/Icon';
import { Badge } from './primitives/Badge';
import { Button } from './primitives/Button';
import { LoadingIndicator } from './primitives/LoadingIndicator';
import { AlertBanner } from './primitives/AlertBanner';
import { EmptyState } from './primitives/EmptyState';
import { HisaabSearchField } from './design-system/HisaabSearchField';
import { HisaabStatusBadge } from './design-system/HisaabStatusBadge';
import { HisaabEmptyState } from './design-system/HisaabEmptyState';

interface CustomerListViewProps {
  onSelectCustomer: (customer: ShopCustomerDTO) => void;
}

type CustomerFilter = 'ALL' | 'DUE' | 'SETTLED';

function getInitials(name: string): string {
  if (!name || !name.trim()) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function CustomerListView({ onSelectCustomer }: CustomerListViewProps) {
  const queryClient = useQueryClient();
  const { colors, typography, radius, spacing, shadows, isDark } = useTheme();
  const { isNarrowScreen, isSmallMobile, insets, isCompact, isMedium, isExpanded, isMobile, height } = useResponsive();
  const { isKeyboardVisible, keyboardHeight } = useKeyboard();
  const { t } = useLanguage();
  const isCompactScreen = isNarrowScreen;

  const { selectedShopId } = useShop();

  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<CustomerFilter>('ALL');
  const [isAddingCustomer, setIsAddingCustomer] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  // Fetch Customers with live server balances
  const {
    data: customerData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: queryKeys.shopCustomers(selectedShopId || '', { search }),
    queryFn: async () => {
      if (!selectedShopId) {
        return {
          items: [],
          pagination: { total: 0, page: 1, limit: 50, totalPages: 1, hasMore: false },
        };
      }
      const res = await fetchShopCustomers(selectedShopId, { search, limit: 50 });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: !!selectedShopId,
  });

  // Add Customer Mutation
  const addMutation = useMutation({
    mutationFn: async () => {
      if (!selectedShopId) throw new Error('No shop selected');
      const res = await addShopCustomer(selectedShopId, { phone: newPhone, name: newName });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (newCust) => {
      setIsAddingCustomer(false);
      setNewPhone('');
      setNewName('');
      setAddError(null);
      queryClient.invalidateQueries({ queryKey: queryKeys.shopCustomers(selectedShopId || '') });
      queryClient.invalidateQueries({ queryKey: queryKeys.shopDashboard(selectedShopId || '') });
      if (newCust) {
        onSelectCustomer(newCust);
      }
    },
    onError: (err: any) => {
      setAddError(err.message || 'Failed to add customer');
    },
  });

  const handleAddCustomer = () => {
    const cleanPhone = newPhone.trim();
    const cleanName = newName.trim();
    if (!cleanPhone || cleanPhone.length < 10) {
      setAddError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!cleanName || cleanName.length < 2) {
      setAddError('Please enter a customer name (at least 2 characters).');
      return;
    }
    addMutation.mutate();
  };

  const rawCustomers = customerData?.items || [];
  const totalCount = customerData?.pagination.total ?? rawCustomers.length;

  // Filter calculations
  const dueCount = useMemo(
    () => rawCustomers.filter((c) => (c.outstandingBalanceRupees || 0) > 0).length,
    [rawCustomers]
  );
  const settledCount = useMemo(
    () => rawCustomers.filter((c) => (c.outstandingBalanceRupees || 0) <= 0).length,
    [rawCustomers]
  );

  // Filtered customer list
  const filteredCustomers = useMemo(() => {
    if (activeFilter === 'DUE') {
      return rawCustomers.filter((c) => (c.outstandingBalanceRupees || 0) > 0);
    }
    if (activeFilter === 'SETTLED') {
      return rawCustomers.filter((c) => (c.outstandingBalanceRupees || 0) <= 0);
    }
    return rawCustomers;
  }, [rawCustomers, activeFilter]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: Math.max(insets.bottom, 12) + (isCompact ? 90 : 24) },
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* STEP 1: PAGE HEADER */}
      <View style={styles.headerContainer}>
        <View style={styles.headerTitleRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[8] }}>
            <Text
              style={[
                styles.pageTitle,
                { color: colors.text, fontSize: typography.pageTitle.fontSize },
              ]}
            >
              Customers
            </Text>
            <View
              style={[
                styles.countBadge,
                { backgroundColor: colors.surfaceHighlight, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.countBadgeText, { color: colors.textSecondary }]}>
                {totalCount}
              </Text>
            </View>
          </View>

          <Button
            title="Add Customer"
            leftIcon="plus"
            size="sm"
            onPress={() => {
              setAddError(null);
              setIsAddingCustomer(true);
            }}
          />
        </View>
      </View>

      {/* STEP 2: SEARCH BAR - Standardized HisaabSearchField */}
      <HisaabSearchField
        value={search}
        onChangeText={setSearch}
        placeholder={t('customers.search_placeholder')}
        style={{ marginBottom: 12 }}
      />

      {/* STEP 5: CUSTOMER FILTERS */}
      <View style={styles.filtersRow}>
        <TouchableOpacity
          style={[
            styles.filterChip,
            {
              backgroundColor: activeFilter === 'ALL' ? colors.primary : colors.surfaceHighlight,
              borderColor: activeFilter === 'ALL' ? colors.primary : colors.border,
              borderRadius: radius.full,
            },
          ]}
          onPress={() => setActiveFilter('ALL')}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.filterChipText,
              {
                color: activeFilter === 'ALL' ? '#FFFFFF' : colors.text,
                fontWeight: activeFilter === 'ALL' ? '700' : '500',
              },
            ]}
          >
            All ({totalCount})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.filterChip,
            {
              backgroundColor: activeFilter === 'DUE' ? colors.primary : colors.surfaceHighlight,
              borderColor: activeFilter === 'DUE' ? colors.primary : colors.border,
              borderRadius: radius.full,
            },
          ]}
          onPress={() => setActiveFilter('DUE')}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.filterChipText,
              {
                color: activeFilter === 'DUE' ? '#FFFFFF' : colors.text,
                fontWeight: activeFilter === 'DUE' ? '700' : '500',
              },
            ]}
          >
            Outstanding ({dueCount})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.filterChip,
            {
              backgroundColor: activeFilter === 'SETTLED' ? colors.primary : colors.surfaceHighlight,
              borderColor: activeFilter === 'SETTLED' ? colors.primary : colors.border,
              borderRadius: radius.full,
            },
          ]}
          onPress={() => setActiveFilter('SETTLED')}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.filterChipText,
              {
                color: activeFilter === 'SETTLED' ? '#FFFFFF' : colors.text,
                fontWeight: activeFilter === 'SETTLED' ? '700' : '500',
              },
            ]}
          >
            Settled ({settledCount})
          </Text>
        </TouchableOpacity>
      </View>

      {/* STEP 6: ADD CUSTOMER MODAL */}
      <Modal visible={isAddingCustomer} transparent animationType="fade">
        <View
          style={[
            styles.modalOverlay,
            {
              backgroundColor: colors.backdrop,
              justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center',
              paddingTop: isKeyboardVisible && isMobile ? Math.max(insets.top, 16) : 0,
            },
          ]}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ width: '100%', alignItems: 'center' }}
          >
            <View
              style={[
                styles.modalContent,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                  ...shadows.lg,
                  maxHeight: isKeyboardVisible && isMobile
                    ? Math.max(height - keyboardHeight - insets.top - 32, 280)
                    : undefined,
                },
              ]}
            >
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[8] }}>
                <Icon name="users" size={20} color={colors.primary} />
                <Text
                  style={[
                    styles.modalTitle,
                    { color: colors.text, fontSize: typography.sectionTitle.fontSize },
                  ]}
                >
                  {t('customers.add_customer')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsAddingCustomer(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Icon name="close" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text
              style={[
                styles.inputLabel,
                { color: colors.text, fontSize: typography.supporting.fontSize },
              ]}
            >
              {t('customers.mobile_number')} *
            </Text>
            <TextInput
              style={[
                styles.modalTextInput,
                {
                  backgroundColor: colors.surfaceHighlight,
                  borderColor: colors.border,
                  color: colors.text,
                  borderRadius: radius.md,
                },
              ]}
              placeholder="98765 43210"
              placeholderTextColor={colors.placeholder}
              keyboardType="phone-pad"
              maxLength={10}
              value={newPhone}
              onChangeText={setNewPhone}
            />

            <Text
              style={[
                styles.inputLabel,
                { color: colors.text, fontSize: typography.supporting.fontSize },
              ]}
            >
              {t('customers.customer_name')} *
            </Text>
            <TextInput
              style={[
                styles.modalTextInput,
                {
                  backgroundColor: colors.surfaceHighlight,
                  borderColor: colors.border,
                  color: colors.text,
                  borderRadius: radius.md,
                },
              ]}
              placeholder="e.g. Kumar S."
              placeholderTextColor={colors.placeholder}
              value={newName}
              onChangeText={setNewName}
              maxLength={100}
            />

            {addError && (
              <Text style={[styles.modalErrorText, { color: colors.danger }]}>{addError}</Text>
            )}

            <View style={styles.modalActions}>
              <Button
                title={t('common.cancel')}
                variant="outline"
                onPress={() => {
                  setIsAddingCustomer(false);
                  setAddError(null);
                }}
                disabled={addMutation.isPending}
              />
              <Button
                title={t('common.save')}
                variant="primary"
                leftIcon="check"
                onPress={handleAddCustomer}
                loading={addMutation.isPending}
                disabled={!newPhone.trim() || !newName.trim()}
              />
            </View>
          </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* STEP 7: LIST STATES & STEP 3: CUSTOMER LIST */}
      {isLoading ? (
        <View
          style={[
            styles.stateBox,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg },
          ]}
        >
          <LoadingIndicator message={t('common.loading')} />
        </View>
      ) : isError ? (
        <AlertBanner
          variant="error"
          title={t('common.error')}
          message={error?.message || 'Error communicating with server.'}
          action={{
            label: t('common.retry'),
            onPress: () => refetch(),
          }}
          style={{ marginVertical: spacing[16] }}
        />
      ) : filteredCustomers.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.xl,
              ...shadows.sm,
            },
          ]}
        >
          <EmptyState
            icon={search ? 'search' : 'users'}
            title={search ? t('customers.no_customers_found') : t('customers.no_customers_yet')}
            description={
              search
                ? `No customer matching "${search}" was found.`
                : 'Add your first customer to start tracking credit and debit records.'
            }
            action={
              search
                ? {
                    label: t('customers.clear_search'),
                    variant: 'outline',
                    onPress: () => setSearch(''),
                  }
                : {
                    label: t('customers.add_first_customer'),
                    icon: 'plus',
                    onPress: () => setIsAddingCustomer(true),
                  }
            }
          />
        </View>
      ) : (
        <View
          style={[
            isMedium || isExpanded
              ? styles.customerGridContainer
              : [
                  styles.customerListCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radius.xl,
                    ...shadows.sm,
                  },
                ],
          ]}
        >
          {filteredCustomers.map((c, idx) => {
            const hasDue = (c.outstandingBalanceRupees || 0) > 0;
            const isSettled = (c.outstandingBalanceRupees || 0) === 0;
            const isAdvance = (c.outstandingBalanceRupees || 0) < 0;
            const isLast = idx === filteredCustomers.length - 1;
            const initials = getInitials(c.customerName);

            if (isMedium || isExpanded) {
              return (
                <TouchableOpacity
                  key={c.id}
                  style={[
                    styles.customerGridCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderRadius: radius.lg,
                      ...shadows.sm,
                    },
                  ]}
                  onPress={() => onSelectCustomer(c)}
                  activeOpacity={0.7}
                >
                  <View style={styles.gridCardTop}>
                    <View
                      style={[
                        styles.avatarCircle,
                        {
                          backgroundColor: hasDue
                            ? colors.dangerLight
                            : colors.successLight,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.avatarText,
                          { color: hasDue ? colors.danger : colors.success },
                        ]}
                      >
                        {initials}
                      </Text>
                    </View>

                    <View style={styles.customerMeta}>
                      <Text
                        style={[
                          styles.customerName,
                          { color: colors.text, fontSize: typography.cardTitle.fontSize },
                        ]}
                        numberOfLines={1}
                      >
                        {c.customerName}
                      </Text>

                      <View style={styles.phoneRow}>
                        <Icon name="phone" size={11} color={colors.textSecondary} style={{ marginRight: 4 }} />
                        <Text style={[styles.customerPhone, { color: colors.textSecondary }]}>
                          {c.displayPhone || c.customerPhone}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={[styles.gridCardBottom, { borderTopColor: colors.divider }]}>
                    <HisaabStatusBadge
                      label={hasDue ? "You'll Get" : isAdvance ? 'Advance' : 'Settled'}
                      variant={hasDue ? 'danger' : isAdvance ? 'warning' : 'success'}
                      size="sm"
                    />

                    <Text
                      style={[
                        styles.balanceAmount,
                        {
                          color: hasDue ? colors.danger : colors.success,
                          fontSize: 16,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      ₹{(Math.abs(c.outstandingBalanceRupees || 0)).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            }

            return (
              <TouchableOpacity
                key={c.id}
                style={[
                  styles.customerRow,
                  {
                    borderBottomColor: colors.divider,
                    borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
                  },
                ]}
                onPress={() => onSelectCustomer(c)}
                activeOpacity={0.7}
              >
                {/* Avatar / Initials Circle */}
                <View
                  style={[
                    styles.avatarCircle,
                    {
                      backgroundColor: hasDue
                        ? colors.dangerLight
                        : colors.successLight,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.avatarText,
                      { color: hasDue ? colors.danger : colors.success },
                    ]}
                  >
                    {initials}
                  </Text>
                </View>

                {/* Customer Details */}
                <View style={styles.customerMeta}>
                  <Text
                    style={[
                      styles.customerName,
                      { color: colors.text, fontSize: typography.cardTitle.fontSize },
                    ]}
                    numberOfLines={1}
                  >
                    {c.customerName}
                  </Text>

                  <View style={styles.phoneRow}>
                    <Icon name="phone" size={11} color={colors.textSecondary} style={{ marginRight: 4 }} />
                    <Text style={[styles.customerPhone, { color: colors.textSecondary }]}>
                      {c.displayPhone || c.customerPhone}
                    </Text>
                  </View>
                </View>

                {/* STEP 4: OUTSTANDING BALANCE */}
                <View style={styles.balanceContainer}>
                  <Text
                    style={[
                      styles.balanceAmount,
                      {
                        color: hasDue ? colors.danger : colors.success,
                        fontSize: isCompactScreen ? 14 : 16,
                      },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    ₹{(Math.abs(c.outstandingBalanceRupees || 0)).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </Text>

                  <HisaabStatusBadge
                    label={hasDue ? "You'll Get" : isAdvance ? 'Advance' : 'Settled'}
                    variant={hasDue ? 'danger' : isAdvance ? 'warning' : 'success'}
                    size="sm"
                  />
                </View>

                <Icon
                  name="chevron-right"
                  size={16}
                  color={colors.textSecondary}
                  style={{ marginLeft: spacing[8] }}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    paddingBottom: 80,
  },
  headerContainer: {
    marginBottom: 12,
  },
  headerTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  pageTitle: {
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
    borderWidth: 1,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  // Search Bar
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    padding: 0,
  },
  // Filters
  filtersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
  },
  // Customer List Card
  customerListCard: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  customerGridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  customerGridCard: {
    width: '48.5%',
    minWidth: 260,
    flexGrow: 1,
    padding: 14,
    borderWidth: 1,
  },
  gridCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  gridCardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
  },
  customerMeta: {
    flex: 1,
    minWidth: 0,
  },
  customerName: {
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  customerPhone: {
    fontSize: 12,
  },
  balanceContainer: {
    alignItems: 'flex-end',
    flexShrink: 0,
    gap: 3,
  },
  balanceAmount: {
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  // State Containers
  stateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    borderWidth: 1,
    gap: 8,
    marginTop: 10,
  },
  stateText: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 8,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  stateSub: {
    fontSize: 13,
    textAlign: 'center',
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    borderWidth: 1,
    marginTop: 10,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
  // Modal
  modalOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    maxWidth: 480,
    padding: 20,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitle: {
    fontWeight: '700',
  },
  inputLabel: {
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 10,
  },
  modalTextInput: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
  },
  modalErrorText: {
    fontSize: 12,
    marginTop: 8,
    fontWeight: '500',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 20,
  },
});
