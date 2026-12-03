import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Modal,
  Platform,
  Alert,
  KeyboardAvoidingView,
  Image,
} from 'react-native';
import {
  FeedbackCategory,
  FeedbackItem,
  FeedbackAttachment,
  CreateFeedbackInput,
  FeedbackStatus,
} from '@hisaab/contracts';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Icon } from './primitives/Icon';
import { submitFeedback, fetchMyFeedback } from '../api/client';
import { safeCaughtMessage } from '../api/userFacingError';
import { trackEvent } from '../analytics/gtm';

interface FeedbackSupportModalProps {
  visible: boolean;
  onClose: () => void;
  initialTab?: 'FORM' | 'HISTORY';
}

const CATEGORIES: { key: FeedbackCategory; label: string; icon: any }[] = [
  { key: 'GENERAL', label: 'General Feedback', icon: 'help-circle' },
  { key: 'BUG_REPORT', label: 'Report a Bug', icon: 'alert' },
  { key: 'FEATURE_REQUEST', label: 'Feature Request', icon: 'plus' },
  { key: 'UI_UX', label: 'UI / Design Suggestion', icon: 'eye' },
  { key: 'TRANSACTION_ISSUE', label: 'Payment / Transaction Issue', icon: 'credit' },
  { key: 'ACCOUNT_ISSUE', label: 'Account / Login Issue', icon: 'shield' },
  { key: 'OTHER', label: 'Other', icon: 'more' },
];

