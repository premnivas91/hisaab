import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
  Animated,
  PanResponder,
  TouchableWithoutFeedback,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useKeyboard } from '../hooks/useKeyboard';
import { useLanguage } from '../context/LanguageContext';
import { queryKeys } from '../query/queryKeys';
import {
  fetchShopCustomers,
  lookupShopCustomerByPhone,
  addShopCustomer,
  recordCreditEntry,
  recordPayment,
} from '../api/client';
import {
  ShopCustomerDTO,
  normalizePhoneNumber,
  formatDisplayPhone,
  getCleanDigits,
} from '@hisaab/contracts';
import { Icon } from './primitives/Icon';
import { Badge } from './primitives/Badge';
import { Button } from './primitives/Button';
import { AlertBanner } from './primitives/AlertBanner';
import { HisaabPrimaryButton } from './design-system/HisaabPrimaryButton';
import { HisaabSecondaryButton } from './design-system/HisaabSecondaryButton';
import { HisaabTextField } from './design-system/HisaabTextField';

interface QuickActionModalProps {
  shopId: string;
  visible: boolean;
  onClose: () => void;
  onSuccessNavigate?: (customerId: string) => void;
}

export interface PendingNewCustomer {
  phone: string;
  displayPhone: string;
  name?: string;
}

function getInitials(name: string): string {
  if (!name || !name.trim()) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function QuickActionModal({
  shopId,
  visible,
  onClose,
  onSuccessNavigate,
}: QuickActionModalProps) {
  const queryClient = useQueryClient();
  const { colors, typography, radius, spacing, shadows, isDark } = useTheme();
  const { t } = useLanguage();
  const { width } = useWindowDimensions();
  const { isMobile, isNarrowScreen, insets, height } = useResponsive();
  const { isKeyboardVisible, keyboardHeight } = useKeyboard();
  const bottomInset = Math.max(insets.bottom, 16);

  // Mode: 'GIVE_CREDIT' | 'COLLECT_PAYMENT'
  const [modalMode, setModalMode] = useState<'GIVE_CREDIT' | 'COLLECT_PAYMENT'>('GIVE_CREDIT');

  // Customer Selection States
  const [selectedCustomer, setSelectedCustomer] = useState<ShopCustomerDTO | null>(null);
  const [pendingNewCustomer, setPendingNewCustomer] = useState<PendingNewCustomer | null>(null);

  // Search input and debounce state
  const [customerSearch, setCustomerSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [isDebouncing, setIsDebouncing] = useState(false);

  // Form states
  const [amountRupees, setAmountRupees] = useState('');
  const [description, setDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER'>('CASH');
  const [formError, setFormError] = useState<string | null>(null);

  // Debounce customer search input by 300ms
  useEffect(() => {
    if (customerSearch === debouncedSearch) {
      setIsDebouncing(false);
      return;
    }
    setIsDebouncing(true);
    const timer = setTimeout(() => {
      setDebouncedSearch(customerSearch);
      setIsDebouncing(false);
    }, 300);

    return () => clearTimeout(timer);
  }, [customerSearch, debouncedSearch]);

  // Fetch shop customers matching the debounced query
  const {
    data: customerData,
    isLoading: customersLoading,
    isError: customersIsError,
    error: customersError,
    refetch: refetchCustomers,
  } = useQuery({
    queryKey: ['shops', shopId, 'customers', 'search', debouncedSearch.trim()],
    queryFn: async () => {
      const res = await fetchShopCustomers(shopId, {
        limit: 20,
        search: debouncedSearch.trim() || undefined,
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data.items;
    },
    enabled: visible && !!shopId && !selectedCustomer && !pendingNewCustomer,
    staleTime: 5000,
  });

  const resetForm = () => {
    setModalMode('GIVE_CREDIT');
    setSelectedCustomer(null);
    setPendingNewCustomer(null);
    setCustomerSearch('');
    setDebouncedSearch('');
    setIsDebouncing(false);
    setAmountRupees('');
    setDescription('');
    setPaymentMethod('CASH');
    setFormError(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const translateY = React.useRef(new Animated.Value(0)).current;
  const scrollViewRef = React.useRef<any>(null);

  const scrollToField = (yOffset: number) => {
    if (isMobile) {
      setTimeout(() => {
        scrollViewRef.current?.scrollTo({ y: yOffset, animated: true });
      }, 150);
    }
  };

  // Reset translateY when modal becomes visible
  useEffect(() => {
    if (visible) {
      translateY.setValue(0);
    }
  }, [visible, translateY]);

  // Swipe-down-to-close PanResponder
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, gestureState) => {
          // Detect downward drag
          return gestureState.dy > 5 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx);
        },
        onMoveShouldSetPanResponderCapture: (_, gestureState) => {
          // Capture downward drag early before child buttons consume it
          return gestureState.dy > 5 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx);
        },
        onPanResponderMove: (_, gestureState) => {
          if (gestureState.dy > 0) {
            translateY.setValue(gestureState.dy);
          } else {
            translateY.setValue(gestureState.dy * 0.15);
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          if (gestureState.dy > 65 || gestureState.vy > 0.35) {
            // Smoothly slide down and close
            Animated.timing(translateY, {
              toValue: 700,
              duration: 220,
              useNativeDriver: true,
            }).start(() => {
              translateY.setValue(0);
              handleClose();
            });
          } else {
            // Spring back to top if swipe was canceled
            Animated.spring(translateY, {
              toValue: 0,
              bounciness: 4,
              speed: 14,
              useNativeDriver: true,
            }).start();
          }
        },
      }),
    [handleClose, translateY]
  );

  // Credit Mutation
  const creditMutation = useMutation({
    mutationFn: async () => {
      let activeCustomer = selectedCustomer;
      let activeNewCustomer = pendingNewCustomer;

      if (!activeCustomer && !activeNewCustomer) {
        throw new Error('Select the registered customer, or add a new customer only after lookup finds no Hisaab user.');
      }

      if (activeNewCustomer) {
        const trimmedName = activeNewCustomer.name?.trim() || '';
        if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 100) {
          throw new Error("Customer's name is required (between 2 and 100 characters).");
        }
      }

      const rupees = parseFloat(amountRupees);
      if (isNaN(rupees) || rupees <= 0) {
        throw new Error('Please enter a valid credit amount.');
      }
      const amountMinor = Math.round(rupees * 100);
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `quick-credit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      let payload: any = {
        amountMinor,
        currency: 'INR',
        description: description.trim() || undefined,
        idempotencyKey,
      };

      if (activeCustomer) {
        payload.shopCustomerId = activeCustomer.id;
      } else if (activeNewCustomer) {
        payload.newCustomer = {
          phone: activeNewCustomer.phone,
          name: activeNewCustomer.name!.trim(),
        };
      }

      const res = await recordCreditEntry(shopId, payload);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      const resolvedCustId =
        data.customer?.id || data.creditEntry?.shopCustomerId || selectedCustomer?.id;

      queryClient.invalidateQueries({ queryKey: queryKeys.shopDashboard(shopId) });
      queryClient.invalidateQueries({ queryKey: ['shops', shopId, 'customers'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId) });
      if (resolvedCustId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.customerDetails(shopId, resolvedCustId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId, resolvedCustId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId, resolvedCustId) });
      }
      handleClose();
      if (onSuccessNavigate && resolvedCustId) {
        onSuccessNavigate(resolvedCustId);
      }
    },
    onError: (err: any) => {
      setFormError(err.message || 'Credit entry failed.');
    },
  });

  // Payment Mutation
  const paymentMutation = useMutation({
    mutationFn: async () => {
      let activeCustomer = selectedCustomer;
      let activeNewCustomer = pendingNewCustomer;

      if (!activeCustomer && !activeNewCustomer) {
        throw new Error('Select the registered customer, or add a new customer only after lookup finds no Hisaab user.');
      }

      if (activeNewCustomer) {
        const trimmedName = activeNewCustomer.name?.trim() || '';
        if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 100) {
          throw new Error("Customer's name is required (between 2 and 100 characters).");
        }
      }

      const rupees = parseFloat(amountRupees);
      if (isNaN(rupees) || rupees <= 0) {
        throw new Error('Please enter a valid payment amount.');
      }
      const amountMinor = Math.round(rupees * 100);
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `quick-pay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      let payload: any = {
        amountMinor,
        currency: 'INR',
        paymentMethod,
        description: description.trim() || undefined,
        idempotencyKey,
      };

      if (activeCustomer) {
        payload.shopCustomerId = activeCustomer.id;
      } else if (activeNewCustomer) {
        payload.newCustomer = {
          phone: activeNewCustomer.phone,
          name: activeNewCustomer.name!.trim(),
        };
      }

      const res = await recordPayment(shopId, payload);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      const custId = data.customer?.id || selectedCustomer?.id;
      queryClient.invalidateQueries({ queryKey: queryKeys.shopDashboard(shopId) });
      queryClient.invalidateQueries({ queryKey: ['shops', shopId, 'customers'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId) });
      if (custId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.customerDetails(shopId, custId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId, custId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId, custId) });
      }
      handleClose();
      if (onSuccessNavigate && custId) {
        onSuccessNavigate(custId);
      }
    },
    onError: (err: any) => {
      setFormError(err.message || 'Payment recording failed.');
    },
  });

  const customers = customerData || [];

  // Validation state of current search term. Lookup uses only the debounced value
  // once it matches the field, so a slower response cannot replace a newer number.
  const searchTrimmed = debouncedSearch.trim();
  const rawSearchClean = getCleanDigits(customerSearch);
  const debouncedDigits = getCleanDigits(searchTrimmed);
  const phoneReady =
    !isDebouncing &&
    rawSearchClean === debouncedDigits &&
    /^[6-9]\d{9}$/.test(debouncedDigits);
  const normalizedSearchMobile = phoneReady ? normalizePhoneNumber(debouncedDigits) : null;
  const isValidMobile = phoneReady;

  const {
    data: lookupData,
    isLoading: lookupLoading,
    isFetching: lookupFetching,
    isError: lookupIsError,
    error: lookupError,
  } = useQuery({
    queryKey: ['shops', shopId, 'customers', 'lookup', normalizedSearchMobile],
    queryFn: async () => {
      const res = await lookupShopCustomerByPhone(shopId, normalizedSearchMobile!);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled:
      visible &&
      !!shopId &&
      !selectedCustomer &&
      !pendingNewCustomer &&
      !!normalizedSearchMobile,
    staleTime: 5000,
    placeholderData: undefined,
  });

  const linkCustomerMutation = useMutation({
    mutationFn: async (params: { phone: string; name: string }) => {
      const res = await addShopCustomer(shopId, {
        phone: params.phone,
        name: params.name,
      });
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (linkedCustomer) => {
      queryClient.invalidateQueries({ queryKey: ['shops', shopId, 'customers'] });
      setFormError(null);
      setSelectedCustomer(linkedCustomer);
      setCustomerSearch('');
      setDebouncedSearch('');
    },
    onError: (err: any) => {
      setFormError(err.message || 'Failed to link existing customer.');
    },
  });

  const displaySearchMobile = normalizedSearchMobile ? formatDisplayPhone(normalizedSearchMobile) : '';
  const isNewCustomerMissingName =
    !!pendingNewCustomer && (!pendingNewCustomer.name || pendingNewCustomer.name.trim().length < 2);
  const hasValidCustomerInput =
    !!selectedCustomer || (!!pendingNewCustomer && !isNewCustomerMissingName);

  // Amount parsing & validation
  const parsedAmount = parseFloat(amountRupees);
  const isValidAmount = !isNaN(parsedAmount) && parsedAmount > 0;

  // Select an existing customer
  const handleSelectCustomer = (c: ShopCustomerDTO) => {
    setSelectedCustomer(c);
    setPendingNewCustomer(null);
    setCustomerSearch(c.customerName || c.customerPhone);
    setFormError(null);
  };

  // Select "Add as a new customer"
  const handleSelectNewCustomer = () => {
    if (!normalizedSearchMobile) return;
    setPendingNewCustomer({
      phone: normalizedSearchMobile,
      displayPhone: displaySearchMobile,
      name: '',
    });
    setSelectedCustomer(null);
    setFormError(null);
  };

  // Clear customer selection
  const handleClearSelection = () => {
    setSelectedCustomer(null);
    setPendingNewCustomer(null);
    setCustomerSearch('');
    setDebouncedSearch('');
    setFormError(null);
  };

  const isSubmitting = creditMutation.isPending || paymentMutation.isPending;
  const isCredit = modalMode === 'GIVE_CREDIT';
  const activeColor = isCredit ? colors.danger : colors.success;

  const todayFormatted = useMemo(() => {
    return new Date().toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }, []);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <View
          style={[
            styles.overlay,
            {
              backgroundColor: colors.backdrop,
            },
          ]}
        >
          <TouchableWithoutFeedback onPress={handleClose}>
            <View style={StyleSheet.absoluteFill} />
          </TouchableWithoutFeedback>

          <Animated.View
            style={[
              isMobile ? styles.sheetMobile : styles.modalDesktop,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderTopLeftRadius: radius.xl,
                borderTopRightRadius: radius.xl,
                paddingBottom: isMobile ? (isKeyboardVisible ? 12 : bottomInset + 12) : 24,
                maxHeight: isMobile
                  ? (isKeyboardVisible
                      ? Math.max(height - (Platform.OS === 'ios' ? 0 : 20) - insets.top, 380)
                      : '92%')
                  : '85%',
                transform: [{ translateY }],
                ...(isMobile
                  ? {}
                  : {
                      borderRadius: radius.xl,
                      borderWidth: 1,
                      ...shadows.lg,
                    }),
              },
            ]}
          >
            {/* Top Swipe Zone (Handle + Header) */}
            <View {...panResponder.panHandlers} style={styles.swipeZone}>
              {/* Mobile Drag Handle */}
              {isMobile && (
                <View style={styles.handleContainer}>
                  <View
                    style={[
                      styles.handleBar,
                      { backgroundColor: colors.border, borderRadius: radius.full },
                    ]}
                  />
                </View>
              )}

              {/* Modal Header */}
              <View style={[styles.headerRow, { borderBottomColor: colors.border }]}>
                <View style={styles.headerLeft}>
                  <Text
                    style={[
                      styles.modalTitle,
                      { color: colors.text, fontSize: typography.sectionTitle.fontSize },
                    ]}
                  >
                    {isCredit ? t('transactions.add_credit') : t('transactions.add_debit')}
                  </Text>
                  <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
                    {todayFormatted}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={handleClose}
                  style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight }]}
                  disabled={isSubmitting}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Icon name="close" size={16} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView
              ref={scrollViewRef}
              style={styles.scrollBody}
              contentContainerStyle={[
                styles.scrollContent,
                {
                  paddingBottom: isKeyboardVisible
                    ? (isMobile ? Math.max(keyboardHeight, 260) : 60)
                    : (isMobile ? bottomInset + 16 : 24),
                },
              ]}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
            >
              {/* STEP 1: TRANSACTION TYPE SELECTOR */}
              <View
                style={[
                  styles.typeSelectorRow,
                  {
                    backgroundColor: colors.surfaceHighlight,
                    borderColor: colors.border,
                    borderRadius: radius.lg,
                  },
                ]}
              >
                <TouchableOpacity
                  style={[
                    styles.typeBtn,
                    isCredit && [
                      styles.typeBtnActive,
                      {
                        backgroundColor: colors.dangerLight,
                        borderColor: isDark ? colors.border : '#FBD5DA',
                        borderRadius: radius.md,
                      },
                    ],
                  ]}
                  onPress={() => {
                    setModalMode('GIVE_CREDIT');
                    setFormError(null);
                  }}
                  disabled={isSubmitting}
                  activeOpacity={0.8}
                >
                  <Icon
                    name="credit"
                    size={16}
                    color={isCredit ? colors.danger : colors.textSecondary}
                    style={{ marginRight: 6 }}
                  />
                  <Text
                    style={[
                      styles.typeBtnText,
                      {
                        color: isCredit ? colors.danger : colors.textSecondary,
                        fontWeight: isCredit ? '700' : '500',
                      },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {t('transactions.add_credit')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.typeBtn,
                    !isCredit && [
                      styles.typeBtnActive,
                      {
                        backgroundColor: colors.successLight,
                        borderColor: isDark ? colors.border : '#C7F3E1',
                        borderRadius: radius.md,
                      },
                    ],
                  ]}
                  onPress={() => {
                    setModalMode('COLLECT_PAYMENT');
                    setFormError(null);
                  }}
                  disabled={isSubmitting}
                  activeOpacity={0.8}
                >
                  <Icon
                    name="payment"
                    size={16}
                    color={!isCredit ? colors.success : colors.textSecondary}
                    style={{ marginRight: 6 }}
                  />
                  <Text
                    style={[
                      styles.typeBtnText,
                      {
                        color: !isCredit ? colors.success : colors.textSecondary,
                        fontWeight: !isCredit ? '700' : '500',
                      },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {t('transactions.add_debit')}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Form Error Banner */}
              {formError ? (
                <AlertBanner
                  variant="error"
                  message={formError}
                  onClose={() => setFormError(null)}
                  style={{ marginBottom: spacing[12] }}
                />
              ) : null}

              {/* STEP 2: CUSTOMER SELECTION */}
              <View style={styles.sectionGroup}>
                <View style={styles.labelRow}>
                  <Text style={[styles.sectionLabel, { color: colors.text }]}>
                    1. Customer Account <Text style={{ color: colors.primary }}>*</Text>
                  </Text>
                </View>

                {/* State A: Existing Customer Selected */}
                {selectedCustomer ? (
                  <View
                    style={[
                      styles.selectedCustomerCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        borderRadius: radius.lg,
                        ...shadows.sm,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.avatarCircle,
                        {
                          backgroundColor:
                            (selectedCustomer.outstandingBalanceRupees || 0) > 0
                              ? (isDark ? '#3D151A' : '#FFF0F2')
                              : (isDark ? '#0F3025' : '#E8F8F1'),
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.avatarText,
                          {
                            color:
                              (selectedCustomer.outstandingBalanceRupees || 0) > 0
                                ? colors.danger
                                : colors.success,
                          },
                        ]}
                      >
                        {getInitials(selectedCustomer.customerName)}
                      </Text>
                    </View>

                    <View style={styles.customerMeta}>
                      <Text
                        style={[
                          styles.selectedCustName,
                          { color: colors.text, fontSize: typography.cardTitle.fontSize },
                        ]}
                        numberOfLines={1}
                      >
                        {selectedCustomer.customerName}
                      </Text>
                      <View style={styles.phoneRow}>
                        <Icon name="phone" size={11} color={colors.textSecondary} style={{ marginRight: 4 }} />
                        <Text style={[styles.selectedCustPhone, { color: colors.textSecondary }]}>
                          {selectedCustomer.displayPhone || selectedCustomer.customerPhone}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.customerDueCol}>
                      <Text
                        style={[
                          styles.dueAmount,
                          {
                            color:
                              (selectedCustomer.outstandingBalanceRupees || 0) > 0
                                ? colors.danger
                                : colors.success,
                          },
                        ]}
                      >
                        ₹{(Math.abs(selectedCustomer.outstandingBalanceRupees || 0)).toFixed(2)}
                      </Text>
                      <Badge
                        label={
                          (selectedCustomer.outstandingBalanceRupees || 0) > 0
                            ? "You'll Get"
                            : 'Settled'
                        }
                        variant={
                          (selectedCustomer.outstandingBalanceRupees || 0) > 0 ? 'danger' : 'success'
                        }
                        type="subtle"
                        size="sm"
                      />
                    </View>

                    <TouchableOpacity
                      style={[styles.changeBtn, { borderColor: colors.border }]}
                      onPress={handleClearSelection}
                      disabled={isSubmitting}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.changeBtnText, { color: colors.primary }]}>Change</Text>
                    </TouchableOpacity>
                  </View>
                ) : pendingNewCustomer ? (
                  /* State B: New Provisional Customer Selected */
                  <View
                    style={[
                      styles.selectedNewCustCard,
                      {
                        backgroundColor: colors.surfaceHighlight,
                        borderColor: colors.primary,
                        borderRadius: radius.lg,
                      },
                    ]}
                  >
                    <View style={styles.newCustHeader}>
                      <Badge label="New Customer" variant="primary" type="solid" size="sm" icon="plus" />
                      <TouchableOpacity
                        style={[styles.changeBtn, { borderColor: colors.border }]}
                        onPress={handleClearSelection}
                        disabled={isSubmitting}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.changeBtnText, { color: colors.primary }]}>Change</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.phoneRow}>
                      <Icon name="phone" size={13} color={colors.textSecondary} style={{ marginRight: 4 }} />
                      <Text style={[styles.newCustPhoneText, { color: colors.text }]}>
                        {pendingNewCustomer.displayPhone}
                      </Text>
                    </View>

                    <Text style={[styles.inputSubLabel, { color: colors.text, marginTop: 8 }]}>
                      Customer Name <Text style={{ color: colors.primary }}>*</Text>
                    </Text>
                    <TextInput
                      style={[
                        styles.newCustNameInput,
                        {
                          backgroundColor: colors.surface,
                          borderColor: isNewCustomerMissingName ? colors.danger : colors.border,
                          color: colors.text,
                          borderRadius: radius.md,
                        },
                      ]}
                      placeholder="Enter customer name (required)"
                      placeholderTextColor={colors.placeholder}
                      value={pendingNewCustomer.name}
                      onFocus={() => scrollToField(120)}
                      onChangeText={(name) => {
                        setFormError(null);
                        setPendingNewCustomer((prev) => (prev ? { ...prev, name } : null));
                      }}
                      editable={!isSubmitting}
                      autoFocus
                    />
                    <Text style={[styles.provisionalNote, { color: colors.textSecondary }]}>
                      Provisional customer record will be saved and linked to this mobile number.
                    </Text>
                  </View>
                ) : (
                  /* State C: Search Input & Autocomplete Dropdown */
                  <View>
                    <View
                      style={[
                        styles.searchFieldBox,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                          borderRadius: radius.md,
                        },
                      ]}
                    >
                      <Icon
                        name="search"
                        size={18}
                        color={colors.textSecondary}
                        style={{ marginRight: 8 }}
                      />
                      <TextInput
                        style={[
                          styles.customerSearchInput,
                          { color: colors.text, fontSize: typography.body.fontSize },
                        ]}
                        placeholder="Search by name or 10-digit mobile number..."
                        placeholderTextColor={colors.placeholder}
                        value={customerSearch}
                        onChangeText={(value) => {
                          const digits = value.replace(/\D/g, '');
                          const hasLetters = /[A-Za-z]/.test(value);
                          if (!hasLetters && digits.length > 0) {
                            let national = digits;
                            if (national.length > 10 && national.startsWith('91')) national = national.slice(national.length - 10);
                            if (national.length > 10 && national.startsWith('0')) national = national.slice(1);
                            setCustomerSearch(national.slice(0, 10));
                            return;
                          }
                          setCustomerSearch(value);
                        }}
                        maxLength={/[A-Za-z]/.test(customerSearch) ? 80 : 10}
                        keyboardType={/[A-Za-z]/.test(customerSearch) ? 'default' : 'phone-pad'}
                        onFocus={() => scrollToField(40)}
                        editable={!isSubmitting}
                        autoCapitalize="none"
                      />
                      {customerSearch.length > 0 && (
                        <TouchableOpacity
                          onPress={() => setCustomerSearch('')}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          style={{ padding: 4 }}
                        >
                          <Icon name="close" size={16} color={colors.textSecondary} />
                        </TouchableOpacity>
                      )}
                    </View>

                    {/* Search Status & Results */}
                    {isDebouncing || customersLoading ? (
                      <View style={styles.searchingRow}>
                        <ActivityIndicator size="small" color={colors.primary} />
                        <Text style={[styles.searchingText, { color: colors.textSecondary }]}>
                          Searching customers...
                        </Text>
                      </View>
                    ) : customersIsError ? (
                      <View
                        style={[
                          styles.searchErrorBox,
                          { backgroundColor: colors.dangerLight, borderColor: colors.danger },
                        ]}
                      >
                        <Text style={[styles.searchErrorText, { color: colors.danger }]}>
                          {customersError?.message || 'Failed to search customers.'}
                        </Text>
                        <TouchableOpacity
                          style={[styles.retryBtn, { borderColor: colors.danger }]}
                          onPress={() => refetchCustomers()}
                        >
                          <Text style={[styles.retryBtnText, { color: colors.danger }]}>Retry</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View>
                        {/* Matching customers list */}
                        {customers.length > 0 && (
                          <View
                            style={[
                              styles.customerDropdown,
                              {
                                backgroundColor: colors.surface,
                                borderColor: colors.border,
                                borderRadius: radius.md,
                                ...shadows.md,
                              },
                            ]}
                          >
                            {customers.slice(0, 5).map((c, idx) => {
                              const isLast = idx === Math.min(customers.length, 5) - 1;
                              const hasDue = (c.outstandingBalanceRupees || 0) > 0;
                              return (
                                <TouchableOpacity
                                  key={c.id}
                                  style={[
                                    styles.customerItem,
                                    {
                                      borderBottomColor: colors.divider,
                                      borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
                                    },
                                  ]}
                                  onPress={() => handleSelectCustomer(c)}
                                  activeOpacity={0.7}
                                >
                                  <View
                                    style={[
                                      styles.dropdownAvatar,
                                      {
                                        backgroundColor: hasDue
                                          ? (isDark ? '#3D151A' : '#FFF0F2')
                                          : (isDark ? '#0F3025' : '#E8F8F1'),
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.dropdownAvatarText,
                                        { color: hasDue ? colors.danger : colors.success },
                                      ]}
                                    >
                                      {getInitials(c.customerName)}
                                    </Text>
                                  </View>

                                  <View style={styles.customerItemMeta}>
                                    <Text style={[styles.customerItemName, { color: colors.text }]}>
                                      {c.customerName}
                                    </Text>
                                    <Text
                                      style={[styles.customerItemPhone, { color: colors.textSecondary }]}
                                    >
                                      {c.displayPhone || c.customerPhone}
                                    </Text>
                                  </View>

                                  <View style={{ alignItems: 'flex-end' }}>
                                    <Text
                                      style={[
                                        styles.customerItemDue,
                                        { color: hasDue ? colors.danger : colors.success },
                                      ]}
                                    >
                                      ₹{(Math.abs(c.outstandingBalanceRupees || 0)).toFixed(2)}
                                    </Text>
                                    <Text
                                      style={[
                                        styles.customerItemDueLabel,
                                        { color: colors.textSecondary },
                                      ]}
                                    >
                                      {hasDue ? 'Due' : 'Settled'}
                                    </Text>
                                  </View>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        )}

                        {/* Add New Customer Action */}
                        {(phoneReady || customers.length === 0) &&
                          (customerSearch.trim().length > 0 || searchTrimmed.length > 0) && (
                            <View style={styles.noMatchContainer}>
                              {isValidMobile && (lookupLoading || lookupFetching) ? (
                                <View style={styles.searchingRow}>
                                  <ActivityIndicator size="small" color={colors.primary} />
                                  <Text style={[styles.searchingText, { color: colors.textSecondary }]}>
                                    Searching Hisaab for this mobile number...
                                  </Text>
                                </View>
                              ) : isValidMobile && lookupIsError ? (
                                <AlertBanner
                                  variant="warning"
                                  message={(lookupError as Error)?.message || 'Customer search failed. Check the connection and try again.'}
                                />
                              ) : isValidMobile && lookupData?.status === 'ALREADY_LINKED' && lookupData.shopCustomer ? (
                                <TouchableOpacity
                                  style={[
                                    styles.addNewCustomerOption,
                                    {
                                      backgroundColor: isDark ? '#0F3025' : '#E8F8F1',
                                      borderColor: colors.success,
                                      borderRadius: radius.lg,
                                    },
                                  ]}
                                  onPress={() => handleSelectCustomer(lookupData.shopCustomer!)}
                                  activeOpacity={0.8}
                                >
                                  <View style={{ flex: 1 }}>
                                    <Text style={[styles.addNewCustomerTitle, { color: colors.text }]}>
                                      {lookupData.shopCustomer.customerName}
                                    </Text>
                                    <Text style={[styles.addNewCustomerSubtitle, { color: colors.textSecondary }]}>
                                      {lookupData.displayPhone} • Already linked to this shop
                                    </Text>
                                  </View>
                                  <Badge label="Linked" variant="success" type="subtle" size="sm" />
                                </TouchableOpacity>
                              ) : isValidMobile && lookupData?.status === 'REGISTERED_UNLINKED' && lookupData.customer ? (
                                <TouchableOpacity
                                  style={[
                                    styles.addNewCustomerOption,
                                    {
                                      backgroundColor: isDark ? '#0F2537' : '#EFF6FF',
                                      borderColor: colors.primary,
                                      borderRadius: radius.lg,
                                    },
                                  ]}
                                  onPress={() =>
                                    linkCustomerMutation.mutate({
                                      phone: lookupData.normalizedPhone,
                                      name: lookupData.customer!.name,
                                    })
                                  }
                                  disabled={linkCustomerMutation.isPending}
                                  activeOpacity={0.8}
                                >
                                  <View
                                    style={[
                                      styles.addNewIconWrap,
                                      { backgroundColor: colors.primary },
                                    ]}
                                  >
                                    {linkCustomerMutation.isPending ? (
                                      <ActivityIndicator size="small" color="#FFFFFF" />
                                    ) : (
                                      <Icon name="check" size={16} color="#FFFFFF" />
                                    )}
                                  </View>
                                  <View style={{ flex: 1 }}>
                                    <Text style={[styles.addNewCustomerTitle, { color: colors.text }]}>
                                      {lookupData.customer.name}
                                    </Text>
                                    <Text
                                      style={[
                                        styles.addNewCustomerSubtitle,
                                        { color: colors.textSecondary },
                                      ]}
                                    >
                                      {lookupData.displayPhone} • Existing Hisaab User (Tap to link)
                                    </Text>
                                  </View>
                                  <Badge label="Hisaab User" variant="primary" type="subtle" size="sm" />
                                </TouchableOpacity>
                              ) : isValidMobile && lookupData?.status === 'INCOMPATIBLE_ROLE' ? (
                                <AlertBanner
                                  variant="warning"
                                  message={
                                    lookupData.message ||
                                    'This mobile number is registered with a non-customer account and cannot be linked as a customer.'
                                  }
                                />
                              ) : isValidMobile && lookupData?.status === 'NOT_FOUND' ? (
                                <TouchableOpacity
                                  style={[
                                    styles.addNewCustomerOption,
                                    {
                                      backgroundColor: isDark ? '#2B1417' : '#FFF5F6',
                                      borderColor: colors.primary,
                                      borderRadius: radius.lg,
                                    },
                                  ]}
                                  onPress={handleSelectNewCustomer}
                                  activeOpacity={0.8}
                                >
                                  <View
                                    style={[
                                      styles.addNewIconWrap,
                                      { backgroundColor: colors.primary },
                                    ]}
                                  >
                                    <Icon name="plus" size={16} color="#FFFFFF" />
                                  </View>
                                  <View style={{ flex: 1 }}>
                                    <Text style={[styles.addNewCustomerTitle, { color: colors.text }]}>
                                      Add{' '}
                                      <Text style={{ color: colors.primary, fontWeight: '700' }}>
                                        {displaySearchMobile || rawSearchClean || customerSearch.trim()}
                                      </Text>{' '}
                                      as a new customer
                                    </Text>
                                    <Text
                                      style={[
                                        styles.addNewCustomerSubtitle,
                                        { color: colors.textSecondary },
                                      ]}
                                    >
                                      No registered Hisaab user for this number. You can add them as a new customer.
                                    </Text>
                                  </View>
                                </TouchableOpacity>
                              ) : rawSearchClean.length > 0 && rawSearchClean.length < 10 ? (
                                <Text
                                  style={[styles.searchHintText, { color: colors.textSecondary }]}
                                >
                                  Enter the remaining digits. Search runs after a valid 10-digit mobile number.
                                </Text>
                              ) : (
                                <Text
                                  style={[styles.noCustomersText, { color: colors.textSecondary }]}
                                >
                                  No matching customers found.
                                </Text>
                              )}
                            </View>
                          )}
                      </View>
                    )}
                  </View>
                )}
              </View>

              {/* STEP 3: AMOUNT ENTRY */}
              <View style={styles.sectionGroup}>
                <Text style={[styles.sectionLabel, { color: colors.text }]}>
                  2. Amount <Text style={{ color: colors.primary }}>*</Text>
                </Text>
                <View
                  style={[
                    styles.amountInputContainer,
                    {
                      backgroundColor: colors.surface,
                      borderColor: isValidAmount ? activeColor : colors.border,
                      borderRadius: radius.lg,
                      borderWidth: 1.5,
                      ...shadows.sm,
                    },
                  ]}
                >
                  <Text style={[styles.amountRupeePrefix, { color: activeColor }]}>₹</Text>
                  <TextInput
                    style={[styles.amountInput, { color: colors.text }]}
                    placeholder="0.00"
                    placeholderTextColor={colors.placeholder}
                    keyboardType="decimal-pad"
                    value={amountRupees}
                    onChangeText={(val) => {
                      setFormError(null);
                      // Allow digits and up to one decimal point
                      if (/^\d*\.?\d{0,2}$/.test(val)) {
                        setAmountRupees(val);
                      }
                    }}
                    editable={!isSubmitting}
                    onFocus={() => scrollToField(200)}
                  />
                </View>
              </View>

              {/* STEP 4: ADDITIONAL DETAILS (Method & Notes) */}
              <View style={styles.sectionGroup}>
                {isCredit ? (
                  <>
                    <Text style={[styles.sectionLabel, { color: colors.text }]}>
                      3. Item Note / Bill Details (Optional)
                    </Text>
                    <TextInput
                      style={[
                        styles.textInputStandard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                          color: colors.text,
                          borderRadius: radius.md,
                        },
                      ]}
                      placeholder="e.g. Groceries, 5kg Rice, Invoice #102"
                      placeholderTextColor={colors.placeholder}
                      value={description}
                      onChangeText={setDescription}
                      onFocus={() => scrollToField(340)}
                      editable={!isSubmitting}
                      maxLength={200}
                    />
                  </>
                ) : (
                  <>
                    <Text style={[styles.sectionLabel, { color: colors.text }]}>
                      3. Payment Method
                    </Text>
                    <View
                      style={[
                        styles.paymentMethodSelector,
                        {
                          backgroundColor: colors.surfaceHighlight,
                          borderColor: colors.border,
                          borderRadius: radius.md,
                        },
                      ]}
                    >
                      {(['CASH', 'UPI', 'BANK_TRANSFER'] as const).map((method) => {
                        const isSelected = paymentMethod === method;
                        return (
                          <TouchableOpacity
                            key={method}
                            style={[
                              styles.methodBtn,
                              isSelected && [
                                styles.methodBtnActive,
                                {
                                  backgroundColor: colors.surface,
                                  borderColor: colors.success,
                                  ...shadows.sm,
                                },
                              ],
                              { borderRadius: radius.sm },
                            ]}
                            onPress={() => setPaymentMethod(method)}
                            disabled={isSubmitting}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.methodBtnText,
                                {
                                  color: isSelected ? colors.success : colors.textSecondary,
                                  fontWeight: isSelected ? '700' : '500',
                                },
                              ]}
                            >
                              {method === 'BANK_TRANSFER' ? 'BANK' : method}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    <Text style={[styles.sectionLabel, { color: colors.text, marginTop: 12 }]}>
                      4. Note / Reference (Optional)
                    </Text>
                    <TextInput
                      style={[
                        styles.textInputStandard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                          color: colors.text,
                          borderRadius: radius.md,
                        },
                      ]}
                      placeholder="e.g. Handed cash, GPay Ref #9872"
                      placeholderTextColor={colors.placeholder}
                      value={description}
                      onChangeText={setDescription}
                      onFocus={() => scrollToField(360)}
                      editable={!isSubmitting}
                      maxLength={200}
                    />
                  </>
                )}
              </View>

              {/* STEP 5: TRANSACTION CONFIRMATION SUMMARY & SUBMISSION */}
              {hasValidCustomerInput && isValidAmount && (
                <View
                  style={[
                    styles.summaryBanner,
                    {
                      backgroundColor: isCredit
                        ? (isDark ? '#2B1417' : '#FFF5F6')
                        : (isDark ? '#0D261E' : '#F0FDF8'),
                      borderColor: isCredit ? colors.danger : colors.success,
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <Icon
                    name={isCredit ? 'credit' : 'payment'}
                    size={16}
                    color={activeColor}
                    style={{ marginRight: 8 }}
                  />
                  <Text style={[styles.summaryText, { color: colors.text }]}>
                    {isCredit ? 'Giving ' : 'Receiving '}
                    <Text style={{ fontWeight: '800', color: activeColor }}>
                      ₹{parsedAmount.toFixed(2)}
                    </Text>
                    {isCredit ? ' credit to ' : ' payment from '}
                    <Text style={{ fontWeight: '700' }}>
                      {selectedCustomer?.customerName ||
                        pendingNewCustomer?.name ||
                        displaySearchMobile ||
                        'Customer'}
                    </Text>
                    {!isCredit ? ` via ${paymentMethod}` : ''}
                  </Text>
                </View>
              )}

              <View style={styles.actionButtonsRow}>
                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    {
                      backgroundColor: activeColor,
                      borderRadius: radius.md,
                      ...shadows.sm,
                    },
                    (!amountRupees || !hasValidCustomerInput || isSubmitting) &&
                      styles.submitBtnDisabled,
                  ]}
                  onPress={() => {
                    if (isNewCustomerMissingName) {
                      setFormError("Customer's name is required (between 2 and 100 characters).");
                      return;
                    }
                    if (isCredit) {
                      creditMutation.mutate();
                    } else {
                      paymentMutation.mutate();
                    }
                  }}
                  disabled={!amountRupees || !hasValidCustomerInput || isSubmitting}
                  activeOpacity={0.85}
                >
                  {isSubmitting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <View style={styles.submitContentRow}>
                      <Icon
                        name={isCredit ? 'credit' : 'payment'}
                        size={18}
                        color="#FFFFFF"
                        style={{ marginRight: 8 }}
                      />
                      <Text style={styles.submitBtnText}>
                        {isCredit ? t('transactions.confirm_credit') : t('transactions.confirm_debit')}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  swipeZone: {
    width: '100%',
  },
  keyboardView: {
    flex: 1,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheetMobile: {
    width: '100%',
    maxHeight: '92%',
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  modalDesktop: {
    width: '100%',
    maxWidth: 540,
    maxHeight: '85%',
    paddingHorizontal: 24,
    paddingBottom: 24,
    alignSelf: 'center',
    marginBottom: 'auto',
    marginTop: 'auto',
  },
  handleContainer: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 14,
  },
  handleBar: {
    width: 48,
    height: 5,
    opacity: 0.7,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 12,
  },
  headerLeft: {
    flex: 1,
  },
  modalTitle: {
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    flexShrink: 1,
  },
  scrollContent: {
    paddingBottom: 20,
  },
  // Type selector
  typeSelectorRow: {
    flexDirection: 'row',
    padding: 3,
    borderWidth: 1,
    marginBottom: 16,
    gap: 4,
  },
  typeBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  typeBtnActive: {
    borderWidth: 1,
  },
  typeBtnText: {
    fontSize: 13,
  },
  // Error banner
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  // Sections
  sectionGroup: {
    marginBottom: 16,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
    marginBottom: 6,
  },
  inputSubLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  // Selected Customer Card
  selectedCustomerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '700',
  },
  customerMeta: {
    flex: 1,
  },
  selectedCustName: {
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  selectedCustPhone: {
    fontSize: 12,
  },
  customerDueCol: {
    alignItems: 'flex-end',
    marginRight: 10,
    gap: 2,
  },
  dueAmount: {
    fontSize: 13,
    fontWeight: '700',
  },
  changeBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  changeBtnText: {
    fontSize: 11,
    fontWeight: '600',
  },
  // Selected New Customer Card
  selectedNewCustCard: {
    padding: 14,
    borderWidth: 1.5,
  },
  newCustHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  newCustPhoneText: {
    fontSize: 13,
    fontWeight: '700',
  },
  newCustNameInput: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginTop: 4,
  },
  provisionalNote: {
    fontSize: 11,
    marginTop: 6,
    lineHeight: 15,
  },
  // Search Field
  searchFieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  customerSearchInput: {
    flex: 1,
    padding: 0,
  },
  searchingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  searchingText: {
    fontSize: 12,
  },
  searchErrorBox: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  searchErrorText: {
    fontSize: 12,
    flex: 1,
  },
  retryBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: '600',
  },
  // Dropdown list
  customerDropdown: {
    borderWidth: 1,
    marginTop: 6,
    overflow: 'hidden',
  },
  customerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dropdownAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  dropdownAvatarText: {
    fontSize: 12,
    fontWeight: '700',
  },
  customerItemMeta: {
    flex: 1,
  },
  customerItemName: {
    fontSize: 13,
    fontWeight: '700',
  },
  customerItemPhone: {
    fontSize: 11,
    marginTop: 1,
  },
  customerItemDue: {
    fontSize: 13,
    fontWeight: '700',
  },
  customerItemDueLabel: {
    fontSize: 10,
  },
  // Add new customer action
  noMatchContainer: {
    marginTop: 8,
  },
  addNewCustomerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1.5,
    gap: 12,
  },
  addNewIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addNewCustomerTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  addNewCustomerSubtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  searchHintText: {
    fontSize: 12,
    paddingVertical: 8,
  },
  noCustomersText: {
    fontSize: 12,
    paddingVertical: 8,
  },
  // Amount Entry
  amountInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  amountRupeePrefix: {
    fontSize: 26,
    fontWeight: '700',
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    padding: 0,
  },
  // Details & Notes
  textInputStandard: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  paymentMethodSelector: {
    flexDirection: 'row',
    padding: 3,
    borderWidth: 1,
    gap: 4,
  },
  methodBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  methodBtnActive: {
    borderWidth: 1,
  },
  methodBtnText: {
    fontSize: 12,
  },
  // Summary & Actions
  summaryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  summaryText: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  actionButtonsRow: {
    width: '100%',
    marginTop: 4,
  },
  submitBtn: {
    width: '100%',
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.5,
  },
  submitContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
