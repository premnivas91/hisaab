import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Modal,
  ScrollView,
  Alert,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useKeyboard } from '../hooks/useKeyboard';
import { useLanguage } from '../context/LanguageContext';
import { useShop } from '../context/ShopContext';
import { ShopDTO, UpdateShopPayload } from '@hisaab/contracts';
import { createShop } from '../api/client';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../query/queryKeys';
import { Icon } from './primitives/Icon';
import { AlertBanner } from './primitives/AlertBanner';

interface StoreSettingsViewProps {
  onStoreSwitched?: (shopId: string) => void;
  hideHeader?: boolean;
}

export function StoreSettingsView({ onStoreSwitched, hideHeader = false }: StoreSettingsViewProps) {
  const queryClient = useQueryClient();
  const { colors, isDark, radius, typography, spacing, shadows } = useTheme();
  const { isDesktop, isTablet, isMobile, insets, height } = useResponsive();
  const { isKeyboardVisible, keyboardHeight } = useKeyboard();
  const { t } = useLanguage();

  const {
    shops,
    selectedShopId,
    setSelectedShopId,
    updateShop,
    deleteShop,
    setPrimaryShop,
    refetchShops,
  } = useShop();

  // Create Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createCategory, setCreateCategory] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createCity, setCreateCity] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit Modal State
  const [editingShop, setEditingShop] = useState<ShopDTO | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editLine1, setEditLine1] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editState, setEditState] = useState('');
  const [editPincode, setEditPincode] = useState('');
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete Confirmation State
  const [deletingShop, setDeletingShop] = useState<ShopDTO | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Action feedback message
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  const showSuccessBanner = (msg: string) => {
    setActionSuccessMessage(msg);
    setTimeout(() => setActionSuccessMessage(null), 4000);
  };

  // Open Edit Modal
  const openEditModal = (shop: ShopDTO) => {
    setEditingShop(shop);
    setEditName(shop.name);
    setEditCategory(shop.category || '');
    setEditPhone(shop.phone || '');
    setEditLine1(shop.address?.line1 || '');
    setEditCity(shop.address?.city || '');
    setEditState(shop.address?.state || '');
    setEditPincode(shop.address?.pincode || '');
    setEditError(null);
  };

  // Handle Save Edit
  const handleSaveEdit = async () => {
    if (!editingShop) return;
    const trimmedName = editName.trim();
    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 100) {
      setEditError('Store name must be between 2 and 100 characters long.');
      return;
    }

    setEditLoading(true);
    setEditError(null);
    try {
      const payload: UpdateShopPayload = {
        name: trimmedName,
        category: editCategory.trim() || undefined,
        phone: editPhone.trim() || undefined,
        address: {
          line1: editLine1.trim() || undefined,
          city: editCity.trim() || undefined,
          state: editState.trim() || undefined,
          pincode: editPincode.trim() || undefined,
        },
      };

      await updateShop(editingShop.id, payload);
      setEditingShop(null);
      showSuccessBanner(`Store "${trimmedName}" updated successfully.`);
    } catch (err: any) {
      setEditError(err.message || 'Failed to update store.');
    } finally {
      setEditLoading(false);
    }
  };

  // Handle Create Store
  const handleCreateStore = async () => {
    const trimmedName = createName.trim();
    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 100) {
      setCreateError('Store name must be between 2 and 100 characters long.');
      return;
    }

    setCreateLoading(true);
    setCreateError(null);
    try {
      const res = await createShop({
        name: trimmedName,
        category: createCategory.trim() || undefined,
        phone: createPhone.trim() || undefined,
        address: createCity.trim() ? { city: createCity.trim() } : undefined,
      });

      if (!res.success) {
        throw new Error(res.error.message);
      }

      setIsCreateModalOpen(false);
      setCreateName('');
      setCreateCategory('');
      setCreatePhone('');
      setCreateCity('');
      refetchShops();
      queryClient.invalidateQueries({ queryKey: queryKeys.myShops });
      setSelectedShopId(res.data.id);
      showSuccessBanner(`Store "${res.data.name}" created successfully.`);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create store.');
    } finally {
      setCreateLoading(false);
    }
  };

  // Handle Set Primary
  const handleSetPrimary = async (shop: ShopDTO) => {
    try {
      await setPrimaryShop(shop.id);
      showSuccessBanner(`"${shop.name}" is now your primary default store.`);
    } catch (err: any) {
      const msg = err.message || 'Failed to set primary store.';
      if (Platform.OS === 'web') {
        alert(msg);
      } else {
        Alert.alert('Error', msg);
      }
    }
  };

  // Handle Delete Store Confirm
  const handleConfirmDelete = async () => {
    if (!deletingShop) return;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const res = await deleteShop(deletingShop.id);
      setDeletingShop(null);
      const actionMsg = res.archived
        ? `Store "${deletingShop.name}" safely archived. Historical transactions remain preserved.`
        : `Store "${deletingShop.name}" permanently deleted.`;
      showSuccessBanner(actionMsg);
    } catch (err: any) {
      setDeleteError(err.message || 'Failed to delete store.');
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Success Notification Banner */}
      {actionSuccessMessage && (
        <AlertBanner
          variant="success"
          message={actionSuccessMessage}
          onClose={() => setActionSuccessMessage(null)}
          style={{ marginBottom: spacing[16] }}
        />
      )}

      {/* Header Section */}
      {!hideHeader ? (
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('stores.title') || 'Store Management'}</Text>
              <View
                style={[
                  styles.storeCountBadge,
                  {
                    backgroundColor: colors.surfaceHighlight,
                    borderColor: colors.border,
                    borderRadius: radius.full,
                  },
                ]}
              >
                <Text style={[styles.storeCountText, { color: colors.textSecondary }]}>
                  {shops.length} {shops.length === 1 ? 'Store' : 'Stores'}
                </Text>
              </View>
            </View>
            <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
              Switch active store, set primary store defaults, and manage business locations.
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.addStoreBtn,
              {
                backgroundColor: colors.primary,
                borderRadius: radius.md,
                ...shadows.sm,
              },
            ]}
            onPress={() => {
              setCreateError(null);
              setIsCreateModalOpen(true);
            }}
            activeOpacity={0.8}
          >
            <Icon name="plus" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.addStoreBtnText}>{t('stores.add_store') || 'Add Store'}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.compactActionBar}>
          <View
            style={[
              styles.storeCountBadge,
              {
                backgroundColor: colors.surfaceHighlight,
                borderColor: colors.border,
                borderRadius: radius.full,
              },
            ]}
          >
            <Text style={[styles.storeCountText, { color: colors.textSecondary }]}>
              {shops.length} {shops.length === 1 ? 'Store Registered' : 'Stores Registered'}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.addStoreBtn,
              {
                backgroundColor: colors.primary,
                borderRadius: radius.md,
                ...shadows.sm,
              },
            ]}
            onPress={() => {
              setCreateError(null);
              setIsCreateModalOpen(true);
            }}
            activeOpacity={0.8}
          >
            <Icon name="plus" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.addStoreBtnText}>{t('stores.add_store') || 'Add Store'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Store List */}
      {shops.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.border,
              borderRadius: radius.xl,
            },
          ]}
        >
          <View
            style={[
              styles.emptyIconCircle,
              { backgroundColor: colors.surfaceHighlight },
            ]}
          >
            <Icon name="store" size={32} color={colors.textSecondary} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('stores.no_stores') || 'No Stores Found'}</Text>
          <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
            You haven't set up any stores yet. Create your first store to begin recording credit and debit records.
          </Text>
          <TouchableOpacity
            style={[
              styles.primaryActionButton,
              {
                backgroundColor: colors.primary,
                borderRadius: radius.md,
              },
            ]}
            onPress={() => setIsCreateModalOpen(true)}
            activeOpacity={0.8}
          >
            <Text style={styles.primaryActionButtonText}>{t('stores.add_new_store') || 'Create Your First Store'}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.storeList}>
          {shops.map((shop) => {
            const isSelected = shop.id === selectedShopId;
            const isPrimary = !!shop.isPrimary;

            return (
              <View
                key={shop.id}
                style={[
                  styles.storeCard,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: isSelected ? colors.primary : colors.border,
                    borderWidth: isSelected ? 1.5 : 1,
                    borderRadius: radius.xl,
                    ...shadows.sm,
                  },
                  isSelected && {
                    backgroundColor: isDark ? colors.surfaceSecondary : '#FFFDFD',
                  },
                ]}
              >
                {/* Store Header Row */}
                <View style={styles.storeCardTop}>
                  {/* Store Icon Avatar */}
                  <View
                    style={[
                      styles.storeIconCircle,
                      {
                        backgroundColor: isSelected
                          ? colors.primaryLight
                          : colors.surfaceHighlight,
                        borderRadius: radius.lg,
                      },
                    ]}
                  >
                    <Icon
                      name="store"
                      size={20}
                      color={isSelected ? colors.primary : colors.textSecondary}
                    />
                  </View>

                  {/* Store Information */}
                  <View style={{ flex: 1 }}>
                    <View style={styles.titleWithBadges}>
                      <Text style={[styles.storeNameText, { color: colors.text }]}>
                        {shop.name}
                      </Text>

                      {isSelected && (
                        <View
                          style={[
                            styles.viewingBadge,
                            {
                              backgroundColor: colors.successLight,
                              borderColor: colors.border,
                              borderRadius: radius.full,
                            },
                          ]}
                        >
                          <Icon name="check" size={10} color={colors.success} style={{ marginRight: 4 }} />
                          <Text style={[styles.viewingBadgeText, { color: colors.success }]}>
                            {t('stores.active') || 'Active Store'}
                          </Text>
                        </View>
                      )}

                      {isPrimary && (
                        <View
                          style={[
                            styles.primaryBadge,
                            {
                              backgroundColor: colors.warningLight,
                              borderColor: colors.border,
                              borderRadius: radius.full,
                            },
                          ]}
                        >
                          <Text style={[styles.primaryBadgeText, { color: colors.warning }]}>
                            ⭐ {t('stores.primary_store') || 'Primary Default'}
                          </Text>
                        </View>
                      )}
                    </View>

                    {/* Metadata: Category & Phone */}
                    <Text style={[styles.storeMetaText, { color: colors.textSecondary }]}>
                      {t('stores.category') || 'Category'}:{' '}
                      <Text style={[styles.storeMetaValue, { color: colors.text }]}>
                        {shop.category || 'General Store'}
                      </Text>
                      {shop.phone ? ` • ${t('common.phone') || 'Phone'}: ${shop.phone}` : ''}
                    </Text>

                    {/* Address */}
                    {shop.address && (shop.address.city || shop.address.line1) ? (
                      <View style={styles.addressRow}>
                        <Icon name="store" size={11} color={colors.textSecondary} style={{ marginRight: 4 }} />
                        <Text style={[styles.storeAddressText, { color: colors.textSecondary }]} numberOfLines={1}>
                          {[shop.address.line1, shop.address.city, shop.address.state, shop.address.pincode]
                            .filter(Boolean)
                            .join(', ')}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {/* Actions Footer */}
                <View style={[styles.storeActionsRow, { borderTopColor: colors.border }]}>
                  {/* Switch Active Store Action */}
                  {!isSelected ? (
                    <TouchableOpacity
                      style={[
                        styles.switchBtn,
                        {
                          backgroundColor: colors.surfaceHighlight,
                          borderColor: colors.border,
                          borderRadius: radius.md,
                        },
                      ]}
                      onPress={() => {
                        setSelectedShopId(shop.id);
                        if (onStoreSwitched) onStoreSwitched(shop.id);
                        showSuccessBanner(`Switched active store to "${shop.name}".`);
                      }}
                      activeOpacity={0.7}
                    >
                      <Icon name="check" size={13} color={colors.text} style={{ marginRight: 4 }} />
                      <Text style={[styles.switchBtnText, { color: colors.text }]}>{t('stores.switch_store') || 'Switch Store'}</Text>
                    </TouchableOpacity>
                  ) : (
                    <View
                      style={[
                        styles.activeIndicatorBtn,
                        {
                          backgroundColor: colors.successLight,
                          borderRadius: radius.md,
                        },
                      ]}
                    >
                      <Text style={[styles.activeIndicatorBtnText, { color: colors.success }]}>
                        ✓ {t('stores.active') || 'Current Store'}
                      </Text>
                    </View>
                  )}

                  {/* Set Primary Store Action */}
                  {!isPrimary && (
                    <TouchableOpacity
                      style={[
                        styles.setPrimaryBtn,
                        {
                          backgroundColor: colors.warningLight,
                          borderColor: colors.border,
                          borderRadius: radius.md,
                        },
                      ]}
                      onPress={() => handleSetPrimary(shop)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.setPrimaryBtnText, { color: colors.warning }]}>
                        ⭐ {t('stores.set_primary') || 'Set Primary'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {/* Edit Store Action */}
                  <TouchableOpacity
                    style={[
                      styles.editBtn,
                      {
                        backgroundColor: colors.surfaceHighlight,
                        borderColor: colors.border,
                        borderRadius: radius.md,
                      },
                    ]}
                    onPress={() => openEditModal(shop)}
                    activeOpacity={0.7}
                  >
                    <Icon name="edit" size={12} color={colors.textSecondary} style={{ marginRight: 4 }} />
                    <Text style={[styles.editBtnText, { color: colors.textSecondary }]}>{t('common.edit') || 'Edit'}</Text>
                  </TouchableOpacity>

                  {/* Delete / Archive Action */}
                  <TouchableOpacity
                    style={[
                      styles.deleteBtn,
                      {
                        backgroundColor: colors.dangerLight,
                        borderColor: colors.border,
                        borderRadius: radius.md,
                      },
                    ]}
                    onPress={() => {
                      setDeleteError(null);
                      setDeletingShop(shop);
                    }}
                    activeOpacity={0.7}
                  >
                    <Icon name="trash" size={12} color={colors.danger} style={{ marginRight: 4 }} />
                    <Text style={[styles.deleteBtnText, { color: colors.danger }]}>{t('common.delete') || 'Delete'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* ============================================================ */}
      {/* STEP 3: CREATE STORE MODAL */}
      {/* ============================================================ */}
      <Modal visible={isCreateModalOpen} transparent animationType="fade">
        <KeyboardAvoidingView
          style={[
            styles.modalOverlay,
            {
              justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center',
              paddingTop: isKeyboardVisible && isMobile ? Math.max(insets.top, 16) : 16,
              paddingBottom: isKeyboardVisible && isMobile ? 12 : 16,
            },
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: isDesktop || isTablet ? 500 : '100%',
                maxHeight: isKeyboardVisible && isMobile
                  ? Math.max(height - keyboardHeight - insets.top - 32, 280)
                  : '90%',
              },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View
                  style={[
                    styles.modalHeaderIconBadge,
                    { backgroundColor: colors.primaryLight },
                  ]}
                >
                  <Icon name="store" size={16} color={colors.primary} />
                </View>
                <Text style={[styles.modalTitle, { color: colors.text }]}>{t('stores.add_new_store') || 'Create New Store'}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsCreateModalOpen(false)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={{
                maxHeight: isKeyboardVisible && isMobile
                  ? Math.max(height - keyboardHeight - insets.top - 110, 180)
                  : 440,
              }}
              contentContainerStyle={{ paddingBottom: isKeyboardVisible ? 24 : 12 }}
            >
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('stores.store_name') || 'Store Name'} *</Text>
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
                placeholder="e.g. Ramesh SuperStore"
                placeholderTextColor={colors.placeholder}
                value={createName}
                onChangeText={setCreateName}
                maxLength={100}
                autoFocus
              />

              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                {t('stores.category') || 'Category'} ({t('common.optional') || 'Optional'})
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
                placeholder="e.g. Grocery, Pharmacy, Textiles, Hardware"
                placeholderTextColor={colors.placeholder}
                value={createCategory}
                onChangeText={setCreateCategory}
                maxLength={50}
              />

              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                {t('common.phone') || 'Phone Number'} ({t('common.optional') || 'Optional'})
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
                placeholder="e.g. 9876543210"
                placeholderTextColor={colors.placeholder}
                value={createPhone}
                onChangeText={setCreatePhone}
                keyboardType="phone-pad"
                maxLength={15}
              />

              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('stores.city') || 'City'} ({t('common.optional') || 'Optional'})</Text>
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
                placeholder="e.g. Chennai, Bangalore, Mumbai"
                placeholderTextColor={colors.placeholder}
                value={createCity}
                onChangeText={setCreateCity}
                maxLength={50}
              />

              {createError && (
                <View
                  style={[
                    styles.errorBanner,
                    {
                      backgroundColor: colors.dangerLight,
                      borderColor: isDark ? colors.border : '#FCD4D9',
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <Icon name="alert" size={14} color={colors.danger} style={{ marginRight: 6 }} />
                  <Text style={[styles.errorText, { color: colors.danger }]}>{createError}</Text>
                </View>
              )}

              <View style={[styles.modalActions, { borderTopColor: colors.border }]}>
                <TouchableOpacity
                  style={[
                    styles.cancelBtn,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      backgroundColor: colors.surfaceHighlight,
                    },
                  ]}
                  onPress={() => setIsCreateModalOpen(false)}
                  disabled={createLoading}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>{t('common.cancel') || 'Cancel'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.saveBtn,
                    {
                      backgroundColor: colors.primary,
                      borderRadius: radius.md,
                    },
                    (!createName.trim() || createLoading) && styles.disabledBtn,
                  ]}
                  onPress={handleCreateStore}
                  disabled={!createName.trim() || createLoading}
                  activeOpacity={0.8}
                >
                  {createLoading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.saveBtnText}>{t('stores.add_store') || 'Create Store'}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ============================================================ */}
      {/* STEP 4: EDIT STORE MODAL */}
      {/* ============================================================ */}
      <Modal visible={!!editingShop} transparent animationType="fade">
        <KeyboardAvoidingView
          style={[
            styles.modalOverlay,
            {
              justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center',
              paddingTop: isKeyboardVisible && isMobile ? Math.max(insets.top, 16) : 16,
              paddingBottom: isKeyboardVisible && isMobile ? 12 : 16,
            },
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: isDesktop || isTablet ? 520 : '100%',
                maxHeight: isKeyboardVisible && isMobile
                  ? Math.max(height - keyboardHeight - insets.top - 32, 280)
                  : '90%',
              },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View
                  style={[
                    styles.modalHeaderIconBadge,
                    { backgroundColor: colors.primaryLight },
                  ]}
                >
                  <Icon name="edit" size={16} color={colors.primary} />
                </View>
                <Text style={[styles.modalTitle, { color: colors.text }]}>{t('common.edit') || 'Edit'} {t('stores.store_name') || 'Store'}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setEditingShop(null)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={{
                maxHeight: isKeyboardVisible && isMobile
                  ? Math.max(height - keyboardHeight - insets.top - 110, 180)
                  : 460,
              }}
              contentContainerStyle={{ paddingBottom: isKeyboardVisible ? 24 : 12 }}
            >
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('stores.store_name') || 'Store Name'} *</Text>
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
                placeholder="Store Name"
                placeholderTextColor={colors.placeholder}
                value={editName}
                onChangeText={setEditName}
                maxLength={100}
              />

              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('stores.category') || 'Category'}</Text>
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
                placeholder="e.g. Retail, Grocery, Hardware"
                placeholderTextColor={colors.placeholder}
                value={editCategory}
                onChangeText={setEditCategory}
                maxLength={50}
              />

              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('common.phone') || 'Phone'}</Text>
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
                placeholder="Store phone number"
                placeholderTextColor={colors.placeholder}
                value={editPhone}
                onChangeText={setEditPhone}
                keyboardType="phone-pad"
                maxLength={15}
              />

              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                {t('stores.address') || 'Address Line 1'}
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
                placeholder="Building / Street address"
                placeholderTextColor={colors.placeholder}
                value={editLine1}
                onChangeText={setEditLine1}
                maxLength={100}
              />

              <View style={styles.rowInputs}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('stores.city') || 'City'}</Text>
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
                    placeholder="City"
                    placeholderTextColor={colors.placeholder}
                    value={editCity}
                    onChangeText={setEditCity}
                    maxLength={50}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('stores.pincode') || 'Pincode'}</Text>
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
                    placeholder="Pincode"
                    placeholderTextColor={colors.placeholder}
                    value={editPincode}
                    onChangeText={setEditPincode}
                    keyboardType="number-pad"
                    maxLength={10}
                  />
                </View>
              </View>

              {editError && (
                <View
                  style={[
                    styles.errorBanner,
                    {
                      backgroundColor: colors.dangerLight,
                      borderColor: isDark ? colors.border : '#FCD4D9',
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <Icon name="alert" size={14} color={colors.danger} style={{ marginRight: 6 }} />
                  <Text style={[styles.errorText, { color: colors.danger }]}>{editError}</Text>
                </View>
              )}

              <View style={[styles.modalActions, { borderTopColor: colors.border }]}>
                <TouchableOpacity
                  style={[
                    styles.cancelBtn,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      backgroundColor: colors.surfaceHighlight,
                    },
                  ]}
                  onPress={() => setEditingShop(null)}
                  disabled={editLoading}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>{t('common.cancel') || 'Cancel'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.saveBtn,
                    {
                      backgroundColor: colors.primary,
                      borderRadius: radius.md,
                    },
                    (!editName.trim() || editLoading) && styles.disabledBtn,
                  ]}
                  onPress={handleSaveEdit}
                  disabled={!editName.trim() || editLoading}
                  activeOpacity={0.8}
                >
                  {editLoading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.saveBtnText}>{t('common.save_changes') || 'Save Changes'}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ============================================================ */}
      {/* STEP 6: DELETE / ARCHIVE CONFIRMATION DIALOG */}
      {/* ============================================================ */}
      <Modal visible={!!deletingShop} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: 460,
              },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View
                  style={[
                    styles.modalHeaderIconBadge,
                    { backgroundColor: colors.primaryLight },
                  ]}
                >
                  <Icon name="trash" size={16} color={colors.danger} />
                </View>
                <Text style={[styles.modalTitle, { color: colors.danger }]}>{t('stores.delete_store') || 'Delete Store'}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setDeletingShop(null)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.deleteWarningText, { color: colors.text }]}>
              {t('stores.delete_confirm') || 'Are you sure you want to delete'}{' '}
              <Text style={{ fontWeight: '800' }}>"{deletingShop?.name}"</Text>?
            </Text>

            {/* Financial Ledger Safety Callout */}
            <AlertBanner
              variant="info"
              title="Financial Ledger Safety"
              message={
                deletingShop?.isPrimary
                  ? 'If this store contains customer ledgers or transaction history, it will be safely archived to protect all historical audit records. Because this is your primary store, another active store will automatically become primary.'
                  : 'If this store contains customer ledgers or transaction history, it will be safely archived to protect all historical audit records. If it contains zero transactions, it will be removed permanently.'
              }
              style={{ marginVertical: spacing[12] }}
            />

            {deleteError && (
              <AlertBanner
                variant="error"
                message={deleteError}
                style={{ marginTop: spacing[12] }}
              />
            )}

            <View style={[styles.modalActions, { borderTopColor: colors.border }]}>
              <TouchableOpacity
                style={[
                  styles.cancelBtn,
                  {
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    backgroundColor: colors.surfaceHighlight,
                  },
                ]}
                onPress={() => setDeletingShop(null)}
                disabled={deleteLoading}
                activeOpacity={0.7}
              >
                <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>{t('common.cancel') || 'Keep Store'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.deleteConfirmBtn,
                  {
                    backgroundColor: colors.danger,
                    borderRadius: radius.md,
                  },
                  deleteLoading && styles.disabledBtn,
                ]}
                onPress={handleConfirmDelete}
                disabled={deleteLoading}
                activeOpacity={0.8}
              >
                {deleteLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.deleteConfirmBtnText}>{t('common.delete') || 'Confirm Delete'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  successBannerText: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    flexWrap: 'wrap',
    gap: 8,
  },
  compactActionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  storeCountBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
  },
  storeCountText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  addStoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  addStoreBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  storeList: {
    gap: 12,
  },
  storeCard: {
    padding: 16,
    borderWidth: 1,
  },
  storeCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  storeIconCircle: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWithBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  storeNameText: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  primaryBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  primaryBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  viewingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  viewingBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  storeMetaText: {
    fontSize: 12,
    marginTop: 4,
  },
  storeMetaValue: {
    fontWeight: '600',
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  storeAddressText: {
    fontSize: 11,
  },
  storeActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  switchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  switchBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  activeIndicatorBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  activeIndicatorBtnText: {
    fontSize: 11,
    fontWeight: '800',
  },
  setPrimaryBtn: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  setPrimaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  editBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginLeft: 'auto',
  },
  deleteBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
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
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 18,
    maxWidth: 320,
  },
  primaryActionButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  primaryActionButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    borderWidth: 1,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: 1,
    marginBottom: 14,
  },
  modalHeaderIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  closeBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 5,
  },
  textInput: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    fontWeight: '500',
  },
  rowInputs: {
    flexDirection: 'row',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    padding: 10,
    marginTop: 12,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontWeight: '700',
    fontSize: 13,
  },
  saveBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 120,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  deleteConfirmBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 120,
  },
  deleteConfirmBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  disabledBtn: {
    opacity: 0.6,
  },
  deleteWarningText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  infoCallout: {
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
  },
  infoCalloutTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  infoCalloutBody: {
    fontSize: 12,
    color: '#1E40AF',
    lineHeight: 17,
  },
});