const MAX_ATTACHMENTS = 3;
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function FeedbackSupportModal({
  visible,
  onClose,
  initialTab = 'FORM',
}: FeedbackSupportModalProps) {
  const { colors, isDark, radius, shadows } = useTheme();
  const { isDesktop, isTablet, isSmallMobile, insets, height, width } = useResponsive();
  const isPhoneSheet = !isDesktop && !isTablet;
  const sheetHeight = isPhoneSheet ? Math.max(360, height - insets.top - 8) : undefined;
  const { user } = useAuth();
  const { t } = useLanguage();

  const [activeTab, setActiveTab] = useState<'FORM' | 'HISTORY'>(initialTab);

  // Form State
  const [category, setCategory] = useState<FeedbackCategory>('GENERAL');
  const [rating, setRating] = useState<number>(0);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<FeedbackAttachment[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // History State
  const [historyItems, setHistoryItems] = useState<FeedbackItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [selectedFeedback, setSelectedFeedback] = useState<FeedbackItem | null>(null);

  // File input ref for Web
  const fileInputRef = useRef<any>(null);

  useEffect(() => {
    if (visible) {
      setActiveTab(initialTab);
      setFormError(null);
      setFormSuccess(null);
      if (initialTab === 'HISTORY' || activeTab === 'HISTORY') {
        loadHistory();
      }
    }
  }, [visible, initialTab]);

  useEffect(() => {
    if (activeTab === 'HISTORY') {
      loadHistory();
    }
  }, [activeTab]);

  const loadHistory = async () => {
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const res = await fetchMyFeedback();
      if (res.success && res.data) {
        setHistoryItems(res.data);
      } else if (!res.success) {
        setHistoryError(res.error?.message || 'Could not load feedback history.');
      }
    } catch (err: any) {
      setHistoryError(safeCaughtMessage(err, 'Failed to fetch feedback history.'));
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleWebFileSelect = (event: any) => {
    const files: FileList | null = event.target?.files;
    if (!files || files.length === 0) return;

    if (attachments.length + files.length > MAX_ATTACHMENTS) {
      Alert.alert(
        'Attachment Limit',
        `You can only attach up to ${MAX_ATTACHMENTS} files in total.`
      );
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    const newAttachments: FeedbackAttachment[] = [...attachments];

    Array.from(files).forEach((file) => {
      if (!allowedTypes.includes(file.type.toLowerCase())) {
        Alert.alert('Unsupported File', `${file.name} is not an image (JPEG/PNG/WebP) or PDF.`);
        return;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        Alert.alert(
          'File Too Large',
          `${file.name} exceeds the maximum allowed size of 5 MB.`
        );
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        newAttachments.push({
          name: file.name,
          size: file.size,
          mimeType: file.type,
          dataUrl,
        });
        setAttachments([...newAttachments]);
      };
      reader.readAsDataURL(file);
    });

    // Reset input
    if (event.target) {
      event.target.value = '';
    }
  };

  const removeAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    setFormError(null);
    const trimmedSubject = subject.trim();
    const trimmedDesc = description.trim();

    if (!trimmedSubject) {
      setFormError('Please enter a feedback subject.');
      return;
    }
    if (trimmedSubject.length < 3) {
      setFormError('Subject must be at least 3 characters.');
      return;
    }
    if (!trimmedDesc) {
      setFormError('Please enter a detailed description of your feedback or issue.');
      return;
    }
    if (trimmedDesc.length > 2000) {
      setFormError('Description cannot exceed 2000 characters.');
      return;
    }

    setSubmitting(true);

    const payload: CreateFeedbackInput = {
      category,
      rating: rating > 0 ? rating : undefined,
      subject: trimmedSubject,
      description: trimmedDesc,
      attachments: attachments.length > 0 ? attachments : undefined,
      platform: Platform.OS === 'web' ? 'WEB' : Platform.OS === 'android' ? 'ANDROID' : 'IOS',
      appVersion: '1.0.0',
      activeMode: user?.activeMode || 'CUSTOMER',
    };

    try {
      const res = await submitFeedback(payload);
      if (res.success) {
        trackEvent('generate_lead', {
          lead_source: 'support_feedback_form',
          category,
        });
        setFormSuccess(`Thank you! Your feedback has been received.`);
        // Reset form
        setSubject('');
        setDescription('');
        setRating(0);
        setAttachments([]);
        setCategory('GENERAL');
        // Refresh history
        loadHistory();
      } else {
        setFormError(res.error?.message || 'Failed to submit feedback. Please try again.');
      }
    } catch (err: any) {
      setFormError(safeCaughtMessage(err, 'An unexpected error occurred while submitting.'));
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusColor = (status: FeedbackStatus) => {
    switch (status) {
      case 'NEW':
        return { bg: '#E0F2FE', text: '#0369A1', border: '#BAE6FD' };
      case 'UNDER_REVIEW':
        return { bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' };
      case 'IN_PROGRESS':
        return { bg: '#EDE9FE', text: '#6D28D9', border: '#DDD6FE' };
      case 'WAITING_FOR_USER':
        return { bg: '#FFEDD5', text: '#C2410C', border: '#FED7AA' };
      case 'RESOLVED':
        return { bg: '#DCFCE7', text: '#15803D', border: '#BBF7D0' };
      case 'CLOSED':
        return { bg: '#F1F5F9', text: '#475569', border: '#E2E8F0' };
      default:
        return { bg: '#F1F5F9', text: '#475569', border: '#E2E8F0' };
    }
  };

  const getRatingStars = (starCount?: number) => {
    if (!starCount || starCount <= 0) return null;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        {[1, 2, 3, 4, 5].map((s) => (
          <Text
            key={s}
            style={{
              fontSize: 14,
              color: s <= starCount ? '#F59E0B' : isDark ? '#475569' : '#CBD5E1',
            }}
          >
            ★
          </Text>
        ))}
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[
          styles.modalOverlay,
          isPhoneSheet ? styles.modalOverlaySheet : null,
        ]}
      >
        <View
          style={[
            styles.modalContainer,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              width: isDesktop ? 680 : isTablet ? Math.min(width * 0.9, 720) : '100%',
              height: sheetHeight,
              maxHeight: isDesktop ? '88%' : sheetHeight ?? '94%',
              borderRadius: isDesktop || isTablet ? radius.xl : 0,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              paddingBottom: isPhoneSheet ? insets.bottom : 0,
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View
                  style={[
                    styles.iconCircle,
                    { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.2)' : '#FFE4E6' },
                  ]}
                >
                  <Icon name="help-circle" size={20} color={colors.primary} />
                </View>
                <Text style={[styles.headerTitle, { color: colors.text }]}>
                  {t('feedback.title') || 'Feedback & Support'}
                </Text>
              </View>
              <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
                {t('feedback.subtitle') ||
                  'Share your suggestions, report issues, or contact our support team.'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
              <Icon name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Tab Navigation */}
          <View style={[styles.tabNavRow, { borderBottomColor: colors.border }]}>
            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === 'FORM' && {
                  borderBottomColor: colors.primary,
                  borderBottomWidth: 2,
                },
              ]}
              onPress={() => {
                setActiveTab('FORM');
                setSelectedFeedback(null);
              }}
              activeOpacity={0.7}
            >
              <Icon
                name="edit"
                size={16}
                color={activeTab === 'FORM' ? colors.primary : colors.textSecondary}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.tabBtnText,
                  {
                    color: activeTab === 'FORM' ? colors.primary : colors.textSecondary,
                    fontWeight: activeTab === 'FORM' ? '700' : '500',
                  },
                ]}
              >
                {t('feedback.tab_new') || 'Submit Feedback'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === 'HISTORY' && {
                  borderBottomColor: colors.primary,
                  borderBottomWidth: 2,
                },
              ]}
              onPress={() => setActiveTab('HISTORY')}
              activeOpacity={0.7}
            >
              <Icon
                name="inbox"
                size={16}
                color={activeTab === 'HISTORY' ? colors.primary : colors.textSecondary}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.tabBtnText,
                  {
                    color: activeTab === 'HISTORY' ? colors.primary : colors.textSecondary,
                    fontWeight: activeTab === 'HISTORY' ? '700' : '500',
                  },
                ]}
              >
                {t('feedback.tab_history') || 'My Feedback'}
              </Text>
              {historyItems.length > 0 && (
                <View style={[styles.historyCountBadge, { backgroundColor: colors.primary }]}>
                  <Text style={styles.historyCountText}>{historyItems.length}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Modal Content */}
          <ScrollView
            style={[styles.scrollArea, { backgroundColor: colors.surface }]}
            contentContainerStyle={[styles.scrollContent, { backgroundColor: colors.surface }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {activeTab === 'FORM' ? (
              <View>
                {/* Auto-Captured Info Callout */}
                <View
                  style={[
                    styles.autoCaptureCard,
                    {
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#F8FAFC',
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Icon name="shield" size={14} color={colors.primary} />
                    <Text style={[styles.autoCaptureTitle, { color: colors.text }]}>
                      Auto-Captured Session Identity
                    </Text>
                  </View>
                  <Text style={[styles.autoCaptureSub, { color: colors.textSecondary }]}>
                    User: {user?.name || 'Verified User'} • Mobile: {user?.mobile || 'N/A'} • Role:{' '}
                    {user?.activeMode || user?.accountType || 'CUSTOMER'} • App:{' '}
                    {Platform.OS === 'web' ? 'Web Client' : 'Android'} v1.0.0
                  </Text>
                </View>

                {/* Success Banner */}
                {formSuccess && (
                  <View
                    style={[
                      styles.alertBanner,
                      {
                        backgroundColor: '#DCFCE7',
                        borderColor: '#86EFAC',
                      },
                    ]}
                  >
                    <Icon name="check-circle" size={18} color="#15803D" style={{ marginRight: 8 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.alertBannerText, { color: '#166534' }]}>{formSuccess}</Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => setActiveTab('HISTORY')}
                      style={[styles.smallActionBtn, { backgroundColor: '#16A34A' }]}
                    >
                      <Text style={styles.smallActionBtnText}>View History →</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* Error Banner */}
                {formError && (
                  <View
                    style={[
                      styles.alertBanner,
                      {
                        backgroundColor: '#FEE2E2',
                        borderColor: '#FCA5A5',
                      },
                    ]}
                  >
                    <Icon name="alert-circle" size={18} color="#DC2626" style={{ marginRight: 8 }} />
                    <Text style={[styles.alertBannerText, { color: '#B91C1C' }]}>{formError}</Text>
                  </View>
                )}

                {/* 1. Category (Mandatory) */}
                <Text style={[styles.fieldLabel, { color: colors.text }]}>
                  Feedback Category <Text style={{ color: colors.primary }}>*</Text>
                </Text>
                <View style={styles.categoryGrid}>
                  {CATEGORIES.map((c) => {
                    const isSelected = category === c.key;
                    return (
                      <TouchableOpacity
                        key={c.key}
                        style={[
                          styles.categoryPill,
                          {
                            backgroundColor: isSelected
                              ? isDark
                                ? 'rgba(200, 16, 46, 0.2)'
                                : '#FFF1F2'
                              : isDark
                              ? colors.surfaceHighlight
                              : '#F8FAFC',
                            borderColor: isSelected ? colors.primary : colors.border,
                            borderWidth: isSelected ? 1.5 : 1,
                          },
                        ]}
                        onPress={() => setCategory(c.key)}
                        activeOpacity={0.7}
                      >
                        <Icon
                          name={c.icon}
                          size={14}
                          color={isSelected ? colors.primary : colors.textSecondary}
                          style={{ marginRight: 6 }}
                        />
                        <Text
                          style={[
                            styles.categoryPillText,
                            {
                              color: isSelected ? colors.primary : colors.text,
                              fontWeight: isSelected ? '700' : '500',
                            },
                          ]}
                        >
                          {c.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* 2. Rating (Optional) */}
                <Text style={[styles.fieldLabel, { color: colors.text, marginTop: 16 }]}>
                  How satisfied are you with Hisaab? (Optional)
                </Text>
                <View style={styles.ratingRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <TouchableOpacity
                      key={star}
                      onPress={() => setRating(rating === star ? 0 : star)}
                      style={styles.starBtn}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.starText,
                          { color: star <= rating ? '#F59E0B' : isDark ? '#475569' : '#CBD5E1' },
                        ]}
                      >
                        ★
                      </Text>
                    </TouchableOpacity>
                  ))}
                  {rating > 0 && (
                    <Text style={[styles.ratingLabel, { color: colors.textSecondary }]}>
                      {rating === 5
                        ? 'Excellent'
                        : rating === 4
                        ? 'Very Good'
                        : rating === 3
                        ? 'Good'
                        : rating === 2
                        ? 'Needs Improvement'
                        : 'Poor'}
                    </Text>
                  )}
                </View>

                {/* 3. Subject (Mandatory) */}
                <Text style={[styles.fieldLabel, { color: colors.text, marginTop: 16 }]}>
                  Subject <Text style={{ color: colors.primary }}>*</Text>
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: isDark ? colors.surfaceHighlight : '#F8FAFC',
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                  placeholder="e.g. Need WhatsApp transaction receipts / Store edit issue"
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  value={subject}
                  onChangeText={setSubject}
                  maxLength={150}
                />

                {/* 4. Description (Mandatory, max 2000 chars) */}
                <View style={styles.labelCountRow}>
                  <Text style={[styles.fieldLabel, { color: colors.text }]}>
                    Detailed Description <Text style={{ color: colors.primary }}>*</Text>
                  </Text>
                  <Text
                    style={[
                      styles.charCountText,
                      { color: description.length > 1900 ? colors.danger : colors.textSecondary },
                    ]}
                  >
                    {description.length} / 2000
                  </Text>
                </View>
                <TextInput
                  style={[
                    styles.textArea,
                    {
                      backgroundColor: isDark ? colors.surfaceHighlight : '#F8FAFC',
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                  placeholder="Describe your suggestion or issue in detail. If reporting a bug, mention steps to reproduce..."
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  value={description}
                  onChangeText={setDescription}
                  multiline
                  numberOfLines={5}
                  maxLength={2000}
                />

                {/* 5. Attachments (Optional, max 3, 5MB each) */}
                <Text style={[styles.fieldLabel, { color: colors.text, marginTop: 16 }]}>
                  Attachments (Optional, Max 3 • 5 MB each)
                </Text>
                {Platform.OS === 'web' && (
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    multiple
                    style={{ display: 'none' }}
                    onChange={handleWebFileSelect}
                  />
                )}

                <View style={styles.attachmentList}>
                  {attachments.map((att, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.attachmentCard,
                        {
                          backgroundColor: isDark ? colors.surfaceHighlight : '#F1F5F9',
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      {att.mimeType.startsWith('image/') && att.dataUrl ? (
                        <Image source={{ uri: att.dataUrl }} style={styles.attachmentThumb} />
                      ) : (
                        <View style={styles.docIconThumb}>
                          <Icon name="receipt" size={18} color={colors.primary} />
                        </View>
                      )}
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={[styles.attachmentName, { color: colors.text }]} numberOfLines={1}>
                          {att.name}
                        </Text>
                        <Text style={[styles.attachmentSize, { color: colors.textSecondary }]}>
                          {(att.size / (1024 * 1024)).toFixed(2)} MB
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => removeAttachment(idx)}
                        style={styles.removeAttBtn}
                        activeOpacity={0.7}
                      >
                        <Icon name="trash" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  ))}

                  {attachments.length < MAX_ATTACHMENTS && (
                    <TouchableOpacity
                      style={[
                        styles.addAttachmentBtn,
                        {
                          borderColor: colors.border,
                          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.02)' : '#FAFAFA',
                        },
                      ]}
                      onPress={() => {
                        if (Platform.OS === 'web' && fileInputRef.current) {
                          fileInputRef.current.click();
                        } else {
                          Alert.alert(
                            'Attachment Upload',
                            'Please select files on the web client or attach screenshot URLs.'
                          );
                        }
                      }}
                      activeOpacity={0.7}
                    >
                      <Icon name="paperclip" size={16} color={colors.primary} style={{ marginRight: 6 }} />
                      <Text style={[styles.addAttachmentText, { color: colors.text }]}>
                        Attach Screenshot or Document ({attachments.length}/{MAX_ATTACHMENTS})
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* 6. Submit Button */}
                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    {
                      backgroundColor: colors.primary,
                      opacity: submitting ? 0.7 : 1,
                    },
                    shadows.sm,
                  ]}
                  onPress={handleSubmit}
                  disabled={submitting}
                  activeOpacity={0.85}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Icon name="check" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                      <Text style={styles.submitBtnText}>Submit Feedback</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            ) : selectedFeedback ? (
              /* Conversation / Details View */
              <View>
                <TouchableOpacity
                  style={styles.backToHistoryRow}
                  onPress={() => setSelectedFeedback(null)}
                  activeOpacity={0.7}
                >
                  <Icon name="chevron-left" size={16} color={colors.primary} style={{ marginRight: 4 }} />
                  <Text style={[styles.backToHistoryText, { color: colors.primary }]}>
                    Back to All Feedback
                  </Text>
                </TouchableOpacity>

                <View
                  style={[
                    styles.feedbackDetailCard,
                    {
                      backgroundColor: isDark ? colors.surfaceHighlight : '#F8FAFC',
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.detailHeaderRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.detailId, { color: colors.textSecondary }]}>
                        Ticket #{selectedFeedback.id.slice(-6).toUpperCase()}
                      </Text>
                      <Text style={[styles.detailSubject, { color: colors.text }]}>
                        {selectedFeedback.subject}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: getStatusColor(selectedFeedback.status).bg,
                          borderColor: getStatusColor(selectedFeedback.status).border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          { color: getStatusColor(selectedFeedback.status).text },
                        ]}
                      >
                        {selectedFeedback.status.replace(/_/g, ' ')}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.metaRow}>
                    <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                      Category: {selectedFeedback.category.replace(/_/g, ' ')} • Submitted:{' '}
                      {new Date(selectedFeedback.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </Text>
                    {getRatingStars(selectedFeedback.rating)}
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.border }]} />

                  {/* User Description */}
                  <Text style={[styles.sectionSubHeading, { color: colors.text }]}>Your Message</Text>
                  <Text style={[styles.detailDescription, { color: colors.text }]}>
                    {selectedFeedback.description}
                  </Text>

                  {/* User Attachments */}
                  {selectedFeedback.attachments && selectedFeedback.attachments.length > 0 && (
                    <View style={{ marginTop: 14 }}>
                      <Text style={[styles.sectionSubHeading, { color: colors.text }]}>
                        Attachments ({selectedFeedback.attachments.length})
                      </Text>
                      <View style={styles.attachmentList}>
                        {selectedFeedback.attachments.map((att, i) => (
                          <View
                            key={i}
                            style={[
                              styles.attachmentCard,
                              {
                                backgroundColor: isDark ? colors.surfaceSecondary : '#F1F5F9',
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Icon name="receipt" size={16} color={colors.primary} style={{ marginRight: 6 }} />
                            <Text style={[styles.attachmentName, { color: colors.text }]} numberOfLines={1}>
                              {att.name}
                            </Text>
                            <Text style={[styles.attachmentSize, { color: colors.textSecondary }]}>
                              {(att.size / (1024 * 1024)).toFixed(2)} MB
                            </Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </View>

                {/* Admin Responses Conversation */}
                <View style={{ marginTop: 20 }}>
                  <Text style={[styles.conversationTitle, { color: colors.text }]}>
                    Support Team Responses
                  </Text>

                  {selectedFeedback.adminReplies && selectedFeedback.adminReplies.length > 0 ? (
                    selectedFeedback.adminReplies.map((reply, index) => (
                      <View
                        key={reply.id || index}
                        style={[
                          styles.adminReplyBubble,
                          {
                            backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#F0FDF4',
                            borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : '#BBF7D0',
                          },
                        ]}
                      >
                        <View style={styles.adminReplyHeader}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <View style={styles.adminAvatar}>
                              <Text style={styles.adminAvatarText}>H</Text>
                            </View>
                            <Text style={[styles.adminReplySender, { color: isDark ? '#34D399' : '#15803D' }]}>
                              {reply.respondedBy || 'Hisaab Support Team'} ({reply.responderRole || 'Support'})
                            </Text>
                          </View>
                          <Text style={[styles.adminReplyDate, { color: colors.textSecondary }]}>
                            {new Date(reply.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </Text>
                        </View>
                        <Text style={[styles.adminReplyMessage, { color: colors.text }]}>
                          {reply.message}
                        </Text>
                      </View>
                    ))
                  ) : selectedFeedback.adminResponse ? (
                    <View
                      style={[
                        styles.adminReplyBubble,
                        {
                          backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#F0FDF4',
                          borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : '#BBF7D0',
                        },
                      ]}
                    >
                      <View style={styles.adminReplyHeader}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <View style={styles.adminAvatar}>
                            <Text style={styles.adminAvatarText}>H</Text>
                          </View>
                          <Text style={[styles.adminReplySender, { color: isDark ? '#34D399' : '#15803D' }]}>
                            {selectedFeedback.respondedBy || 'Hisaab Support Team'}
                          </Text>
                        </View>
                        <Text style={[styles.adminReplyDate, { color: colors.textSecondary }]}>
                          {new Date(selectedFeedback.updatedAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </Text>
                      </View>
                      <Text style={[styles.adminReplyMessage, { color: colors.text }]}>
                        {selectedFeedback.adminResponse}
                      </Text>
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.emptyRepliesCard,
                        {
                          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.02)' : '#F8FAFC',
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Icon name="inbox" size={24} color={colors.textSecondary} />
                      <Text style={[styles.emptyRepliesTitle, { color: colors.text }]}>
                        Awaiting Support Response
                      </Text>
                      <Text style={[styles.emptyRepliesSub, { color: colors.textSecondary }]}>
                        Our engineering and support team is reviewing your ticket. You will receive an in-app
                        update once resolved.
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            ) : (
              /* History Listing */
              <View>
                <View style={styles.historyHeaderRow}>
                  <Text style={[styles.sectionHeading, { color: colors.text }]}>
                    Submitted Feedback ({historyItems.length})
                  </Text>
                  <TouchableOpacity
                    onPress={loadHistory}
                    style={styles.refreshBtn}
                    activeOpacity={0.7}
                  >
                    <Icon name="refresh" size={14} color={colors.primary} style={{ marginRight: 4 }} />
                    <Text style={[styles.refreshBtnText, { color: colors.primary }]}>Refresh</Text>
                  </TouchableOpacity>
                </View>

                {loadingHistory ? (
                  <View style={{ padding: 40, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={{ marginTop: 10, color: colors.textSecondary, fontSize: 13 }}>
                      Loading feedback history...
                    </Text>
                  </View>
                ) : historyError ? (
                  <View style={[styles.alertBanner, { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5' }]}>
                    <Icon name="alert-circle" size={16} color="#DC2626" style={{ marginRight: 6 }} />
                    <Text style={[styles.alertBannerText, { color: '#B91C1C' }]}>{historyError}</Text>
                  </View>
                ) : historyItems.length === 0 ? (
                  <View
                    style={[
                      styles.emptyHistoryCard,
                      {
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.02)' : '#F8FAFC',
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Icon name="inbox" size={36} color={colors.textSecondary} />
                    <Text style={[styles.emptyHistoryTitle, { color: colors.text }]}>
                      No Feedback Submitted Yet
                    </Text>
                    <Text style={[styles.emptyHistorySub, { color: colors.textSecondary }]}>
                      Have an idea, found a bug, or need help? Send us feedback anytime to help make Hisaab
                      better.
                    </Text>
                    <TouchableOpacity
                      style={[styles.primaryActionBtn, { backgroundColor: colors.primary }]}
                      onPress={() => setActiveTab('FORM')}
                    >
                      <Text style={styles.primaryActionBtnText}>Submit Your First Feedback →</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.historyList}>
                    {historyItems.map((item) => {
                      const statusStyle = getStatusColor(item.status);
                      const hasReply = !!item.adminResponse || (item.adminReplies && item.adminReplies.length > 0);

                      return (
                        <TouchableOpacity
                          key={item.id}
                          style={[
                            styles.historyCard,
                            {
                              backgroundColor: isDark ? colors.surfaceHighlight : '#F8FAFC',
                              borderColor: colors.border,
                            },
                          ]}
                          onPress={() => setSelectedFeedback(item)}
                          activeOpacity={0.75}
                        >
                          <View style={styles.historyCardHeader}>
                            <View style={{ flex: 1, marginRight: 8 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                                <Text style={[styles.historyIdText, { color: colors.textSecondary }]}>
                                  #{item.id.slice(-6).toUpperCase()}
                                </Text>
                                <Text style={[styles.historyCategoryBadge, { color: colors.primary }]}>
                                  • {item.category.replace(/_/g, ' ')}
                                </Text>
                              </View>
                              <Text style={[styles.historySubject, { color: colors.text }]} numberOfLines={1}>
                                {item.subject}
                              </Text>
                            </View>

                            <View
                              style={[
                                styles.statusBadge,
                                {
                                  backgroundColor: statusStyle.bg,
                                  borderColor: statusStyle.border,
                                },
                              ]}
                            >
                              <Text style={[styles.statusBadgeText, { color: statusStyle.text }]}>
                                {item.status.replace(/_/g, ' ')}
                              </Text>
                            </View>
                          </View>

                          <View style={styles.historyCardFooter}>
                            <Text style={[styles.historyDate, { color: colors.textSecondary }]}>
                              {new Date(item.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </Text>

                            {hasReply ? (
                              <View style={styles.hasReplyIndicator}>
                                <Icon name="check-circle" size={13} color="#16A34A" style={{ marginRight: 4 }} />
                                <Text style={styles.hasReplyText}>Admin Replied</Text>
                              </View>
                            ) : (
                              <Text style={[styles.viewDetailsText, { color: colors.primary }]}>
                                View Details →
                              </Text>
                            )}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalOverlaySheet: {
    justifyContent: 'flex-end',
  },
  modalContainer: {
    borderWidth: 1,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    marginLeft: 8,
  },
  tabNavRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingHorizontal: 16,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginRight: 8,
  },
  tabBtnText: {
    fontSize: 14,
  },
  historyCountBadge: {
    marginLeft: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  historyCountText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
  },
  autoCaptureCard: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 16,
  },
  autoCaptureTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  autoCaptureSub: {
    fontSize: 11,
    marginTop: 3,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 16,
  },
  alertBannerText: {
    fontSize: 13,
    fontWeight: '600',
  },
  smallActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    marginLeft: 8,
  },
  smallActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  categoryPillText: {
    fontSize: 12,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  starBtn: {
    padding: 4,
  },
  starText: {
    fontSize: 26,
  },
  ratingLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 8,
  },
  textInput: {
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  labelCountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  charCountText: {
    fontSize: 11,
    fontWeight: '600',
  },
  textArea: {
    height: 110,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  attachmentList: {
    marginTop: 6,
    gap: 8,
  },
  attachmentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  attachmentThumb: {
    width: 36,
    height: 36,
    borderRadius: 6,
    marginRight: 8,
  },
  docIconThumb: {
    width: 36,
    height: 36,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFE4E6',
    marginRight: 8,
  },
  attachmentName: {
    fontSize: 12,
    fontWeight: '600',
  },
  attachmentSize: {
    fontSize: 10,
    marginTop: 2,
  },
  removeAttBtn: {
    padding: 6,
  },
  addAttachmentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 8,
  },
  addAttachmentText: {
    fontSize: 12,
    fontWeight: '600',
  },
  submitBtn: {
    height: 46,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  historyHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '800',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
  },
  refreshBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyHistoryCard: {
    padding: 36,
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
  },
  emptyHistoryTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 12,
  },
  emptyHistorySub: {
    fontSize: 12,
    textAlign: 'center',
    maxWidth: 360,
    marginTop: 6,
    lineHeight: 18,
  },
  primaryActionBtn: {
    marginTop: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  historyList: {
    gap: 10,
  },
  historyCard: {
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  historyCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  historyIdText: {
    fontSize: 11,
    fontWeight: '700',
  },
  historyCategoryBadge: {
    fontSize: 11,
    fontWeight: '600',
  },
  historySubject: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  historyCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  historyDate: {
    fontSize: 11,
  },
  hasReplyIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hasReplyText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#16A34A',
  },
  viewDetailsText: {
    fontSize: 12,
    fontWeight: '700',
  },
  backToHistoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  backToHistoryText: {
    fontSize: 13,
    fontWeight: '700',
  },
  feedbackDetailCard: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  detailHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  detailId: {
    fontSize: 11,
    fontWeight: '700',
  },
  detailSubject: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  metaText: {
    fontSize: 11,
  },
  divider: {
    height: 1,
    marginVertical: 14,
  },
  sectionSubHeading: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  detailDescription: {
    fontSize: 13,
    lineHeight: 20,
  },
  conversationTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 12,
  },
  adminReplyBubble: {
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
  },
  adminReplyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  adminAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminAvatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  adminReplySender: {
    fontSize: 12,
    fontWeight: '700',
  },
  adminReplyDate: {
    fontSize: 10,
  },
  adminReplyMessage: {
    fontSize: 13,
    lineHeight: 19,
  },
  emptyRepliesCard: {
    padding: 24,
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
  },
  emptyRepliesTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 8,
  },
  emptyRepliesSub: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 16,
  },
});
