import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Platform,
  Keyboard,
} from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { Icon } from './primitives/Icon';
import { AlertBanner } from './primitives/AlertBanner';
import { KeyboardAwareScreen, KeyboardAwareScreenRef } from './layout/KeyboardAwareScreen';
import { selectAccountType } from '../api/client';
import { safeCaughtMessage } from '../api/userFacingError';
import { UserProfile, AccountType } from '@hisaab/contracts';

export interface AccountTypeSelectionViewProps {
  onCompleted?: (user: UserProfile) => void;
}

export function AccountTypeSelectionView({ onCompleted }: AccountTypeSelectionViewProps) {
  const screenRef = useRef<KeyboardAwareScreenRef>(null);
  const { user, setUser } = useAuth();
  const { colors, radius, shadows, isDark } = useTheme();
  const { isDesktop, isTablet, isMobile, insets } = useResponsive();
  const { t } = useLanguage();

  // Dismiss any lingering soft keyboard from previous login/OTP step on mount
  useEffect(() => {
    Keyboard.dismiss();
  }, []);

  const handleInputFocus = (targetY: number) => {
    if (isMobile) {
      setTimeout(() => {
        screenRef.current?.scrollTo({ y: targetY, animated: true });
      }, 150);
    }
  };

  const [selectedType, setSelectedType] = useState<AccountType>('CUSTOMER');
  const [userName, setUserName] = useState(user?.name || '');
  const [shopName, setShopName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleConfirmSelection = async () => {
    setErrorMsg(null);
    setLoading(true);

    try {
      const payload = {
        accountType: selectedType,
        name: userName.trim() || undefined,
        shopName: selectedType === 'SHOP_OWNER' && shopName.trim() ? shopName.trim() : undefined,
      };

      const res = await selectAccountType(payload);
      setLoading(false);

      if (res.success && res.data?.user) {
        // Update user state in AuthContext
        setUser(res.data.user);
        if (onCompleted) {
          onCompleted(res.data.user);
        }
      } else if (!res.success) {
        setErrorMsg(res.error?.message || 'Failed to configure your account. Please try again.');
      } else {
        setErrorMsg('Failed to configure your account. Please try again.');
      }
    } catch (err: any) {
      setLoading(false);
      setErrorMsg(safeCaughtMessage(err, 'Network error occurred while saving account selection.'));
    }
  };

  const topInset = Math.max(insets.top, 24);
  const bottomInset = Math.max(insets.bottom, 24);

  const isWide = isDesktop || isTablet;

  return (
    <KeyboardAwareScreen
      ref={screenRef}
      style={[styles.screenContainer, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: topInset + (isMobile ? 12 : 36),
          paddingHorizontal: isMobile ? 16 : 32,
        },
      ]}
      centerContent={true}
      extraScrollHeight={isMobile ? 64 : 24}
      showsVerticalScrollIndicator={false}
    >
        <View style={[styles.mainCardWrapper, { maxWidth: isWide ? 840 : 540 }]}>
          {/* Header Section */}
          <View style={styles.headerContainer}>
            <View
              style={[
                styles.brandBadge,
                {
                  backgroundColor: colors.primary,
                  borderRadius: radius.md,
                },
              ]}
            >
              <Text style={styles.brandBadgeText}>हि</Text>
            </View>

            <Text style={[styles.mainTitle, { color: colors.text }]}>
              Choose Your Account Type
            </Text>
            <Text style={[styles.subTitle, { color: colors.textSecondary }]}>
              Select how you would like to use Hisaab today. You can always switch or upgrade your
              profile later.
            </Text>
          </View>

          {errorMsg && (
            <View style={styles.alertContainer}>
              <AlertBanner
                variant="error"
                message={errorMsg}
                onClose={() => setErrorMsg(null)}
              />
            </View>
          )}

          {/* Cards Container (2 columns on tablet/desktop, stacked on mobile) */}
          <View style={[styles.cardsContainer, isWide && styles.cardsContainerWide]}>
            {/* Customer Option Card */}
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                Keyboard.dismiss();
                setSelectedType('CUSTOMER');
              }}
              style={[
                styles.choiceCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: selectedType === 'CUSTOMER' ? colors.primary : colors.border,
                  borderWidth: selectedType === 'CUSTOMER' ? 2 : 1,
                  borderRadius: radius.lg,
                },
                selectedType === 'CUSTOMER' && {
                  backgroundColor: isDark ? 'rgba(200, 16, 46, 0.08)' : '#FFF6F7',
                },
                shadows.sm,
              ]}
            >
              <View style={styles.cardHeader}>
                <View
                  style={[
                    styles.iconCircle,
                    {
                      backgroundColor:
                        selectedType === 'CUSTOMER'
                          ? colors.primary
                          : isDark
                          ? 'rgba(255,255,255,0.08)'
                          : '#F1F5F9',
                    },
                  ]}
                >
                  <Icon
                    name="wallet"
                    size={24}
                    color={selectedType === 'CUSTOMER' ? '#FFFFFF' : colors.textSecondary}
                  />
                </View>

                <View style={styles.cardTitleArea}>
                  <View style={styles.titleRow}>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>Customer</Text>
                    <View
                      style={[
                        styles.roleTag,
                        {
                          backgroundColor:
                            selectedType === 'CUSTOMER'
                              ? isDark
                                ? 'rgba(200, 16, 46, 0.25)'
                                : '#FFE4E6'
                              : isDark
                              ? 'rgba(255,255,255,0.06)'
                              : '#EDF2F7',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.roleTagText,
                          {
                            color:
                              selectedType === 'CUSTOMER'
                                ? colors.primary
                                : colors.textSecondary,
                          },
                        ]}
                      >
                        Personal
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.cardDescription, { color: colors.textSecondary }]}>
                    Track your personal credit balance and view digital statements across stores.
                  </Text>
                </View>

                {/* Radio selection indicator */}
                <View
                  style={[
                    styles.radioButton,
                    {
                      borderColor: selectedType === 'CUSTOMER' ? colors.primary : colors.border,
                    },
                  ]}
                >
                  {selectedType === 'CUSTOMER' && (
                    <View style={[styles.radioButtonInner, { backgroundColor: colors.primary }]} />
                  )}
                </View>
              </View>

              <View
                style={[
                  styles.divider,
                  { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E8ECF2' },
                ]}
              />

              {/* Feature Checklist */}
              <View style={styles.featureList}>
                <View style={styles.featureItem}>
                  <Icon name="check-circle" size={16} color={colors.success} />
                  <Text style={[styles.featureText, { color: colors.text }]}>
                    Track Udhaar & payments across all registered shops
                  </Text>
                </View>
                <View style={styles.featureItem}>
                  <Icon name="check-circle" size={16} color={colors.success} />
                  <Text style={[styles.featureText, { color: colors.text }]}>
                    Instant digital transaction statements & download receipts
                  </Text>
                </View>
                <View style={styles.featureItem}>
                  <Icon name="check-circle" size={16} color={colors.success} />
                  <Text style={[styles.featureText, { color: colors.text }]}>
                    One-tap discrepancy reporting & disputes
                  </Text>
                </View>
                <View style={styles.featureItem}>
                  <Icon name="check-circle" size={16} color={colors.success} />
                  <Text style={[styles.featureText, { color: colors.text }]}>
                    CUSTOMER role only (Safe & lightweight)
                  </Text>
                </View>
              </View>
            </TouchableOpacity>

            {/* Shop Owner Option Card */}
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                Keyboard.dismiss();
                setSelectedType('SHOP_OWNER');
              }}
              style={[
                styles.choiceCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: selectedType === 'SHOP_OWNER' ? colors.primary : colors.border,
                  borderWidth: selectedType === 'SHOP_OWNER' ? 2 : 1,
                  borderRadius: radius.lg,
                },
                selectedType === 'SHOP_OWNER' && {
                  backgroundColor: isDark ? 'rgba(200, 16, 46, 0.08)' : '#FFF6F7',
                },
                shadows.sm,
              ]}
            >
              <View style={styles.cardHeader}>
                <View
                  style={[
                    styles.iconCircle,
                    {
                      backgroundColor:
                        selectedType === 'SHOP_OWNER'
                          ? colors.primary
                          : isDark
                          ? 'rgba(255,255,255,0.08)'
                          : '#F1F5F9',
                    },
                  ]}
                >
                  <Icon
                    name="store"
                    size={24}
                    color={selectedType === 'SHOP_OWNER' ? '#FFFFFF' : colors.textSecondary}
                  />
                </View>

                <View style={styles.cardTitleArea}>
                  <View style={styles.titleRow}>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>Shop Owner</Text>
                    <View
                      style={[
                        styles.roleTag,
                        {
                          backgroundColor:
                            selectedType === 'SHOP_OWNER'
                              ? isDark
                                ? 'rgba(200, 16, 46, 0.25)'
                                : '#FFE4E6'
                              : isDark
                              ? 'rgba(255,255,255,0.06)'
                              : '#EDF2F7',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.roleTagText,
                          {
                            color:
                              selectedType === 'SHOP_OWNER'
                                ? colors.primary
                                : colors.textSecondary,
                          },
                        ]}
                      >
                        Business
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.cardDescription, { color: colors.textSecondary }]}>
                    Record customer credit, accept payments, and manage store books.
                  </Text>
                </View>

                {/* Radio selection indicator */}
                <View
                  style={[
                    styles.radioButton,
                    {
                      borderColor: selectedType === 'SHOP_OWNER' ? colors.primary : colors.border,
                    },
                  ]}
                >
                  {selectedType === 'SHOP_OWNER' && (
                    <View style={[styles.radioButtonInner, { backgroundColor: colors.primary }]} />
                  )}
                </View>
              </View>

              <View
                style={[
                  styles.divider,
                  { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E8ECF2' },
                ]}
              />

              {/* Feature Checklist */}
              <View style={styles.featureList}>
                <View style={styles.featureItem}>
                  <Icon name="check-circle" size={16} color={colors.success} />
                  <Text style={[styles.featureText, { color: colors.text }]}>
                    Full Dual Access: Holds both SHOP_OWNER & CUSTOMER roles
                  </Text>
                </View>
                <View style={styles.featureItem}>
                  <Icon name="check-circle" size={16} color={colors.success} />
                  <Text style={[styles.featureText, { color: colors.text }]}>
                    Record customer credit (Udhaar) & received payments
                  </Text>
                </View>
                <View style={styles.featureItem}>
                  <Icon name="check-circle" size={16} color={colors.success} />
                  <Text style={[styles.featureText, { color: colors.text }]}>
                    Multi-store management, statements & automated reminders
                  </Text>
                </View>
                <View style={styles.featureItem}>
                  <Icon name="check-circle" size={16} color={colors.success} />
                  <Text style={[styles.featureText, { color: colors.text }]}>
                    Switch between Shop Owner and Customer mode anytime
                  </Text>
                </View>
              </View>

              {/* Optional inline store name input when Shop Owner is chosen */}
              {selectedType === 'SHOP_OWNER' && (
                <View style={styles.storeNameInputContainer}>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                    Store / Business Name (Optional)
                  </Text>
                  <TextInput
                    style={[
                      styles.textInput,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                        borderRadius: radius.md,
                      },
                    ]}
                    placeholder="e.g. Ramesh Kirana & General Store"
                    placeholderTextColor={isDark ? '#64748B' : '#A0AEC0'}
                    value={shopName}
                    onChangeText={setShopName}
                    onFocus={() => handleInputFocus(650)}
                    maxLength={100}
                  />
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* User Name Field (Common) */}
          <View
            style={[
              styles.nameSection,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.lg,
              },
              shadows.sm,
            ]}
          >
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
              Your Display Name (Optional)
            </Text>
            <TextInput
              style={[
                styles.textInput,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  color: colors.text,
                  borderRadius: radius.md,
                },
              ]}
              placeholder="e.g. Sunil Kumar"
              placeholderTextColor={isDark ? '#64748B' : '#A0AEC0'}
              value={userName}
              onChangeText={setUserName}
              onFocus={() => handleInputFocus(750)}
              maxLength={100}
            />
          </View>

          {/* Confirm Button */}
          <View style={styles.actionContainer}>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={loading}
              onPress={handleConfirmSelection}
              style={[
                styles.primaryButton,
                {
                  backgroundColor: colors.primary,
                  borderRadius: radius.md,
                  opacity: loading ? 0.75 : 1,
                },
                shadows.md,
              ]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {selectedType === 'SHOP_OWNER'
                    ? 'Get Started as Shop Owner'
                    : 'Get Started as Customer'}
                </Text>
              )}
            </TouchableOpacity>

            <Text style={[styles.footerNotice, { color: colors.textSecondary }]}>
              {selectedType === 'SHOP_OWNER'
                ? 'Your account will receive full Shop Owner and Customer privileges.'
                : 'Your account will be configured with Customer ledger tracking.'}
            </Text>
          </View>
        </View>
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    flexGrow: 1,
  },
  mainCardWrapper: {
    width: '100%',
  },
  headerContainer: {
    alignItems: 'center',
    marginBottom: 24,
    paddingHorizontal: 8,
  },
  brandBadge: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  brandBadgeText: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif-medium',
  },
  mainTitle: {
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  subTitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 480,
  },
  alertContainer: {
    marginBottom: 16,
  },
  cardsContainer: {
    flexDirection: 'column',
    gap: 16,
    marginBottom: 16,
  },
  cardsContainerWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  choiceCard: {
    flex: 1,
    padding: 20,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  cardTitleArea: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  roleTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  roleTagText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  cardDescription: {
    fontSize: 13,
    lineHeight: 18,
  },
  radioButton: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
    marginTop: 2,
  },
  radioButtonInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  divider: {
    height: 1,
    marginVertical: 14,
  },
  featureList: {
    gap: 8,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  featureText: {
    fontSize: 12.5,
    lineHeight: 17,
    flex: 1,
  },
  storeNameInputContainer: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(200, 16, 46, 0.15)',
  },
  nameSection: {
    padding: 18,
    borderWidth: 1,
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  textInput: {
    borderWidth: 1,
    height: 44,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  actionContainer: {
    alignItems: 'center',
  },
  primaryButton: {
    width: '100%',
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  footerNotice: {
    fontSize: 12,
    marginTop: 10,
    textAlign: 'center',
  },
});
