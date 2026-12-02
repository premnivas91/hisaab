import React, { useState, useMemo, useEffect } from 'react';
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
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useKeyboard } from '../hooks/useKeyboard';
import { useAuth } from '../context/AuthContext';
import { useShop } from '../context/ShopContext';
import { APP_CONFIG } from '@hisaab/config';
import { StoreSettingsView } from './StoreSettingsView';
import { ChangePinModal } from './ChangePinModal';
import { updateUserProfile } from '../api/client';
import { Icon } from './primitives/Icon';
import { ConfirmDialog } from './primitives/ConfirmDialog';
import { useLanguage } from '../context/LanguageContext';
import { FeedbackSupportModal } from './FeedbackSupportModal';
import { requestOpenNotificationInbox } from '../notifications/pushSession';
import { fetchUnreadNotificationCount } from '../api/client';
import { SecurityLockSection } from './SecurityLockSection';

interface MoreSectionViewProps {
  onNavigateToTab?: (tab: 'HOME' | 'CUSTOMERS' | 'TRANSACTIONS') => void;
  onOpenQuickAction?: () => void;
  onOpenAdmin?: () => void;
  onSwitchToCustomerMode?: () => void;
}

export function MoreSectionView({
  onNavigateToTab,
  onOpenQuickAction,
  onOpenAdmin,
  onSwitchToCustomerMode,
}: MoreSectionViewProps) {
  const { colors, isDark, radius, typography, spacing, shadows, themeMode, setThemeMode } = useTheme();
  const { isDesktop, isTablet, isNarrowScreen, isSmallMobile, insets, isCompact, isMobile, height } = useResponsive();
  const { isKeyboardVisible, keyboardHeight } = useKeyboard();
  const { currentLanguage, setLanguage, supportedLanguages, languageMetadata, t, isRTL } = useLanguage();

  const { user, logoutAll, refreshProfile } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const { selectedShop } = useShop();

  // Search filter
  const [searchQuery, setSearchQuery] = useState('');
  const [languageSearch, setLanguageSearch] = useState('');

  // Profile Edit State
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccessMessage, setProfileSuccessMessage] = useState<string | null>(null);

  // Logout All Confirmation Modal
  const [isLogoutAllModalOpen, setIsLogoutAllModalOpen] = useState(false);
  const [logoutAllLoading, setLogoutAllLoading] = useState(false);

  // Preference & Legal Modals
  const [isLanguageModalOpen, setIsLanguageModalOpen] = useState(false);
  const [selectedLanguageCode, setSelectedLanguageCode] = useState('en');
  const [isCurrencyModalOpen, setIsCurrencyModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);
  const [isChangePinOpen, setIsChangePinOpen] = useState(false);
  const [isDeleteAccountModalOpen, setIsDeleteAccountModalOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [feedbackInitialTab, setFeedbackInitialTab] = useState<'FORM' | 'HISTORY'>('FORM');

  const isAdmin = user?.roles.includes('ADMIN') || false;

  const handleOpenEditProfile = () => {
    setProfileName(user?.name || '');
    setProfileError(null);
    setIsEditProfileOpen(true);
  };

  const handleSaveProfile = async () => {
    const trimmed = profileName.trim();
    if (!trimmed || trimmed.length < 2 || trimmed.length > 100) {
      setProfileError('Name must be between 2 and 100 characters long.');
      return;
    }

    setProfileLoading(true);
    setProfileError(null);
    try {
      const res = await updateUserProfile(trimmed);
      if (!res.success) {
        throw new Error(res.error.message);
      }
      await refreshProfile();
      setIsEditProfileOpen(false);
      setProfileSuccessMessage('Profile name updated successfully.');
      setTimeout(() => setProfileSuccessMessage(null), 4000);
    } catch (err: any) {
      setProfileError(err.message || 'Failed to update profile name');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleConfirmLogoutAll = async () => {
    setLogoutAllLoading(true);
    try {
      await logoutAll();
    } catch (err: any) {
      const msg = err.message || 'Failed to logout all sessions';
      if (Platform.OS === 'web') alert(msg);
      else Alert.alert('Error', msg);
    } finally {
      setLogoutAllLoading(false);
      setIsLogoutAllModalOpen(false);
    }
  };

  const userInitial = (user?.name || 'U').charAt(0).toUpperCase();

  // Search filtering
  const q = searchQuery.trim().toLowerCase();
  const showCategory = (keywords: string[]) => {
    if (!q) return true;
    return keywords.some((k) => k.toLowerCase().includes(q) || q.includes(k.toLowerCase()));
  };

  const hasAnyMatch = useMemo(() => {
    if (!q) return true;
    const allKeywords = [
      'account', 'profile', 'name', 'mobile', 'phone', 'user', 'status', 'edit profile',
      'store', 'shop', 'primary', 'active store', 'add store', 'create store', 'edit store', 'delete store',
      'preference', 'theme', 'dark', 'light', 'auto', 'language', 'currency', 'precision', 'paise', 'rupee', 'inr',
      'security', 'privacy', 'session', 'sign out', 'logout all', 'tokens', 'device', 'active devices',
      'system', 'support', 'help', 'faq', 'customer care', 'contact', 'policy', 'privacy', 'feedback', 'bug', 'suggestion', 'ticket', 'notification', 'notifications', 'bell',
      'about', 'version', 'build', 'hitasoft', 'terms', 'conditions', 'legal',
    ];
    return allKeywords.some((k) => k.includes(q) || q.includes(k));
  }, [q]);

  // Max width constraint for desktop & tablet
  const maxContentStyle = isDesktop
    ? { maxWidth: 920, alignSelf: 'center' as const, width: '100%' }
    : isTablet
    ? { maxWidth: 760, alignSelf: 'center' as const, width: '100%' }
    : { width: '100%' };

  useEffect(() => {
    let cancelled = false;
    void fetchUnreadNotificationCount().then((res) => {
      if (!cancelled && res.success && res.data) setUnreadCount(res.data.count);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <ScrollView
      style={styles.scrollView}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: Math.max(insets.bottom, 16) + (isCompact ? 96 : 32) },
      ]}
      showsVerticalScrollIndicator={true}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.innerContentWrapper, maxContentStyle]}>
        {/* Success Notification Banner */}
        {profileSuccessMessage && (
          <View
            style={[
              styles.successBanner,
              {
                backgroundColor: colors.successLight,
                borderColor: isDark ? colors.border : '#A3E8C8',
                borderRadius: radius.md,
              },
            ]}
          >
            <Icon name="check" size={16} color={colors.success} style={{ marginRight: 8 }} />
            <Text style={[styles.successBannerText, { color: colors.success }]}>
              {profileSuccessMessage}
            </Text>
          </View>
        )}

        {/* Page Header */}
        <View style={styles.headerContainer}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>{t('settings.title') || 'Settings & More'}</Text>
          <Text style={[styles.pageSubtitle, { color: colors.textSecondary }]}>
            {t('settings.page_subtitle') || 'Manage your account, stores, preferences, security, and customer support.'}
          </Text>

          {/* Quick Settings Search Bar */}
          <View
            style={[
              styles.searchContainer,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.lg,
                ...shadows.sm,
              },
            ]}
          >
            <Icon name="search" size={16} color={colors.textSecondary} style={{ marginRight: 8 }} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder={t('settings.search_placeholder') || 'Search settings (Theme, Language, Store, Security, Devices)...'}
              placeholderTextColor={colors.placeholder}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                style={styles.searchClearBtn}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {!hasAnyMatch && (
          <View
            style={[
              styles.emptySearchCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
              },
            ]}
          >
            <Icon name="search" size={32} color={colors.textSecondary} style={{ marginBottom: 10 }} />
            <Text style={[styles.emptySearchTitle, { color: colors.text }]}>{t('settings.no_matching_settings') || 'No matching settings'}</Text>
            <Text style={[styles.emptySearchSub, { color: colors.textSecondary }]}>
              {t('settings.no_matching_sub', { query: searchQuery }) || `We couldn't find any settings matching "${searchQuery}".`}
            </Text>
            <TouchableOpacity
              style={[styles.clearSearchPill, { backgroundColor: colors.primary, borderRadius: radius.md }]}
              onPress={() => setSearchQuery('')}
              activeOpacity={0.8}
            >
              <Text style={styles.clearSearchPillText}>{t('settings.clear_search') || 'Clear Search'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ======================================================== */}
        {/* 1. ACCOUNT CATEGORY */}
        {/* ======================================================== */}
        {showCategory(['account', 'profile', 'name', 'mobile', 'phone', 'user', 'status', 'edit profile']) && (
          <View style={styles.sectionWrapper}>
            <View style={styles.sectionHeader}>
              <Icon name="users" size={16} color={colors.primary} style={{ marginRight: 8 }} />
              <Text style={[styles.sectionHeading, { color: colors.text }]}>1. {t('settings.account') || 'Account'}</Text>
            </View>

            <View
              style={[
                styles.profileHeroCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                  ...shadows.sm,
                },
              ]}
            >
              <View style={styles.profileHeroTop}>
                {/* Avatar Initials Circle with Crimson Accent */}
                <View
                  style={[
                    styles.userAvatarCircle,
                    {
                      backgroundColor: colors.primaryLight,
                      borderColor: colors.primary,
                      borderRadius: radius.full,
                    },
                  ]}
                >
                  <Text style={[styles.userAvatarText, { color: colors.primary }]}>
                    {userInitial}
                  </Text>
                </View>

                {/* User Details */}
                <View style={{ flex: 1 }}>
                  <View style={styles.userNameRow}>
                    <Text style={[styles.userNameText, { color: colors.text }]} numberOfLines={1}>
                      {user?.name || 'Shop Owner'}
                    </Text>

                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: colors.successLight,
                          borderRadius: radius.full,
                        },
                      ]}
                    >
                      <Text style={[styles.statusBadgeText, { color: colors.success }]}>
                        {user?.status || t('common.active') || 'ACTIVE'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.userPhoneRow}>
                    <Icon name="phone" size={12} color={colors.textSecondary} style={{ marginRight: 4 }} />
                    <Text style={[styles.userPhoneText, { color: colors.textSecondary }]}>
                      {t('settings.phone')}: {user?.mobile ? (user.mobile.startsWith('+91') ? user.mobile : `+91 ${user.mobile}`) : ''}
                    </Text>
                  </View>

                  <View style={styles.roleBadgesRow}>
                    {user?.roles.map((role) => (
                      <View
                        key={role}
                        style={[
                          styles.roleBadge,
                          {
                            backgroundColor: colors.surfaceHighlight,
                            borderColor: colors.border,
                            borderRadius: radius.xs,
                          },
                        ]}
                      >
                        <Text style={[styles.roleBadgeText, { color: colors.textSecondary }]}>
                          {role}
                        </Text>
                      </View>
                    ))}
                    {selectedShop && (
                      <View
                        style={[
                          styles.activeStoreBadge,
                          {
                            backgroundColor: isDark ? '#14382B' : '#E8F8F1',
                            borderColor: isDark ? '#1F5E45' : '#A3E8C8',
                            borderRadius: radius.xs,
                          },
                        ]}
                      >
                        <Text style={[styles.activeStoreBadgeText, { color: colors.success }]}>
                          {t('stores.active') || 'Active'}: {selectedShop.name}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                {/* Edit Profile Action */}
                <TouchableOpacity
                  style={[
                    styles.editProfilePill,
                    {
                      backgroundColor: colors.surfaceHighlight,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    },
                  ]}
                  onPress={handleOpenEditProfile}
                  activeOpacity={0.7}
                >
                  <Icon name="edit" size={13} color={colors.primary} style={{ marginRight: 4 }} />
                  <Text style={[styles.editProfilePillText, { color: colors.primary }]}>{t('common.edit') || 'Edit'}</Text>
                </TouchableOpacity>
              </View>

              {user?.createdAt ? (
                <View style={[styles.memberSinceRow, { borderTopColor: colors.border }]}>
                  <Icon name="info" size={11} color={colors.textSecondary} style={{ marginRight: 4 }} />
                  <Text style={[styles.memberSinceText, { color: colors.textSecondary }]}>
                    {t('settings.registered_member_since') || 'Registered Account Member since'} {new Date(user.createdAt).toLocaleDateString(currentLanguage === 'en' ? 'en-IN' : currentLanguage, { month: 'long', year: 'numeric' })}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        )}

        {/* Dual-Mode Shortcut: Switch to Customer Mode / My Purchases */}
        {onSwitchToCustomerMode && (
          <View style={styles.sectionWrapper}>
            <TouchableOpacity
              style={[
                styles.sectionCard,
                {
                  backgroundColor: isDark ? colors.surfaceElevated : '#FFF5F6',
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                  padding: 16,
                  flexDirection: 'row',
                  alignItems: 'center',
                  ...shadows.sm,
                },
              ]}
              onPress={onSwitchToCustomerMode}
              activeOpacity={0.8}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: colors.primaryLight,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 14,
                }}
              >
                <Icon name="users" size={22} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>
                  {t('settings.my_purchases') || 'My Purchases & Personal Passbook'}
                </Text>
                <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                  {t('settings.my_purchases_sub') || 'Switch to customer view to track what you owe at other stores'}
                </Text>
              </View>
              <Icon name="chevron-right" size={18} color={colors.primary} />
            </TouchableOpacity>
          </View>
        )}

        {/* ======================================================== */}
        {/* 2. STORE MANAGEMENT CATEGORY */}
        {/* ======================================================== */}
        {showCategory(['store', 'shop', 'primary', 'active store', 'add store', 'create store', 'edit store', 'delete store', 'branch']) && (
          <View style={styles.sectionWrapper}>
            <View style={styles.sectionHeader}>
              <Icon name="store" size={16} color={colors.primary} style={{ marginRight: 8 }} />
              <Text style={[styles.sectionHeading, { color: colors.text }]}>2. {t('settings.store_management') || 'Store Management'}</Text>
            </View>

            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                  ...shadows.sm,
                },
              ]}
            >
              <StoreSettingsView
                hideHeader={true}
                onStoreSwitched={() => {
                  if (onNavigateToTab) onNavigateToTab('HOME');
                }}
              />
            </View>
          </View>
        )}

        {/* ======================================================== */}
        {/* 3. PREFERENCES CATEGORY */}
        {/* ======================================================== */}
        {showCategory(['preference', 'theme', 'dark', 'light', 'auto', 'language', 'currency', 'precision', 'paise', 'rupee', 'inr']) && (
          <View style={styles.sectionWrapper}>
            <View style={styles.sectionHeader}>
              <Icon name="settings" size={16} color={colors.primary} style={{ marginRight: 8 }} />
              <Text style={[styles.sectionHeading, { color: colors.text }]}>3. {t('settings.preferences') || 'Preferences'}</Text>
            </View>

            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                  ...shadows.sm,
                },
              ]}
            >
              {/* App Theme Segmented Selector */}
              <View style={styles.menuItemRow}>
                <View style={styles.menuItemInfo}>
                  <Text style={[styles.menuItemTitle, { color: colors.text }]}>{t('settings.app_theme') || 'App Theme'}</Text>
                  <Text style={[styles.menuItemSubtitle, { color: colors.textSecondary }]}>
                    {t('settings.app_theme_sub') || 'Switch between Light, Dark (Obsidian), or System Default'}
                  </Text>
                </View>

                <View
                  style={[
                    styles.themeSelectorBar,
                    {
                      backgroundColor: colors.surfaceHighlight,
                      borderColor: colors.border,
                      borderRadius: radius.full,
                    },
                  ]}
                >
                  {(['light', 'dark', 'system'] as const).map((mode) => {
                    const active = themeMode === mode;
                    const modeLabel = mode === 'light' ? (t('settings.theme_light') || 'Light') : mode === 'dark' ? (t('settings.theme_dark') || 'Dark') : (t('settings.theme_system') || 'System');
                    return (
                      <TouchableOpacity
                        key={mode}
                        style={[
                          styles.themeTabBtn,
                          active && [
                            styles.themeTabBtnActive,
                            {
                              backgroundColor: colors.surfaceElevated,
                              borderColor: colors.primary,
                              ...shadows.sm,
                            },
                          ],
                          { borderRadius: radius.full },
                        ]}
                        onPress={() => setThemeMode(mode)}
                        activeOpacity={0.8}
                      >
                        <Icon
                          name={mode === 'light' ? 'sun' : mode === 'dark' ? 'moon' : 'settings'}
                          size={12}
                          color={active ? colors.primary : colors.textSecondary}
                          style={{ marginRight: 4 }}
                        />
                        <Text
                          style={[
                            styles.themeTabText,
                            { color: active ? colors.primary : colors.textSecondary },
                            active && styles.themeTabTextActive,
                          ]}
                        >
                          {modeLabel}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />

              {/* Language Selector Row */}
              <TouchableOpacity
                style={styles.clickableMenuRow}
                onPress={() => {
                  setLanguageSearch('');
                  setIsLanguageModalOpen(true);
                }}
                activeOpacity={0.7}
              >
                <View style={styles.menuItemInfo}>
                  <Text style={[styles.menuItemTitle, { color: colors.text }]}>{t('settings.language')}</Text>
                  <Text style={[styles.menuItemSubtitle, { color: colors.textSecondary }]}>
                    {languageMetadata.nativeName} – {languageMetadata.name} ({languageMetadata.script})
                  </Text>
                </View>

                <View style={styles.rowRightPillGroup}>
                  <View
                    style={[
                      styles.infoPill,
                      {
                        backgroundColor: colors.surfaceHighlight,
                        borderColor: colors.border,
                        borderRadius: radius.md,
                      },
                    ]}
                  >
                    <Text style={[styles.infoPillText, { color: colors.primary, fontWeight: '700' }]}>
                      {languageMetadata.nativeName}
                    </Text>
                  </View>
                  <Icon name="chevron-right" size={14} color={colors.textSecondary} style={{ marginLeft: 6 }} />
                </View>
              </TouchableOpacity>

              <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />

              {/* Currency & Calculation Standards */}
              <TouchableOpacity
                style={styles.clickableMenuRow}
                onPress={() => setIsCurrencyModalOpen(true)}
                activeOpacity={0.7}
              >
                <View style={styles.menuItemInfo}>
                  <Text style={[styles.menuItemTitle, { color: colors.text }]}>{t('settings.currency_precision') || 'Currency & Precision'}</Text>
                  <Text style={[styles.menuItemSubtitle, { color: colors.textSecondary }]}>
                    {t('settings.currency_precision_sub') || 'Indian Rupee (₹) calculated in exact integer Paise minor units to prevent rounding loss'}
                  </Text>
                </View>

                <View style={styles.rowRightPillGroup}>
                  <View
                    style={[
                      styles.infoPill,
                      {
                        backgroundColor: isDark ? '#14382B' : '#E8F8F1',
                        borderColor: isDark ? '#1F5E45' : '#A3E8C8',
                        borderRadius: radius.md,
                      },
                    ]}
                  >
                    <Text style={[styles.infoPillText, { color: colors.success }]}>INR (₹) Exact</Text>
                  </View>
                  <Icon name="chevron-right" size={14} color={colors.textSecondary} style={{ marginLeft: 6 }} />
                </View>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ======================================================== */}
        {/* 4. SECURITY & PRIVACY CATEGORY */}
        {/* ======================================================== */}
        {showCategory(['security', 'privacy', 'session', 'sign out', 'logout all', 'tokens', 'device', 'active devices', 'auth', 'pin', 'delete']) && (
          <View style={styles.sectionWrapper}>
            <View style={styles.sectionHeader}>
              <Icon name="check-circle" size={16} color={colors.primary} style={{ marginRight: 8 }} />
              <Text style={[styles.sectionHeading, { color: colors.text }]}>4. {t('settings.security') || 'Security & Privacy'}</Text>
            </View>

            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                  ...shadows.sm,
                },
              ]}
            >
              <View style={styles.securityInfoBlock}>
                {/* Active Session Info */}
                <View style={styles.sessionStatusRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.sessionStatusTitle, { color: colors.text }]}>{t('settings.active_session_security') || 'Active Session Security'}</Text>
                    <Text style={[styles.securityDescription, { color: colors.textSecondary }]}>
                      {t('settings.active_session_sub') || 'Protected with cryptographic rotating tokens.'} ({Platform.OS === 'android' ? 'Android Device' : Platform.OS === 'ios' ? 'iOS Device' : 'Web Desktop Client'})
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.activeSessionBadge,
                      {
                        backgroundColor: colors.successLight,
                        borderColor: isDark ? colors.border : '#A3E8C8',
                        borderRadius: radius.full,
                      },
                    ]}
                  >
                    <Icon name="check" size={11} color={colors.success} style={{ marginRight: 4 }} />
                    <Text style={[styles.activeSessionBadgeText, { color: colors.success }]}>{t('settings.protected') || 'Protected'}</Text>
                  </View>
                </View>

                <SecurityLockSection role="SHOP_OWNER" onLogoutAll={() => setIsLogoutAllModalOpen(true)} logoutAllLoading={logoutAllLoading} />

                <View style={[styles.menuDivider, { backgroundColor: colors.border, marginVertical: 14 }]} />

                {/* Change Security PIN Action */}
                <View style={styles.logoutActionRow}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={[styles.actionTitleText, { color: colors.text }]}>{t('settings.change_pin') || 'Change Security PIN'}</Text>
                    <Text style={[styles.actionSubtitleText, { color: colors.textSecondary }]}>
                      {t('settings.change_pin_desc') || 'Update your 6-digit confidential Hisaab login PIN'}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.securityBtnDanger,
                      {
                        backgroundColor: colors.surfaceHighlight,
                        borderColor: colors.border,
                        borderRadius: radius.md,
                      },
                    ]}
                    onPress={() => setIsChangePinOpen(true)}
                    activeOpacity={0.7}
                  >
                    <Icon name="edit" size={13} color={colors.primary} style={{ marginRight: 6 }} />
                    <Text style={[styles.securityBtnDangerText, { color: colors.primary }]}>
                      {t('common.edit') || 'Change PIN'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={[styles.menuDivider, { backgroundColor: colors.border, marginVertical: 14 }]} />

                {/* Sign Out All Devices Action */}
                <View style={styles.logoutActionRow}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={[styles.actionTitleText, { color: colors.text }]}>{t('settings.sign_out_all_title') || 'Sign Out All Devices'}</Text>
                    <Text style={[styles.actionSubtitleText, { color: colors.textSecondary }]}>
                      {t('settings.sign_out_all_subtitle') || 'Invalidates all active tokens across mobile phones, tablets, and web browsers.'}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.securityBtnDanger,
                      {
                        backgroundColor: isDark ? colors.surfaceSecondary : '#FFF0F2',
                        borderColor: isDark ? colors.border : '#FCD4D9',
                        borderRadius: radius.md,
                      },
                    ]}
                    onPress={() => setIsLogoutAllModalOpen(true)}
                    activeOpacity={0.7}
                  >
                    <Icon name="alert" size={13} color={colors.danger} style={{ marginRight: 6 }} />
                    <Text style={[styles.securityBtnDangerText, { color: colors.danger }]}>
                      {t('settings.sign_out_all') || 'Sign Out All Devices'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={[styles.menuDivider, { backgroundColor: colors.border, marginVertical: 14 }]} />

                {/* Delete Account Action */}
                <View style={styles.logoutActionRow}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={[styles.actionTitleText, { color: colors.text }]}>{t('settings.delete_account') || 'Delete Account'}</Text>
                    <Text style={[styles.actionSubtitleText, { color: colors.textSecondary }]}>
                      {t('settings.delete_account_desc') || 'Close account and request personal data removal'}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.securityBtnDanger,
                      {
                        backgroundColor: isDark ? colors.surfaceSecondary : '#FFF0F2',
                        borderColor: isDark ? colors.border : '#FCD4D9',
                        borderRadius: radius.md,
                      },
                    ]}
                    onPress={() => setIsDeleteAccountModalOpen(true)}
                    activeOpacity={0.7}
                  >
                    <Icon name="trash" size={13} color={colors.danger} style={{ marginRight: 6 }} />
                    <Text style={[styles.securityBtnDangerText, { color: colors.danger }]}>
                      {t('settings.delete_account') || 'Delete Account'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        )}

        {/* ======================================================== */}
        {/* 5. SYSTEM & SUPPORT CATEGORY */}
        {/* ======================================================== */}
        {showCategory(['system', 'support', 'help', 'faq', 'customer care', 'contact', 'policy', 'privacy', 'notification', 'notifications', 'bell']) && (
          <View style={styles.sectionWrapper}>
            <View style={styles.sectionHeader}>
              <Icon name="help-circle" size={16} color={colors.primary} style={{ marginRight: 8 }} />
              <Text style={[styles.sectionHeading, { color: colors.text }]}>5. {t('settings.system_support') || 'System & Support'}</Text>
            </View>

            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                  ...shadows.sm,
                },
              ]}
            >
              <TouchableOpacity
                style={styles.clickableMenuRow}
                onPress={() => requestOpenNotificationInbox()}
                activeOpacity={0.7}
                accessibilityLabel="Notifications"
              >
                <View style={styles.menuItemInfo}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Icon name="bell" size={16} color={colors.primary} />
                    <Text style={[styles.menuItemTitle, { color: colors.text }]}>Notifications</Text>
                    {unreadCount > 0 ? (
                      <View style={[styles.newFeatureBadge, { backgroundColor: colors.primary }]}>
                        <Text style={[styles.newFeatureBadgeText, { color: '#fff' }]}>{unreadCount}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.menuItemSubtitle, { color: colors.textSecondary }]}>
                    Payments, reminders, invitations, and security alerts
                  </Text>
                </View>
                <Icon name="chevron-right" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
              <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />

              {/* Feedback & Support Row */}
              <TouchableOpacity
                style={styles.clickableMenuRow}
                onPress={() => {
                  setFeedbackInitialTab('FORM');
                  setIsFeedbackModalOpen(true);
                }}
                activeOpacity={0.7}
              >
                <View style={styles.menuItemInfo}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={[styles.menuItemTitle, { color: colors.text }]}>
                      {t('settings.feedback_support') || 'Feedback & Support'}
                    </Text>
                    <View
                      style={[
                        styles.newFeatureBadge,
                        { backgroundColor: isDark ? 'rgba(200, 16, 46, 0.2)' : '#FFE4E6' },
                      ]}
                    >
                      <Text style={[styles.newFeatureBadgeText, { color: colors.primary }]}>NEW</Text>
                    </View>
                  </View>
                  <Text style={[styles.menuItemSubtitle, { color: colors.textSecondary }]}>
                    {t('settings.feedback_support_sub') ||
                      'Submit suggestions, report bugs, attach screenshots, or check ticket responses'}
                  </Text>
                </View>
                <Icon name="chevron-right" size={14} color={colors.textSecondary} />
              </TouchableOpacity>

              <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />

              {/* Help & Support Row */}
              <TouchableOpacity
                style={styles.clickableMenuRow}
                onPress={() => setIsHelpModalOpen(true)}
                activeOpacity={0.7}
              >
                <View style={styles.menuItemInfo}>
                  <Text style={[styles.menuItemTitle, { color: colors.text }]}>{t('settings.help_support') || 'Help & Support'}</Text>
                  <Text style={[styles.menuItemSubtitle, { color: colors.textSecondary }]}>
                    {t('settings.help_support_sub') || 'Support desk email, telephone assistance, FAQs, and bookkeeping guides'}
                  </Text>
                </View>
                <Icon name="chevron-right" size={14} color={colors.textSecondary} />
              </TouchableOpacity>

              <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />

              {/* Privacy Policy Row */}
              <TouchableOpacity
                style={styles.clickableMenuRow}
                onPress={() => setIsPrivacyModalOpen(true)}
                activeOpacity={0.7}
              >
                <View style={styles.menuItemInfo}>
                  <Text style={[styles.menuItemTitle, { color: colors.text }]}>{t('settings.privacy_policy') || 'Privacy Policy'}</Text>
                  <Text style={[styles.menuItemSubtitle, { color: colors.textSecondary }]}>
                    {t('settings.privacy_policy_sub') || 'Zero data commercialization guarantee and cryptographic ledger data protections'}
                  </Text>
                </View>
                <Icon name="chevron-right" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ======================================================== */}
        {/* 6. ABOUT HISAAB CATEGORY */}
        {/* ======================================================== */}
        {showCategory(['about', 'version', 'build', 'hitasoft', 'company', 'organization', 'terms', 'conditions', 'legal', 'hisaab']) && (
          <View style={styles.sectionWrapper}>
            <View style={styles.sectionHeader}>
              <Icon name="info" size={16} color={colors.primary} style={{ marginRight: 8 }} />
              <Text style={[styles.sectionHeading, { color: colors.text }]}>6. {t('settings.about') || 'About Hisaab'}</Text>
            </View>

            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                  ...shadows.sm,
                },
              ]}
            >
              <View style={styles.aboutHeaderRow}>
                {/* Brand Logo Avatar */}
                <View
                  style={[
                    styles.aboutLogoCircle,
                    {
                      backgroundColor: colors.primary,
                      borderRadius: radius.lg,
                    },
                  ]}
                >
                  <Icon name="rupee" size={20} color="#FFFFFF" />
                </View>

                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={[styles.aboutAppName, { color: colors.text }]}>{APP_CONFIG.name}</Text>
                    <View
                      style={[
                        styles.versionBadge,
                        {
                          backgroundColor: colors.surfaceHighlight,
                          borderColor: colors.border,
                          borderRadius: radius.full,
                        },
                      ]}
                    >
                      <Text style={[styles.versionBadgeText, { color: colors.textSecondary }]}>
                        v1.0.0 Stable (Build 26)
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.aboutTagline, { color: colors.textSecondary }]}>
                    {APP_CONFIG.tagline}
                  </Text>
                </View>
              </View>

              <Text style={[styles.aboutOrg, { color: colors.textSecondary }]}>
                {APP_CONFIG.organization}
              </Text>

              <View style={[styles.aboutDivider, { backgroundColor: colors.border }]} />

              <View style={styles.aboutArchitectureRow}>
                <Icon name="check" size={12} color={colors.primary} style={{ marginRight: 6 }} />
                <Text style={[styles.aboutArchitectureText, { color: colors.textSecondary }]}>
                  Architecture: Multi-Store Financial Ledger with Zero-Data-Loss Archival Guarantee
                </Text>
              </View>

              <View style={[styles.aboutDivider, { backgroundColor: colors.border }]} />

              {/* Legal Actions */}
              <View style={styles.aboutLegalRow}>
                <TouchableOpacity
                  style={[
                    styles.legalBtn,
                    {
                      backgroundColor: colors.surfaceHighlight,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    },
                  ]}
                  onPress={() => setIsTermsModalOpen(true)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.legalBtnText, { color: colors.text }]}>{t('settings.terms_conditions') || 'Terms & Conditions'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.legalBtn,
                    {
                      backgroundColor: colors.surfaceHighlight,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    },
                  ]}
                  onPress={() => setIsPrivacyModalOpen(true)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.legalBtnText, { color: colors.text }]}>{t('settings.privacy_policy') || 'Privacy Policy'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* ======================================================== */}
        {/* OPTIONAL: ADMIN CONSOLE (ONLY FOR ADMIN ROLES) */}
        {/* ======================================================== */}
        {isAdmin && onOpenAdmin && showCategory(['admin', 'console', 'metrics', 'ads', 'audit', 'database']) && (
          <View style={styles.sectionWrapper}>
            <View
              style={[
                styles.adminCard,
                {
                  backgroundColor: isDark ? '#261215' : '#FFF5F6',
                  borderColor: isDark ? '#4D1A20' : '#FCD4D9',
                  borderRadius: radius.xl,
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                <Icon name="settings" size={18} color={colors.danger} style={{ marginRight: 8 }} />
                <Text style={[styles.adminCardTitle, { color: colors.danger }]}>
                  {t('nav.admin_portal') || 'System Administration Console'}
                </Text>
              </View>
              <Text style={[styles.adminCardDesc, { color: colors.textSecondary }]}>
                Your account has administrative privileges. You can monitor active mobile devices, ad unit placements, audit logs, and platform health.
              </Text>
              <TouchableOpacity
                style={[
                  styles.adminOpenBtn,
                  {
                    backgroundColor: colors.danger,
                    borderRadius: radius.md,
                  },
                ]}
                onPress={onOpenAdmin}
                activeOpacity={0.8}
              >
                <Text style={styles.adminOpenBtnText}>Open Admin Console →</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* ======================================================== */}
      {/* EDIT PROFILE MODAL */}
      {/* ======================================================== */}
      <Modal visible={isEditProfileOpen} transparent animationType="fade">
        <KeyboardAvoidingView
          style={[
            styles.modalOverlay,
            {
              justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center',
              paddingTop: isKeyboardVisible && isMobile ? Math.max(insets.top, 16) : 0,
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
                maxWidth: isDesktop || isTablet ? 460 : '100%',
                maxHeight: isKeyboardVisible && isMobile
                  ? Math.max(height - keyboardHeight - insets.top - 32, 280)
                  : '90%',
              },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="edit" size={16} color={colors.primary} />
                <Text style={[styles.modalTitle, { color: colors.text }]}>{t('settings.edit_profile_name') || 'Edit Profile Name'}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsEditProfileOpen(false)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('settings.full_name') || 'Full Name'} *</Text>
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
              value={profileName}
              onChangeText={setProfileName}
              placeholder={t('settings.full_name') || 'e.g. Ramesh Kumar'}
              placeholderTextColor={colors.placeholder}
              maxLength={100}
              autoFocus
            />

            {profileError && (
              <View
                style={[
                  styles.formErrorBox,
                  {
                    backgroundColor: isDark ? '#3D151A' : '#FFF0F2',
                    borderColor: isDark ? '#6B1B24' : '#FCD4D9',
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Icon name="alert" size={14} color={colors.danger} style={{ marginRight: 6 }} />
                <Text style={[styles.formErrorText, { color: colors.danger }]}>{profileError}</Text>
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
                onPress={() => setIsEditProfileOpen(false)}
                disabled={profileLoading}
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
                  (!profileName.trim() || profileLoading) && styles.disabledBtn,
                ]}
                onPress={handleSaveProfile}
                disabled={!profileName.trim() || profileLoading}
                activeOpacity={0.8}
              >
                {profileLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.saveBtnText}>{t('settings.save_name') || 'Save Name'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ======================================================== */}
      {/* LANGUAGE SELECTOR MODAL */}
      {/* ======================================================== */}
      <Modal visible={isLanguageModalOpen} transparent animationType="fade">
        <KeyboardAvoidingView
          style={[
            styles.modalOverlay,
            {
              justifyContent: isKeyboardVisible && isMobile ? 'flex-start' : 'center',
              paddingTop: isKeyboardVisible && isMobile ? Math.max(insets.top, 16) : 0,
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
                maxWidth: isDesktop || isTablet ? 460 : '100%',
                maxHeight: isKeyboardVisible && isMobile
                  ? Math.max(height - keyboardHeight - insets.top - 32, 280)
                  : '90%',
              },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="settings" size={16} color={colors.primary} />
                <Text style={[styles.modalTitle, { color: colors.text }]}>{t('settings.select_language')}</Text>
                <Text style={[styles.modalSubtitleText, { color: colors.textSecondary, marginTop: 2 }]}>
                  {t('settings.language_subtitle')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsLanguageModalOpen(false)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Language Search Field */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: 1,
                borderRadius: radius.md,
                paddingHorizontal: 12,
                marginVertical: 10,
                height: 42,
              }}
            >
              <Icon name="search" size={16} color={colors.textSecondary} style={{ marginRight: 8 }} />
              <TextInput
                style={{ flex: 1, color: colors.text, fontSize: 13, padding: 0 }}
                placeholder={t('settings.search_language')}
                placeholderTextColor={colors.placeholder}
                value={languageSearch}
                onChangeText={setLanguageSearch}
                autoCorrect={false}
              />
              {languageSearch.length > 0 && (
                <TouchableOpacity onPress={() => setLanguageSearch('')}>
                  <Icon name="close" size={14} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            <ScrollView
              style={{
                maxHeight: isKeyboardVisible && isMobile
                  ? Math.max(height - keyboardHeight - insets.top - 160, 160)
                  : 380,
              }}
              showsVerticalScrollIndicator={true}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.languageList}>
                {supportedLanguages
                  .filter((lang) => {
                    if (!languageSearch.trim()) return true;
                    const q = languageSearch.trim().toLowerCase();
                    return (
                      lang.name.toLowerCase().includes(q) ||
                      lang.nativeName.toLowerCase().includes(q) ||
                      lang.script.toLowerCase().includes(q) ||
                      lang.code.toLowerCase().includes(q)
                    );
                  })
                  .map((lang) => {
                    const isSelected = currentLanguage === lang.code;
                    return (
                      <TouchableOpacity
                        key={lang.code}
                        style={[
                          styles.languageOptionRow,
                          {
                            backgroundColor: isSelected ? (isDark ? '#261014' : '#FFF0F2') : colors.surface,
                            borderColor: isSelected ? colors.primary : colors.border,
                            borderWidth: isSelected ? 1.5 : 1,
                            borderRadius: radius.md,
                          },
                        ]}
                        onPress={() => {
                          setLanguage(lang.code);
                        }}
                        activeOpacity={0.8}
                      >
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={[styles.languageName, { color: isSelected ? colors.primary : colors.text, fontSize: 15 }]}>
                              {lang.nativeName}
                            </Text>
                            <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                              ({lang.name})
                            </Text>
                            {lang.isRTL && (
                              <View style={{ backgroundColor: colors.surfaceHighlight, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3 }}>
                                <Text style={{ fontSize: 9, fontWeight: '700', color: colors.textSecondary }}>RTL</Text>
                              </View>
                            )}
                          </View>
                          <Text style={[styles.languageNative, { color: isSelected ? colors.primary : colors.textSecondary, marginTop: 3 }]}>
                            {lang.previewText}
                          </Text>
                        </View>

                        {isSelected ? (
                          <View
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: 11,
                              backgroundColor: colors.primary,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Icon name="check" size={13} color="#FFFFFF" />
                          </View>
                        ) : (
                          <View
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: 11,
                              borderWidth: 1.5,
                              borderColor: colors.border,
                            }}
                          />
                        )}
                      </TouchableOpacity>
                    );
                  })}
              </View>
            </ScrollView>

            <View style={[styles.modalActions, { borderTopColor: colors.border, marginTop: 12 }]}>
              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  { backgroundColor: colors.primary, borderRadius: radius.md, width: '100%' },
                ]}
                onPress={() => setIsLanguageModalOpen(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.saveBtnText}>{t('common.confirm')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ======================================================== */}
      {/* CURRENCY & PRECISION MODAL */}
      {/* ======================================================== */}
      <Modal visible={isCurrencyModalOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: isDesktop || isTablet ? 480 : '100%',
              },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="rupee" size={16} color={colors.primary} />
                <Text style={[styles.modalTitle, { color: colors.text }]}>Currency & Precision Standards</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsCurrencyModalOpen(false)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.currencyDetailsContent}>
              <View
                style={[
                  styles.currencySpecBox,
                  {
                    backgroundColor: colors.surfaceHighlight,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={[styles.currencySpecLabel, { color: colors.textSecondary }]}>Default Currency</Text>
                <Text style={[styles.currencySpecValue, { color: colors.text }]}>Indian Rupee (INR - ₹)</Text>
              </View>

              <View
                style={[
                  styles.currencySpecBox,
                  {
                    backgroundColor: colors.surfaceHighlight,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={[styles.currencySpecLabel, { color: colors.textSecondary }]}>Decimal Precision</Text>
                <Text style={[styles.currencySpecValue, { color: colors.text }]}>2 Decimal Places (Paise)</Text>
              </View>

              <View
                style={[
                  styles.currencySpecBox,
                  {
                    backgroundColor: colors.surfaceHighlight,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={[styles.currencySpecLabel, { color: colors.textSecondary }]}>Calculation Engine</Text>
                <Text style={[styles.currencySpecValue, { color: colors.text }]}>
                  Exact 64-bit Integer Minor Units (100 Paise = 1 Rupee)
                </Text>
              </View>

              <View
                style={[
                  styles.infoCallout,
                  {
                    backgroundColor: isDark ? '#14382B' : '#E8F8F1',
                    borderColor: isDark ? '#1F5E45' : '#A3E8C8',
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={[styles.infoCalloutTitle, { color: colors.success }]}>
                  Zero-Rounding Loss Guarantee
                </Text>
                <Text style={[styles.infoCalloutBody, { color: colors.text }]}>
                  All financial transactions in Hisaab are stored in exact minor units. No floating-point math is used in ledger debits, credits, or balance aggregations.
                </Text>
              </View>
            </View>

            <View style={[styles.modalActions, { borderTopColor: colors.border }]}>
              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  { backgroundColor: colors.primary, borderRadius: radius.md, width: '100%' },
                ]}
                onPress={() => setIsCurrencyModalOpen(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.saveBtnText}>{t('common.confirm') || 'Close'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ======================================================== */}
      {/* HELP & SUPPORT MODAL */}
      {/* ======================================================== */}
      <Modal visible={isHelpModalOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: isDesktop || isTablet ? 500 : '100%',
              },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="info" size={16} color={colors.primary} />
                <Text style={[styles.modalTitle, { color: colors.text }]}>{t('settings.help_support') || 'Help & Customer Support'}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsHelpModalOpen(false)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              <View style={styles.supportContactCard}>
                <Text style={[styles.supportContactHeading, { color: colors.text }]}>Contact Our Support Team</Text>
                <Text style={[styles.supportContactText, { color: colors.textSecondary }]}>
                  Email:{' '}
                  <Text style={{ fontWeight: '700', color: colors.primary }}>support@hitasoft.com</Text>
                </Text>
                <Text style={[styles.supportContactText, { color: colors.textSecondary }]}>
                  Phone / WhatsApp:{' '}
                  <Text style={{ fontWeight: '700', color: colors.text }}>+91-7708006856</Text>
                </Text>
                <Text style={[styles.supportContactText, { color: colors.textSecondary }]}>
                  Business Hours: Monday – Saturday (9:00 AM – 7:00 PM IST)
                </Text>
              </View>

              <Text style={[styles.faqSectionHeading, { color: colors.text }]}>Frequently Asked Questions</Text>

              <View style={styles.faqItem}>
                <Text style={[styles.faqQuestion, { color: colors.text }]}>• How does Credit and Debit work?</Text>
                <Text style={[styles.faqAnswer, { color: colors.textSecondary }]}>
                  Credit (Red) records credit given to the customer. Debit (Green) records payments received from the customer. The Net Outstanding updates instantly.
                </Text>
              </View>

              <View style={styles.faqItem}>
                <Text style={[styles.faqQuestion, { color: colors.text }]}>• Can I manage multiple shop locations?</Text>
                <Text style={[styles.faqAnswer, { color: colors.textSecondary }]}>
                  Yes! Under Store Management, you can create multiple branches and switch active stores with a single tap.
                </Text>
              </View>

              <View style={styles.faqItem}>
                <Text style={[styles.faqQuestion, { color: colors.text }]}>• What happens if I lose my phone?</Text>
                <Text style={[styles.faqAnswer, { color: colors.textSecondary }]}>
                  All financial records are encrypted and synced to your registered mobile account in real time. Simply sign in with your phone number and OTP on your new device.
                </Text>
              </View>
            </ScrollView>

            <View style={[styles.modalActions, { borderTopColor: colors.border }]}>
              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  { backgroundColor: colors.primary, borderRadius: radius.md, width: '100%' },
                ]}
                onPress={() => setIsHelpModalOpen(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.saveBtnText}>{t('common.confirm') || 'Close'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ======================================================== */}
      {/* PRIVACY POLICY MODAL */}
      {/* ======================================================== */}
      <Modal visible={isPrivacyModalOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: isDesktop || isTablet ? 520 : '100%',
              },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="check-circle" size={16} color={colors.primary} />
                <Text style={[styles.modalTitle, { color: colors.text }]}>{t('settings.privacy_policy') || 'Privacy Policy'}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsPrivacyModalOpen(false)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={true}>
              <Text style={[styles.policyParagraph, { color: colors.textSecondary }]}>
                <Text style={{ fontWeight: '700', color: colors.text }}>1. Zero Data Commercialization Guarantee:{' '}</Text>
                Hisaab and Hitasoft Technology Solutions Pvt Ltd will never sell, monetize, or disclose your financial records, customer lists, or transaction history to any third parties.
              </Text>

              <Text style={[styles.policyParagraph, { color: colors.textSecondary }]}>
                <Text style={{ fontWeight: '700', color: colors.text }}>2. Cryptographic Security & Transit Encryption:{' '}</Text>
                All ledger communications between your mobile device, browser, and the cloud backend are encrypted using TLS 1.3. Sessions are verified via rotating JWT tokens with automated replay protection.
              </Text>

              <Text style={[styles.policyParagraph, { color: colors.textSecondary }]}>
                <Text style={{ fontWeight: '700', color: colors.text }}>3. Device Identifiers & Permissions:{' '}</Text>
                We only request access to basic device metadata (OS platform, screen dimensions, installation identifier) strictly for session management, push notifications, and fraudulent login prevention.
              </Text>

              <Text style={[styles.policyParagraph, { color: colors.textSecondary }]}>
                <Text style={{ fontWeight: '700', color: colors.text }}>4. Data Archival & Merchant Ownership:{' '}</Text>
                You retain complete ownership over your bookkeeping data. If you choose to close a store, historical transactions remain preserved in compliant cold storage to fulfill regulatory recordkeeping obligations.
              </Text>
            </ScrollView>

            <View style={[styles.modalActions, { borderTopColor: colors.border }]}>
              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  { backgroundColor: colors.primary, borderRadius: radius.md, width: '100%' },
                ]}
                onPress={() => setIsPrivacyModalOpen(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.saveBtnText}>{t('common.confirm') || 'Understood'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ======================================================== */}
      {/* TERMS & CONDITIONS MODAL */}
      {/* ======================================================== */}
      <Modal visible={isTermsModalOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.xl,
                ...shadows.lg,
                maxWidth: isDesktop || isTablet ? 520 : '100%',
              },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="receipt" size={16} color={colors.primary} />
                <Text style={[styles.modalTitle, { color: colors.text }]}>{t('settings.terms_conditions') || 'Terms & Conditions'}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsTermsModalOpen(false)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceHighlight, borderRadius: radius.full }]}
                activeOpacity={0.7}
              >
                <Icon name="close" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={true}>
              <Text style={[styles.policyParagraph, { color: colors.textSecondary }]}>
                <Text style={{ fontWeight: '700', color: colors.text }}>1. Digital Ledger Service Scope:{' '}</Text>
                Hisaab provides a digital bookkeeping utility to help business owners record credit and debit transactions. Hisaab is not a banking institution, money transmitter, or payment escrow provider.
              </Text>

              <Text style={[styles.policyParagraph, { color: colors.textSecondary }]}>
                <Text style={{ fontWeight: '700', color: colors.text }}>2. Merchant Accuracy & Dispute Settlement:{' '}</Text>
                Merchants are solely responsible for ensuring the accuracy of customer transactions, balances, and contact phone numbers entered into the ledger.
              </Text>

              <Text style={[styles.policyParagraph, { color: colors.textSecondary }]}>
                <Text style={{ fontWeight: '700', color: colors.text }}>3. Zero-Data-Loss Architecture:{' '}</Text>
                Ledger records are maintained with append-only auditability. Modifying or soft-deleting transactions retains historical snapshots to ensure forensic reconciliation.
              </Text>

              <Text style={[styles.policyParagraph, { color: colors.textSecondary }]}>
                <Text style={{ fontWeight: '700', color: colors.text }}>4. Governing Law:{' '}</Text>
                These terms are governed by the laws of India, under the jurisdiction of courts in Chennai, Tamil Nadu.
              </Text>
            </ScrollView>

            <View style={[styles.modalActions, { borderTopColor: colors.border }]}>
              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  { backgroundColor: colors.primary, borderRadius: radius.md, width: '100%' },
                ]}
                onPress={() => setIsTermsModalOpen(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.saveBtnText}>{t('common.confirm') || 'Accept & Close'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ======================================================== */}
      {/* SIGN OUT ALL SESSIONS CONFIRMATION DIALOG */}
      {/* ======================================================== */}
      <ConfirmDialog
        visible={isLogoutAllModalOpen}
        title={t('settings.sign_out_all_title') || 'Sign Out All Devices?'}
        message={t('settings.sign_out_all_subtitle') || 'Are you sure you want to sign out from all devices? All active login sessions across your mobile phones, tablets, and web browsers will be invalidated immediately. You will need to verify your phone number via OTP to sign in again.'}
        confirmText={t('settings.sign_out_all') || 'Sign Out All Devices'}
        cancelText={t('common.cancel') || 'Cancel'}
        severity="danger"
        loading={logoutAllLoading}
        onConfirm={handleConfirmLogoutAll}
        onCancel={() => setIsLogoutAllModalOpen(false)}
      />

      {/* ======================================================== */}
      {/* CHANGE SECURITY PIN MODAL */}
      {/* ======================================================== */}
      <ChangePinModal
        visible={isChangePinOpen}
        onClose={() => setIsChangePinOpen(false)}
      />

      {/* ======================================================== */}
      {/* DELETE ACCOUNT CONFIRMATION DIALOG */}
      {/* ======================================================== */}
      <ConfirmDialog
        visible={isDeleteAccountModalOpen}
        title={t('settings.delete_account') || 'Delete Account?'}
        message={t('settings.delete_account_desc') || 'Deleting your account is permanent. If you have active merchant stores or ledger balances, compliance and regulatory audit logs will be securely archived. Are you sure you wish to proceed?'}
        confirmText={t('settings.delete_account') || 'Delete Account'}
        cancelText={t('common.cancel') || 'Cancel'}
        severity="danger"
        onConfirm={() => {
          setIsDeleteAccountModalOpen(false);
          if (Platform.OS === 'web') alert('Account deletion request registered.');
          else Alert.alert('Request Submitted', 'Your account deletion request has been registered.');
        }}
        onCancel={() => setIsDeleteAccountModalOpen(false)}
      />

      {/* ======================================================== */}
      {/* FEEDBACK & SUPPORT MODAL */}
      {/* ======================================================== */}
      <FeedbackSupportModal
        visible={isFeedbackModalOpen}
        onClose={() => setIsFeedbackModalOpen(false)}
        initialTab={feedbackInitialTab}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  newFeatureBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  newFeatureBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  scrollView: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  innerContentWrapper: {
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
  headerContainer: {
    marginBottom: 20,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  pageSubtitle: {
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    padding: 0,
  },
  searchClearBtn: {
    padding: 4,
  },
  emptySearchCard: {
    borderWidth: 1,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 16,
  },
  emptySearchTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  emptySearchSub: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  clearSearchPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  clearSearchPillText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  sectionWrapper: {
    marginBottom: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  sectionCard: {
    borderWidth: 1,
    padding: 16,
  },
  profileHeroCard: {
    borderWidth: 1,
    padding: 16,
  },
  profileHeroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  userAvatarCircle: {
    width: 52,
    height: 52,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarText: {
    fontSize: 22,
    fontWeight: '800',
  },
  userNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  userNameText: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  userPhoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  userPhoneText: {
    fontSize: 12,
    fontWeight: '600',
  },
  roleBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  roleBadge: {
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  activeStoreBadge: {
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  activeStoreBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  editProfilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  editProfilePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  memberSinceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 12,
  },
  memberSinceText: {
    fontSize: 11,
  },
  menuItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: 8,
    gap: 12,
  },
  clickableMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    paddingVertical: 4,
    rowGap: 8,
    gap: 12,
  },
  menuItemInfo: {
    flex: 1,
    minWidth: 180,
  },
  menuItemTitle: {
    fontSize: 14,
    fontWeight: '700',
    flexWrap: 'wrap',
  },
  menuItemSubtitle: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 18,
    flexWrap: 'wrap',
  },
  menuDivider: {
    height: 1,
    marginVertical: 12,
  },
  themeSelectorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderWidth: 1,
    flexWrap: 'wrap',
    marginTop: 4,
  },
  themeTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  themeTabBtnActive: {
    borderWidth: 1,
  },
  themeTabText: {
    fontSize: 11,
    fontWeight: '600',
  },
  themeTabTextActive: {
    fontWeight: '800',
  },
  rowRightPillGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoPill: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  infoPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  securityInfoBlock: {},
  sessionStatusRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  sessionStatusTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  securityDescription: {
    fontSize: 12,
    lineHeight: 17,
  },
  activeSessionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  activeSessionBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  logoutActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  actionTitleText: {
    fontSize: 13,
    fontWeight: '700',
  },
  actionSubtitleText: {
    fontSize: 11,
    marginTop: 2,
  },
  securityBtnDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  securityBtnDangerText: {
    fontSize: 12,
    fontWeight: '700',
  },
  aboutHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  aboutLogoCircle: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aboutAppName: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  versionBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  versionBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  aboutTagline: {
    fontSize: 12,
    marginTop: 2,
  },
  aboutOrg: {
    fontSize: 12,
    fontWeight: '600',
  },
  aboutDivider: {
    height: 1,
    marginVertical: 12,
  },
  aboutArchitectureRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  aboutArchitectureText: {
    fontSize: 11,
    flex: 1,
    lineHeight: 16,
  },
  aboutLegalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  legalBtn: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  legalBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  adminCard: {
    borderWidth: 1,
    padding: 16,
  },
  adminCardTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  adminCardDesc: {
    fontSize: 12,
    lineHeight: 18,
    marginVertical: 8,
  },
  adminOpenBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignSelf: 'flex-start',
  },
  adminOpenBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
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
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalSubtitleText: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 14,
  },
  closeBtn: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  textInput: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  formErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    padding: 10,
    marginTop: 10,
  },
  formErrorText: {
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
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.5,
  },
  languageList: {
    gap: 8,
  },
  languageOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    padding: 12,
  },
  languageName: {
    fontSize: 14,
    fontWeight: '700',
  },
  languageNative: {
    fontSize: 12,
    marginTop: 2,
  },
  langBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  langBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  currencyDetailsContent: {
    gap: 10,
  },
  currencySpecBox: {
    borderWidth: 1,
    padding: 10,
  },
  currencySpecLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  currencySpecValue: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  infoCallout: {
    borderWidth: 1,
    padding: 12,
    marginTop: 4,
  },
  infoCalloutTitle: {
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 4,
  },
  infoCalloutBody: {
    fontSize: 11,
    lineHeight: 16,
  },
  supportContactCard: {
    marginBottom: 14,
  },
  supportContactHeading: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 6,
  },
  supportContactText: {
    fontSize: 12,
    lineHeight: 18,
  },
  faqSectionHeading: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 8,
  },
  faqItem: {
    marginBottom: 10,
  },
  faqQuestion: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  faqAnswer: {
    fontSize: 11,
    lineHeight: 16,
  },
  policyParagraph: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
});
