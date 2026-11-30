import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useKeyboard } from '../hooks/useKeyboard';
import { queryKeys } from '../query/queryKeys';
import { updateCreditEntry, updatePayment } from '../api/client';
import { Icon } from './primitives/Icon';
import { Badge } from './primitives/Badge';
import { Button } from './primitives/Button';
import { DatePicker } from './primitives/DatePicker';

export interface EditableTransaction {
  id: string;
  type: 'CREDIT' | 'PAYMENT';
  amountMinor: number;
  date: string;
  desc?: string;
  customerName?: string;
  customerPhone?: string;
  paymentMethod?: string;
  paymentReference?: string;
  version?: number;
}

interface EditTransactionModalProps {
  visible: boolean;
  shopId: string;
  transaction: EditableTransaction | null;
  onClose: () => void;
  onSuccess?: () => void;
}

const PAYMENT_METHODS = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE'];

export function EditTransactionModal({
  visible,
  shopId,
  transaction,
  onClose,
  onSuccess,
}: EditTransactionModalProps) {
  const queryClient = useQueryClient();
  const { colors, isDark, radius, typography, spacing, shadows } = useTheme();
  const { isDesktop, isTablet, isMobile, insets, height } = useResponsive();
  const { isKeyboardVisible, keyboardHeight } = useKeyboard();

  const [step, setStep] = useState<'FORM' | 'CONFIRM'>('FORM');
  const [amountRupees, setAmountRupees] = useState('');
  const [description, setDescription] = useState('');
  const [dateStr, setDateStr] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paymentReference, setPaymentReference] = useState('');
  const [editReason, setEditReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (transaction) {
      setStep('FORM');
      setAmountRupees((transaction.amountMinor / 100).toString());
      setDescription(transaction.desc || '');
      setDateStr(
        transaction.date
          ? new Date(transaction.date).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10)
      );
      setPaymentMethod(transaction.paymentMethod || 'CASH');
      setPaymentReference(transaction.paymentReference || '');
      setEditReason('');
      setFormError(null);
    }
  }, [transaction]);

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!transaction) throw new Error('No transaction selected for editing.');

      const rupees = parseFloat(amountRupees);
      if (isNaN(rupees) || rupees <= 0) {
        throw new Error('Please enter a valid amount greater than zero.');
      }
      const amountMinor = Math.round(rupees * 100);

      const parsedDate = dateStr.trim() ? new Date(dateStr.trim()) : undefined;
      if (parsedDate && isNaN(parsedDate.getTime())) {
        throw new Error('Please enter a valid transaction date in YYYY-MM-DD format.');
      }

      if (transaction.type === 'CREDIT') {
        const res = await updateCreditEntry(shopId, transaction.id, {
          amountMinor,
          description: description.trim(),
          effectiveDate: parsedDate?.toISOString(),
          reason: editReason.trim() || undefined,
          expectedVersion: transaction.version,
        });
        if (!res.success) throw new Error(res.error.message);
        return res.data;
      } else {
        const res = await updatePayment(shopId, transaction.id, {
          amountMinor,
          paymentMethod,
          paymentReference: paymentReference.trim() || undefined,
          paymentDate: parsedDate?.toISOString(),
          reason: editReason.trim() || undefined,
          expectedVersion: transaction.version,
        });
        if (!res.success) throw new Error(res.error.message);
        return res.data;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.credits(shopId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments(shopId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.shopDashboard(shopId) });
      queryClient.invalidateQueries({ queryKey: ['shops', shopId, 'customers'] });
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      setFormError(err.message || 'Failed to update transaction.');
      setStep('FORM');
    },
  });

  if (!transaction) return null;

  const isCredit = transaction.type === 'CREDIT';
  const originalMinor = transaction.amountMinor;
  const newRupees = parseFloat(amountRupees);
  const newMinor = !isNaN(newRupees) && newRupees > 0 ? Math.round(newRupees * 100) : originalMinor;
  const isAmountChanged = newMinor !== originalMinor;
  const diffMinor = newMinor - originalMinor;
  const diffRupees = diffMinor / 100;

  const handleProceed = () => {
    setFormError(null);

    const rupees = parseFloat(amountRupees);
    if (isNaN(rupees) || rupees <= 0) {
      setFormError('Please enter a valid amount greater than zero.');
      return;
    }

    if (dateStr.trim()) {
      const d = new Date(dateStr.trim());
      if (isNaN(d.getTime())) {
        setFormError('Please enter a valid date in YYYY-MM-DD format.');
        return;
      }
    }

    if (isAmountChanged) {
      setStep('CONFIRM');
    } else {
      editMutation.mutate();
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[
          styles.modalOverlay,
          {
            justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center',
            paddingTop: isKeyboardVisible && isMobile ? insets.top + 20 : 16,
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.modalCard,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.border,
              borderRadius: radius.xl,
              ...shadows.lg,
              maxWidth: isDesktop || isTablet ? 540 : '100%',
              maxHeight: isKeyboardVisible && isMobile
                ? Math.max(height - keyboardHeight - insets.top - 32, 280)
                : '92%',
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.headerRow, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <View style={styles.titleRow}>
                <View
                  style={[
                    styles.headerIconBadge,
                    {
                      backgroundColor: isCredit
                        ? isDark
                          ? '#3D151A'
                          : '#FFF0F2'
                        : isDark
                        ? '#0E3326'
                        : '#E8F8F1',
                    },
                  ]}
                >
                  <Icon
                    name="edit"
                    size={16}
                    color={isCredit ? colors.danger : colors.success}
                  />
                </View>
                <Text style={[styles.title, { color: colors.text }]}>Edit Transaction</Text>
              </View>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Modify previously recorded entry details
              </Text>
            </View>

            <TouchableOpacity
              onPress={onClose}
              disabled={editMutation.isPending}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
              activeOpacity={0.7}
            >
              <Icon name="close" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Error Banner */}
          {formError && (
            <View
              style={[
                styles.errorBox,
                {
                  backgroundColor: isDark ? '#3D151A' : '#FFF0F2',
                  borderColor: isDark ? '#6B1B24' : '#FCD4D9',
                  borderRadius: radius.md,
                },
              ]}
            >
              <Icon name="alert" size={16} color={colors.danger} style={{ marginRight: 8 }} />
              <Text style={[styles.errorText, { color: colors.danger }]}>{formError}</Text>
            </View>
          )}

          <ScrollView
            style={[
              styles.scrollArea,
              isKeyboardVisible && isMobile
                ? { maxHeight: Math.max(height - keyboardHeight - insets.top - 120, 180) }
                : undefined,
            ]}
            contentContainerStyle={{ paddingVertical: spacing.sm, paddingBottom: isKeyboardVisible ? 24 : 12 }}
            keyboardShouldPersistTaps="handled"
          >
            {step === 'FORM' ? (
              <>
                {/* Transaction Type (Read-only) */}
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Transaction Type (Immutable)
                  </Text>
                  <View
                    style={[
                      styles.typeBadge,
                      {
                        backgroundColor: isCredit
                          ? isDark
                            ? '#3D151A'
                            : '#FFF0F2'
                          : isDark
                          ? '#0E3326'
                          : '#E8F8F1',
                        borderColor: isCredit ? colors.danger : colors.success,
                        borderRadius: radius.md,
                      },
                    ]}
                  >
                    <Icon
                      name={isCredit ? 'credit' : 'payment'}
                      size={15}
                      color={isCredit ? colors.danger : colors.success}
                      style={{ marginRight: 6 }}
                    />
                    <Text
                      style={[
                        styles.typeBadgeText,
                        { color: isCredit ? colors.danger : colors.success },
                      ]}
                    >
                      {isCredit ? 'Credit Given' : 'Debit Received'}
                    </Text>
                  </View>
                </View>

                {/* Customer Information (Read-only) */}
                {(transaction.customerName || transaction.customerPhone) && (
                  <View style={styles.fieldGroup}>
                    <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                      Customer
                    </Text>
                    <View
                      style={[
                        styles.readOnlyBox,
                        {
                          backgroundColor: colors.surfaceHighlight,
                          borderColor: colors.border,
                          borderRadius: radius.md,
                        },
                      ]}
                    >
                      <View style={styles.customerAvatarSmall}>
                        <Text style={[styles.customerAvatarTextSmall, { color: colors.primary }]}>
                          {(transaction.customerName || 'C').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.customerNameText, { color: colors.text }]}>
                          {transaction.customerName || 'Customer'}
                        </Text>
                        {transaction.customerPhone ? (
                          <Text style={[styles.customerPhoneText, { color: colors.textSecondary }]}>
                            {transaction.customerPhone}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  </View>
                )}

                {/* Amount Field */}
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Amount (₹) *
                  </Text>
                  <View
                    style={[
                      styles.amountInputRow,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        borderRadius: radius.md,
                      },
                    ]}
                  >
                    <Text style={[styles.rupeePrefix, { color: colors.text }]}>₹</Text>
                    <TextInput
                      style={[styles.amountInput, { color: colors.text }]}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor={colors.placeholder}
                      value={amountRupees}
                      onChangeText={setAmountRupees}
                      editable={!editMutation.isPending}
                    />
                  </View>
                </View>

                {/* Transaction Date Field */}
                <View style={styles.fieldGroup}>
                  <DatePicker
                    label="Transaction Date"
                    value={dateStr}
                    onChange={setDateStr}
                    disabled={editMutation.isPending}
                    required
                  />
                </View>

                {/* Conditional fields based on type */}
                {isCredit ? (
                  <View style={styles.fieldGroup}>
                    <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                      Item Note / Description (Optional)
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
                      placeholder="e.g. 5kg Rice, Groceries, Bill #104"
                      placeholderTextColor={colors.placeholder}
                      value={description}
                      onChangeText={setDescription}
                      editable={!editMutation.isPending}
                    />
                  </View>
                ) : (
                  <>
                    <View style={styles.fieldGroup}>
                      <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                        Payment Mode
                      </Text>
                      <View style={styles.methodRow}>
                        {PAYMENT_METHODS.map((m) => {
                          const active = paymentMethod === m;
                          return (
                            <TouchableOpacity
                              key={m}
                              style={[
                                styles.methodChip,
                                {
                                  backgroundColor: active ? colors.primary : colors.surfaceHighlight,
                                  borderColor: active ? colors.primary : colors.border,
                                  borderRadius: radius.md,
                                },
                              ]}
                              onPress={() => setPaymentMethod(m)}
                              disabled={editMutation.isPending}
                              activeOpacity={0.8}
                            >
                              <Text
                                style={[
                                  styles.methodChipText,
                                  { color: active ? '#FFFFFF' : colors.textSecondary },
                                ]}
                              >
                                {m}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>

                    <View style={styles.fieldGroup}>
                      <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                        Payment Reference / Note (Optional)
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
                        placeholder="e.g. UPI Ref #, Cheque #, Cash received"
                        placeholderTextColor={colors.placeholder}
                        value={paymentReference}
                        onChangeText={setPaymentReference}
                        editable={!editMutation.isPending}
                      />
                    </View>
                  </>
                )}

                {/* Edit Reason Field for Audit Log */}
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Reason for Edit (Optional audit remark)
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
                    placeholder="e.g. Corrected typo in total amount"
                    placeholderTextColor={colors.placeholder}
                    value={editReason}
                    onChangeText={setEditReason}
                    editable={!editMutation.isPending}
                  />
                </View>
              </>
            ) : (
              /* Step 2: Confirmation Dialog */
              <View style={styles.confirmBox}>
                <View
                  style={[
                    styles.confirmAlertBanner,
                    {
                      backgroundColor: isDark ? '#332912' : '#FEF8EB',
                      borderColor: isDark ? '#6B541B' : '#FCE7B8',
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <Icon name="alert" size={18} color={colors.warning} style={{ marginRight: 8 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.confirmHeader, { color: colors.text }]}>
                      Confirm Financial Adjustment
                    </Text>
                    <Text style={[styles.confirmSub, { color: colors.textSecondary }]}>
                      Modifying the amount recalculates the customer's outstanding balance immediately.
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.summaryTable,
                    {
                      backgroundColor: colors.surfaceHighlight,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                      Transaction
                    </Text>
                    <Text style={[styles.summaryValue, { color: colors.text }]}>
                      {isCredit ? 'Credit Entry' : 'Debit Entry'}
                    </Text>
                  </View>

                  {transaction.customerName && (
                    <View style={styles.summaryRow}>
                      <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                        Customer
                      </Text>
                      <Text style={[styles.summaryValue, { color: colors.text }]}>
                        {transaction.customerName}
                      </Text>
                    </View>
                  )}

                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                      Previous Amount
                    </Text>
                    <Text style={[styles.summaryValue, { color: colors.textSecondary }]}>
                      ₹{(originalMinor / 100).toFixed(2)}
                    </Text>
                  </View>

                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                      New Amount
                    </Text>
                    <Text
                      style={[
                        styles.summaryValue,
                        { color: colors.text, fontWeight: '800', fontSize: 16 },
                      ]}
                    >
                      ₹{newRupees.toFixed(2)}
                    </Text>
                  </View>

                  <View style={[styles.summaryRow, { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }]}>
                    <Text style={[styles.summaryLabel, { color: colors.textSecondary, fontWeight: '700' }]}>
                      Adjustment
                    </Text>
                    <Text
                      style={[
                        styles.summaryValue,
                        {
                          fontWeight: '800',
                          color: diffRupees > 0 ? colors.danger : colors.success,
                        },
                      ]}
                    >
                      {diffRupees > 0
                        ? `+ ₹${diffRupees.toFixed(2)}`
                        : `- ₹${Math.abs(diffRupees).toFixed(2)}`}
                    </Text>
                  </View>
                </View>

                {/* Ledger Balance Impact Card */}
                <View
                  style={[
                    styles.impactCard,
                    {
                      backgroundColor: isDark ? colors.surfaceSecondary : '#EEF4FF',
                      borderColor: isDark ? colors.border : '#D0E1FD',
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                    <Icon name="info" size={14} color={isDark ? colors.primary : '#2563EB'} style={{ marginRight: 6 }} />
                    <Text style={[styles.impactTitle, isDark && { color: colors.text }]}>Ledger Impact</Text>
                  </View>
                  <Text style={[styles.impactText, isDark && { color: colors.textSecondary }]}>
                    {isCredit
                      ? diffRupees > 0
                        ? `Customer outstanding balance will INCREASE by ₹${diffRupees.toFixed(2)}.`
                        : `Customer outstanding balance will DECREASE by ₹${Math.abs(diffRupees).toFixed(2)}.`
                      : diffRupees > 0
                      ? `Customer outstanding balance will DECREASE by ₹${diffRupees.toFixed(2)} (more payment received).`
                      : `Customer outstanding balance will INCREASE by ₹${Math.abs(diffRupees).toFixed(2)} (payment reduced).`}
                  </Text>
                </View>
              </View>
            )}
          </ScrollView>

          {/* Footer Actions */}
          <View style={[styles.actionsRow, { borderTopColor: colors.border }]}>
            {step === 'CONFIRM' ? (
              <>
                <TouchableOpacity
                  style={[
                    styles.cancelBtn,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      backgroundColor: colors.surfaceHighlight,
                    },
                  ]}
                  onPress={() => setStep('FORM')}
                  disabled={editMutation.isPending}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.text }]}>Back to Edit</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.saveBtn,
                    {
                      backgroundColor: colors.primary,
                      borderRadius: radius.md,
                    },
                  ]}
                  onPress={() => editMutation.mutate()}
                  disabled={editMutation.isPending}
                  activeOpacity={0.8}
                >
                  {editMutation.isPending ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.saveBtnText}>Confirm & Save</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity
                  style={[
                    styles.cancelBtn,
                    {
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      backgroundColor: colors.surfaceHighlight,
                    },
                  ]}
                  onPress={onClose}
                  disabled={editMutation.isPending}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.saveBtn,
                    {
                      backgroundColor: colors.primary,
                      borderRadius: radius.md,
                    },
                  ]}
                  onPress={handleProceed}
                  disabled={editMutation.isPending}
                  activeOpacity={0.8}
                >
                  {editMutation.isPending ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.saveBtnText}>
                      {isAmountChanged ? 'Review & Save' : 'Save Changes'}
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxHeight: '92%',
    borderWidth: 1,
    padding: 20,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 3,
  },
  closeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    marginTop: 12,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  scrollArea: {
    maxHeight: 460,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  typeBadgeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  readOnlyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    gap: 10,
  },
  customerAvatarSmall: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFF0F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  customerAvatarTextSmall: {
    fontSize: 14,
    fontWeight: '700',
  },
  customerNameText: {
    fontSize: 13,
    fontWeight: '700',
  },
  customerPhoneText: {
    fontSize: 11,
    marginTop: 1,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 48,
  },
  rupeePrefix: {
    fontSize: 20,
    fontWeight: '800',
    marginRight: 6,
  },
  amountInput: {
    flex: 1,
    height: 48,
    fontSize: 20,
    fontWeight: '800',
  },
  textInput: {
    height: 44,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
    fontWeight: '500',
  },
  methodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  methodChip: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  methodChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  confirmBox: {
    paddingVertical: 6,
  },
  confirmAlertBanner: {
    flexDirection: 'row',
    padding: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  confirmHeader: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 2,
  },
  confirmSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  summaryTable: {
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
    gap: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 13,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  impactCard: {
    padding: 12,
    borderWidth: 1,
  },
  impactTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  impactText: {
    fontSize: 12,
    color: '#1E40AF',
    lineHeight: 17,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingTop: 14,
    borderTopWidth: 1,
    marginTop: 4,
  },
  cancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    paddingVertical: 10,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 120,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
});
