import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Modal,
  TextInput,
  useWindowDimensions,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
} from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useShop } from '../contexts/ShopContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../query/queryKeys';
import { fetchShopDashboard, createShop } from '../api/client';
import { Icon } from './primitives/Icon';
import { Card } from './primitives/Card';
import { Badge } from './primitives/Badge';
import { Button } from './primitives/Button';
import { HisaabAmountCard } from './design-system/HisaabAmountCard';
import { HisaabStatusBadge } from './design-system/HisaabStatusBadge';
import { HisaabEmptyState } from './design-system/HisaabEmptyState';

export interface ShopDashboardViewProps {
  onNavigateToTransactions?: () => void;
}

export function ShopDashboardView({ onNavigateToTransactions }: ShopDashboardViewProps = {}) {
  const queryClient = useQueryClient();
  const { colors, typography, radius, spacing, shadows, isDark } = useTheme();
  const { isNarrowScreen, isSmallMobile, insets, isCompact, isMedium, isExpanded } = useResponsive();
  const { t } = useLanguage();
  const isCompactScreen = isNarrowScreen;

  const {
    shops,
    selectedShop,
    selectedShopId,
    setSelectedShopId,
    refetchShops,
    updateShop,
  } = useShop();

  const [isCreatingShop, setIsCreatingShop] = useState(false);
  const [newShopName, setNewShopName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const [isEditingShop, setIsEditingShop] = useState(false);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Fetch Dashboard data for selected shop
  const {
    data: dashboardData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: queryKeys.shopDashboard(selectedShopId || ''),
    queryFn: async () => {
      if (!selectedShopId) return null;
      const res = await fetchShopDashboard(selectedShopId);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: !!selectedShopId,
  });

  // Create Shop Mutation
  const createMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await createShop({ name });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      setIsCreatingShop(false);
      setNewShopName('');
      setCreateError(null);
      refetchShops();
      setSelectedShopId(data.id);
      queryClient.invalidateQueries({ queryKey: queryKeys.myShops });
    },
    onError: (err: any) => {
      setCreateError(err.message || 'Failed to create store');
    },
  });

  const handleCreateShop = () => {
    if (!newShopName.trim()) return;
    createMutation.mutate(newShopName.trim());
  };

  const handleSaveEdit = async () => {
    if (!selectedShop) return;
    const trimmed = editName.trim();
    if (!trimmed || trimmed.length < 2 || trimmed.length > 100) {
      setEditError('Store name must be between 2 and 100 characters long.');
      return;
    }
    setEditLoading(true);
    setEditError(null);
    try {
      await updateShop(selectedShop.id, {
        name: trimmed,
        category: editCategory.trim() || undefined,
        phone: editPhone.trim() || undefined,
      });
      setIsEditingShop(false);
    } catch (err: any) {
      setEditError(err.message || 'Failed to update store');
    } finally {
      setEditLoading(false);
    }
  };

  // Empty state: No shops exist for user
  if (shops.length === 0 && !isCreatingShop) {
    return (
      <View style={[styles.emptyContainer, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.xl }]}>
        <View style={[styles.emptyIconCircle, { backgroundColor: colors.primaryLight }]}>
          <Icon name="store" size={32} color={colors.primary} />
        </View>
        <Text style={[styles.emptyTitle, { color: colors.text, fontSize: typography.sectionTitle.fontSize }]}>
          No Store Found
        </Text>
        <Text style={[styles.emptyHelper, { color: colors.textSecondary, fontSize: typography.body.fontSize }]}>
          You do not have any registered stores yet. Create your store ledger to start tracking customer accounts.
        </Text>
        <Button
          title="Create Your First Store"
          leftIcon="plus"
          onPress={() => setIsCreatingShop(true)}
          style={{ marginTop: spacing[16] }}
        />
      </View>
    );
  }

  // Create Shop Form
  if (isCreatingShop) {
    return (
      <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.xl }]}>
        <View style={styles.formHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[8] }}>
            <Icon name="store" size={20} color={colors.primary} />
            <Text style={[styles.formTitle, { color: colors.text, fontSize: typography.sectionTitle.fontSize }]}>
              Create New Store
            </Text>
          </View>
        </View>

        <Text style={[styles.inputLabel, { color: colors.text, fontSize: typography.supporting.fontSize }]}>
          Store Name *
        </Text>
        <TextInput
          style={[styles.textInput, { backgroundColor: colors.surfaceHighlight, borderColor: colors.border, color: colors.text, borderRadius: radius.md }]}
          placeholder="e.g. Ramesh SuperStore"
          placeholderTextColor={colors.placeholder}
          value={newShopName}
          onChangeText={setNewShopName}
          maxLength={100}
        />
        {createError && <Text style={[styles.errorText, { color: colors.danger }]}>{createError}</Text>}

        <View style={styles.formActions}>
          <Button
            title="Cancel"
            variant="outline"
            onPress={() => {
              setIsCreatingShop(false);
              setCreateError(null);
            }}
            disabled={createMutation.isPending}
          />
          <Button
            title="Save Store"
            variant="primary"
            leftIcon="check"
            onPress={handleCreateShop}
            loading={createMutation.isPending}
            disabled={!newShopName.trim()}
          />
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: Math.max(insets.bottom, 12) + (isCompact ? 90 : 24) },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* STEP 3: Store Selector Strip - Multi-row Adaptive Layout, No Horizontal Overflow */}
      <View style={[styles.storeSelectorContainer, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg, ...shadows.sm }]}>
        <View style={styles.selectorHeader}>
          <View style={styles.selectorTitleGroup}>
            <Icon name="store" size={16} color={colors.primary} />
            <Text style={[styles.selectorLabel, { color: colors.textSecondary }]}>Active Store</Text>
            {selectedShop?.isPrimary && (
              <Badge label="Primary" variant="warning" type="subtle" size="sm" icon="sun" />
            )}
          </View>
          {selectedShop && (
            <TouchableOpacity
              style={[styles.editStoreBtn, { borderColor: colors.border }]}
              onPress={() => {
                setEditName(selectedShop.name);
                setEditCategory(selectedShop.category || '');
                setEditPhone(selectedShop.phone || '');
                setEditError(null);
                setIsEditingShop(true);
              }}
              activeOpacity={0.7}
            >
              <Icon name="edit" size={13} color={colors.primary} style={{ marginRight: 4 }} />
              <Text style={[styles.editStoreBtnText, { color: colors.primary }]}>Edit Store</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Chips row - wraps automatically without requiring horizontal scrolling */}
        <View style={styles.chipWrapContainer}>
          {shops.map((s) => {
            const isSelected = s.id === selectedShopId;
            return (
              <TouchableOpacity
                key={s.id}
                style={[
                  styles.shopChip,
                  {
                    backgroundColor: isSelected ? colors.primary : colors.surfaceSecondary,
                    borderColor: isSelected ? colors.primary : colors.border,
                    borderRadius: radius.full,
                  },
                ]}
                onPress={() => setSelectedShopId(s.id)}
                activeOpacity={0.8}
              >
                {s.isPrimary && (
                  <Icon
                    name="sun"
                    size={13}
                    color={isSelected ? '#FFFFFF' : colors.warning}
                    style={{ marginRight: 4 }}
                  />
                )}
                <Text
                  style={[
                    styles.shopChipText,
                    {
                      color: isSelected ? '#FFFFFF' : colors.text,
                      fontWeight: isSelected ? '700' : '500',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {s.name}
                </Text>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            style={[styles.addShopChip, { borderColor: colors.primary, borderRadius: radius.full }]}
            onPress={() => setIsCreatingShop(true)}
            activeOpacity={0.7}
          >
            <Icon name="plus" size={13} color={colors.primary} style={{ marginRight: 4 }} />
            <Text style={[styles.addShopChipText, { color: colors.primary }]}>New Store</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Edit Store Modal */}
      <Modal
        visible={isEditingShop}
        transparent
        animationType="fade"
        onRequestClose={() => setIsEditingShop(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalKeyboardAvoid}
        >
          <TouchableOpacity
            style={[styles.modalOverlay, { backgroundColor: colors.backdrop }]}
            activeOpacity={1}
            onPress={Keyboard.dismiss}
          >
            <ScrollView
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <TouchableOpacity
                activeOpacity={1}
                onPress={(e) => e.stopPropagation?.()}
                style={[
                  styles.modalContent,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    borderRadius: radius.xl,
                    ...shadows.lg,
                  },
                ]}
              >
                <View style={styles.modalHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[8] }}>
                    <Icon name="edit" size={18} color={colors.primary} />
                    <Text
                      style={[
                        styles.modalTitle,
                        { color: colors.text, fontSize: typography.sectionTitle.fontSize },
                      ]}
                    >
                      Edit Store Details
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setIsEditingShop(false)}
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
                  Store Name *
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: colors.surfaceHighlight,
                      borderColor: colors.border,
                      color: colors.text,
                      borderRadius: radius.md,
                    },
                  ]}
                  value={editName}
                  onChangeText={setEditName}
                  placeholder="Store Name"
                  placeholderTextColor={colors.placeholder}
                  maxLength={100}
                />

                <Text
                  style={[
                    styles.inputLabel,
                    { color: colors.text, fontSize: typography.supporting.fontSize },
                  ]}
                >
                  Category
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: colors.surfaceHighlight,
                      borderColor: colors.border,
                      color: colors.text,
                      borderRadius: radius.md,
                    },
                  ]}
                  value={editCategory}
                  onChangeText={setEditCategory}
                  placeholder="e.g. Retail, Grocery"
                  placeholderTextColor={colors.placeholder}
                  maxLength={50}
                />

                <Text
                  style={[
                    styles.inputLabel,
                    { color: colors.text, fontSize: typography.supporting.fontSize },
                  ]}
                >
                  Phone
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: colors.surfaceHighlight,
                      borderColor: colors.border,
                      color: colors.text,
                      borderRadius: radius.md,
                    },
                  ]}
                  value={editPhone}
                  onChangeText={setEditPhone}
                  placeholder="Store contact number"
                  placeholderTextColor={colors.placeholder}
                  keyboardType="phone-pad"
                  maxLength={15}
                />

                {editError && (
                  <Text style={[styles.errorText, { color: colors.danger }]}>{editError}</Text>
                )}

                <View style={styles.modalActions}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    onPress={() => setIsEditingShop(false)}
                    disabled={editLoading}
                  />
                  <Button
                    title="Save Changes"
                    variant="primary"
                    leftIcon="check"
                    onPress={handleSaveEdit}
                    loading={editLoading}
                    disabled={!editName.trim()}
                  />
                </View>
              </TouchableOpacity>
            </ScrollView>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      {/* Main Financial Data Section */}
      {isLoading ? (
        <View style={[styles.loadingContainer, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg }]}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
            Fetching live financial totals...
          </Text>
        </View>
      ) : isError ? (
        <View style={[styles.errorContainer, { backgroundColor: colors.dangerLight, borderColor: colors.danger, borderRadius: radius.lg }]}>
          <Icon name="alert" size={24} color={colors.danger} />
          <Text style={[styles.errorText, { color: colors.danger, marginVertical: spacing[8] }]}>
            {error?.message || 'Failed to load store metrics'}
          </Text>
          <Button title="Retry" variant="outline" onPress={() => refetch()} />
        </View>
      ) : dashboardData ? (
        <>
          {(() => {
            const renderOutstandingCard = (flexStyle?: any) => (
              <View
                style={[
                  styles.outstandingCard,
                  {
                    backgroundColor: isDark ? colors.surface : '#9B0A20',
                    borderColor: isDark ? colors.border : 'transparent',
                    borderWidth: isDark ? 1 : 0,
                    borderRadius: radius.xl,
                    padding: isNarrowScreen ? 14 : 18,
                    ...shadows.md,
                  },
                  flexStyle,
                ]}
              >
                <View style={styles.outstandingHeader}>
                  <View style={styles.outstandingLabelGroup}>
                    <View
                      style={[
                        styles.outstandingIconCircle,
                        isDark && { backgroundColor: colors.surfaceElevated },
                      ]}
                    >
                      <Icon name="wallet" size={16} color={isDark ? colors.primary : '#FFFFFF'} />
                    </View>
                    <Text
                      style={[
                        styles.outstandingLabelText,
                        isDark && { color: colors.text },
                      ]}
                    >
                      {t('dashboard.total_outstanding').toUpperCase()}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.youWillGetPill,
                      isDark && {
                        backgroundColor: colors.surfaceElevated,
                        borderColor: colors.border,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.youWillGetPillText,
                        isDark && { color: colors.primary },
                      ]}
                    >
                      {t('common.due')}
                    </Text>
                  </View>
                </View>

                <View style={styles.amountRow}>
                  <Text
                    style={[
                      styles.rupeeSymbol,
                      { fontSize: isNarrowScreen ? 20 : 24 },
                      isDark && { color: colors.text },
                    ]}
                  >
                    ₹
                  </Text>
                  <Text
                    style={[
                      styles.outstandingAmount,
                      { fontSize: isNarrowScreen ? 26 : isSmallMobile ? 30 : typography.display.fontSize + 4 },
                      isDark && { color: colors.text },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.65}
                  >
                    {dashboardData.netOutstandingRupees.toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </Text>
                </View>

                <View style={styles.outstandingFooter}>
                  <Icon
                    name="users"
                    size={14}
                    color={isDark ? colors.textSecondary : 'rgba(255,255,255,0.8)'}
                    style={{ marginRight: 6 }}
                  />
                  <Text
                    style={[
                      styles.outstandingSub,
                      isDark && { color: colors.textSecondary },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    <Text style={{ fontWeight: '700', color: isDark ? colors.text : '#FFFFFF' }}>{dashboardData.activeCustomerCount}</Text> {t('dashboard.active_customers')}
                  </Text>
                </View>
              </View>
            );

            const renderMetricCards = (containerStyle?: any, cardStyle?: any) => (
              <View style={[styles.metricsContainer, isNarrowScreen && styles.metricsContainerCompact, containerStyle]}>
                <HisaabAmountCard
                  label={t('dashboard.total_credit_given')}
                  amountMinor={dashboardData.totalReceivablesMinor}
                  variant="credit"
                  badgeLabel={t('transactions.credit').toUpperCase()}
                  icon="credit"
                  style={[styles.metricCard, cardStyle]}
                />

                <HisaabAmountCard
                  label={t('dashboard.payments_received')}
                  amountMinor={dashboardData.totalReceivedMinor}
                  variant="payment"
                  badgeLabel={t('transactions.debit').toUpperCase()}
                  icon="payment"
                  style={[styles.metricCard, cardStyle]}
                />
              </View>
            );

            const renderRecentActivity = (containerStyle?: any) => (
              <View style={[styles.recentActivityCard, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.xl, ...shadows.sm }, containerStyle]}>
                <View style={styles.recentActivityHeader}>
                  <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                    <Text style={[styles.sectionTitle, { color: colors.text, fontSize: typography.sectionTitle.fontSize }]} numberOfLines={1}>
                      {t('dashboard.recent_activity')}
                    </Text>
                    <Text style={[styles.sectionSubtitle, { color: colors.textSecondary, fontSize: typography.caption.fontSize }]} numberOfLines={1}>
                      {t('dashboard.recent_activity_sub')}
                    </Text>
                  </View>

                  {onNavigateToTransactions && dashboardData.recentTransactions.length > 0 && (
                    <TouchableOpacity
                      style={[styles.viewAllBtn, { borderColor: colors.border }]}
                      onPress={onNavigateToTransactions}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.viewAllBtnText, { color: colors.primary }]}>View All</Text>
                      <Icon name="chevron-right" size={13} color={colors.primary} />
                    </TouchableOpacity>
                  )}
                </View>

                {dashboardData.recentTransactions.length === 0 ? (
                  <View style={styles.emptyTransactionsBox}>
                    <Icon name="receipt" size={28} color={colors.textSecondary} />
                    <Text style={[styles.emptyFeedText, { color: colors.textSecondary }]}>
                      No transactions recorded yet.
                    </Text>
                  </View>
                ) : (
                  <View style={styles.transactionsList}>
                    {dashboardData.recentTransactions.map((tx, idx) => {
                      const isCredit = tx.type === 'CREDIT';
                      const isLast = idx === dashboardData.recentTransactions.length - 1;
                      return (
                        <View
                          key={tx.id}
                          style={[
                            styles.txRow,
                            {
                              borderBottomColor: colors.divider,
                              borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
                            },
                          ]}
                        >
                          <View style={styles.txLeft}>
                            <View
                              style={[
                                styles.txIconBadge,
                                {
                                  backgroundColor: isCredit ? colors.dangerLight : colors.successLight,
                                },
                              ]}
                            >
                              <Icon
                                name={isCredit ? 'credit' : 'payment'}
                                size={16}
                                color={isCredit ? colors.danger : colors.success}
                              />
                            </View>
                            <View style={styles.txMeta}>
                              <Text style={[styles.txName, { color: colors.text }]} numberOfLines={1} ellipsizeMode="tail">
                                {tx.customerName}
                              </Text>
                              <Text style={[styles.txDate, { color: colors.textSecondary }]}>
                                {new Date(tx.effectiveDate).toLocaleDateString(undefined, {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </Text>
                            </View>
                          </View>

                          <View style={styles.txRight}>
                            <Text
                              style={[
                                styles.txAmount,
                                { color: isCredit ? colors.danger : colors.success },
                              ]}
                              numberOfLines={1}
                            >
                              {isCredit ? '+ ' : '- '}₹{(tx.amountMinor / 100).toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </Text>
                            <HisaabStatusBadge
                              label={isCredit ? 'CREDIT' : 'DEBIT'}
                              variant={isCredit ? 'danger' : 'success'}
                              size="sm"
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            );

            if (isExpanded) {
              return (
                <View style={{ gap: 16 }}>
                  {/* EXPANDED (≥840dp): 3-card horizontal grid */}
                  <View style={{ flexDirection: 'row', gap: 14, alignItems: 'stretch' }}>
                    {renderOutstandingCard({ flex: 1.2, marginBottom: 0 })}
                    <View style={{ flex: 1 }}>
                      <HisaabAmountCard
                        label={t('dashboard.total_credit_given')}
                        amountMinor={dashboardData.totalReceivablesMinor}
                        variant="credit"
                        badgeLabel={t('transactions.credit').toUpperCase()}
                        icon="credit"
                        style={{ flex: 1, width: '100%' }}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <HisaabAmountCard
                        label={t('dashboard.payments_received')}
                        amountMinor={dashboardData.totalReceivedMinor}
                        variant="payment"
                        badgeLabel={t('transactions.debit').toUpperCase()}
                        icon="payment"
                        style={{ flex: 1, width: '100%' }}
                      />
                    </View>
                  </View>
                  {/* Full-width Activity Card */}
                  {renderRecentActivity()}
                </View>
              );
            }

            if (isMedium) {
              return (
                <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
                  {/* MEDIUM (600dp - 839dp): 2-Column (Left: Outstanding + Cards, Right: Recent Activity) */}
                  <View style={{ flex: 1, gap: 12 }}>
                    {renderOutstandingCard({ marginBottom: 0 })}
                    {renderMetricCards({ marginBottom: 0 })}
                  </View>
                  <View style={{ flex: 1 }}>
                    {renderRecentActivity({ marginTop: 0 })}
                  </View>
                </View>
              );
            }

            // COMPACT (<600dp): Single column mobile stack
            return (
              <>
                {renderOutstandingCard()}
                {renderMetricCards()}
                {renderRecentActivity()}
              </>
            );
          })()}
        </>
      ) : null}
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
  // Store Selector
  storeSelectorContainer: {
    padding: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  selectorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 6,
  },
  selectorTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  selectorLabel: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  editStoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  editStoreBtnText: {
    fontSize: 11,
    fontWeight: '600',
  },
  chipWrapContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  shopChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  shopChipText: {
    fontSize: 13,
  },
  addShopChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  addShopChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  // Outstanding Card
  outstandingCard: {
    marginBottom: 12,
    position: 'relative',
    overflow: 'hidden',
  },
  outstandingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  outstandingLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  outstandingIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outstandingLabelText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  youWillGetPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 9999,
  },
  youWillGetPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 10,
    width: '100%',
  },
  rupeeSymbol: {
    color: '#FFFFFF',
    fontWeight: '600',
    marginRight: 4,
  },
  outstandingAmount: {
    color: '#FFFFFF',
    fontWeight: '800',
    letterSpacing: -0.5,
    flex: 1,
  },
  outstandingFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.15)',
  },
  outstandingSub: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 12,
    flex: 1,
  },
  // Metrics Row
  metricsContainer: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  metricsContainerCompact: {
    flexDirection: 'column',
    gap: 10,
  },
  metricCard: {
    flex: 1,
    minWidth: 0,
    padding: 14,
    borderWidth: 1,
    justifyContent: 'space-between',
    minHeight: 105,
  },
  metricCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  metricIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricTitle: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 4,
  },
  metricValue: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  // Recent Activity
  recentActivityCard: {
    borderWidth: 1,
    padding: 14,
  },
  recentActivityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    marginTop: 2,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  viewAllBtnText: {
    fontSize: 11,
    fontWeight: '600',
  },
  emptyTransactionsBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  emptyFeedText: {
    fontSize: 13,
  },
  transactionsList: {
    width: '100%',
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 8,
  },
  txLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
    marginRight: 6,
  },
  txIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txMeta: {
    flex: 1,
    minWidth: 0,
  },
  txName: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  txDate: {
    fontSize: 11,
    marginTop: 2,
  },
  txRight: {
    alignItems: 'flex-end',
    flexShrink: 0,
    gap: 4,
  },
  txAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
  // State Containers
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    borderWidth: 1,
    marginTop: 20,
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
    marginBottom: 8,
  },
  emptyHelper: {
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 320,
  },
  formCard: {
    padding: 20,
    borderWidth: 1,
    marginTop: 10,
  },
  formHeader: {
    marginBottom: 16,
  },
  formTitle: {
    fontWeight: '700',
  },
  inputLabel: {
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 10,
  },
  textInput: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
  },
  formActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 20,
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    borderWidth: 1,
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '500',
  },
  errorContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    borderWidth: 1,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
  },
  // Modal
  modalKeyboardAvoid: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
  },
  modalScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    paddingVertical: 32,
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
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 20,
  },
});
