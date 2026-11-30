import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useKeyboard } from '../hooks/useKeyboard';
import { useAuth } from '../context/AuthContext';
import { useShop } from '../context/ShopContext';
import { useLanguage } from '../context/LanguageContext';
import { APP_CONFIG } from '@hisaab/config';
import { AuthView } from '../components/AuthView';
import { PinMigrationView } from '../components/PinMigrationView';
import { AccountTypeSelectionView } from '../components/AccountTypeSelectionView';
import { ShopDashboardView } from '../components/ShopDashboardView';
import { CustomerListView } from '../components/CustomerListView';
import { CustomerDetailAndTransactionView } from '../components/CustomerDetailAndTransactionView';
import { ShopTransactionsView } from '../components/ShopTransactionsView';
import { QuickActionModal } from '../components/QuickActionModal';
import { CustomerPortalHomeView } from '../components/CustomerPortalHomeView';
import { InvitationAcceptanceView } from '../components/InvitationAcceptanceView';
import { AdminPortalView } from '../components/AdminPortalView';
import { MoreSectionView } from '../components/MoreSectionView';
import { NotificationCentre } from '../components/NotificationCentre';
import { subscribeNotificationInboxOpen, consumeNotificationInboxOpen } from '../notifications/pushSession';
import { fetchUnreadNotificationCount } from '../api/client';
import { Icon } from '../components/primitives/Icon';
import { AlertBanner } from '../components/primitives/AlertBanner';
import { LoadingIndicator } from '../components/primitives/LoadingIndicator';
import { modeStorage } from '../storage/modeStorage';
import { HisaabBottomNavigation, BottomNavTab } from '../components/design-system/HisaabBottomNavigation';
import { HisaabNavigationRail } from '../components/design-system/HisaabNavigationRail';
import { CustomerBottomNavigation, CustomerNavTab } from '../components/design-system/CustomerBottomNavigation';
import { CustomerNavigationRail } from '../components/design-system/CustomerNavigationRail';
import { ShopCustomerDTO } from '@hisaab/contracts';
import { AppLockGate } from '../security/AppLockGate';
import { StartupSplash, STARTUP_SPLASH_MS } from '../components/StartupSplash';

export interface AppEntryProps {
  initialMode?: 'MERCHANT' | 'CUSTOMER' | 'ADMIN';
  onNavigateHome?: () => void;
}

export default function AppEntry({ initialMode, onNavigateHome }: AppEntryProps = {}) {
  const { colors, typography, radius, spacing, shadows, isDark } = useTheme();
  const { isDesktop, isTablet, isSmallMobile, insets, isCompact, isMedium, isExpanded, showSidebar } = useResponsive();
  const { isKeyboardVisible } = useKeyboard();
  const { t, isRTL } = useLanguage();

  const { user, isLoading: authLoading, logout, switchMode, refreshProfile } = useAuth();
  const { selectedShop, selectedShopId } = useShop();

  // Check if current user is an authorized admin or shop owner
  const isAdmin = user?.roles.includes('ADMIN') || false;
  const isShopOwner = user?.roles.includes('SHOP_OWNER') || user?.accountType === 'SHOP_OWNER' || false;

  // Global App Mode: 'MERCHANT' | 'CUSTOMER' | 'ADMIN'
  // If user is pure customer (not a shop owner), strictly force 'CUSTOMER' mode
  const defaultMode = !isShopOwner
    ? 'CUSTOMER'
    : initialMode ||
      (user?.activeMode === 'CUSTOMER' ? 'CUSTOMER' : 'MERCHANT');
  const [appMode, setAppMode] = useState<'MERCHANT' | 'CUSTOMER' | 'ADMIN'>(defaultMode);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [accessDeniedNotice, setAccessDeniedNotice] = useState<string | null>(null);

  // Phase 6: Restore and validate active mode on app restart / permission update
  React.useEffect(() => {
    let active = true;

    const restoreAndValidateMode = async () => {
      if (!user) return;

      // 1. Pure customer protection: Customers MUST NEVER access Shop Owner routes/modes
      if (!isShopOwner) {
        if (initialMode === 'MERCHANT') {
          if (active) {
            setAccessDeniedNotice(
              'Access Restricted: You are signed in as a Customer. Showing your Customer Passbook.'
            );
          }
        }
        if (active) setAppMode('CUSTOMER');
        await modeStorage.setLastActiveMode('CUSTOMER');
        return;
      }

      // 2. Clear any previous access denied notice for authorized Shop Owners
      if (active && accessDeniedNotice) {
        setAccessDeniedNotice(null);
      }

      // 3. For Shop Owners, if initialMode explicitly requested (e.g. deep link /customer or /retailer), respect it
      if (initialMode === 'CUSTOMER') {
        if (active) setAppMode('CUSTOMER');
        await modeStorage.setLastActiveMode('CUSTOMER');
        return;
      }
      if (initialMode === 'MERCHANT') {
        if (active) setAppMode('MERCHANT');
        await modeStorage.setLastActiveMode('SHOP_OWNER');
        return;
      }

      // 4. Restore last active mode while validating backend authority
      if (user.activeMode === 'CUSTOMER') {
        if (active) setAppMode('CUSTOMER');
        return;
      }
      if (user.activeMode === 'SHOP_OWNER') {
        if (active) setAppMode('MERCHANT');
        return;
      }

      // 5. Fallback to persisted mode from local storage
      const savedMode = await modeStorage.getLastActiveMode();
      if (active) {
        if (savedMode === 'CUSTOMER') {
          setAppMode('CUSTOMER');
        } else {
          setAppMode('MERCHANT');
        }
      }
    };

    restoreAndValidateMode();
    return () => { active = false; };
  }, [user?.activeMode, isShopOwner, initialMode]);

  // Seamless dual-mode switching for Shop Owners (without logout or duplicate account)
  const handleModeSwitch = async (target: 'MERCHANT' | 'CUSTOMER' | 'ADMIN') => {
    if (target === appMode) return;
    if (target === 'ADMIN') {
      if (isAdmin) setAppMode('ADMIN');
      return;
    }
    if (target === 'MERCHANT' && !isShopOwner) {
      setAccessDeniedNotice('Access Restricted: Shop Owner permissions required.');
      return;
    }

    const apiTargetMode = target === 'MERCHANT' ? 'SHOP_OWNER' : 'CUSTOMER';
    setAppMode(target);
    await modeStorage.setLastActiveMode(apiTargetMode);

    try {
      setSwitchingMode(true);
      await switchMode(apiTargetMode);
    } catch (err) {
      console.warn('Mode switch sync error:', err);
    } finally {
      setSwitchingMode(false);
    }
  };

  // Merchant Bottom/Tab Navigation: 'HOME' | 'CUSTOMERS' | 'TRANSACTIONS' | 'CUSTOMER_DETAIL' | 'MORE'
  const [merchantTab, setMerchantTab] = useState<'HOME' | 'CUSTOMERS' | 'TRANSACTIONS' | 'CUSTOMER_DETAIL' | 'MORE'>('HOME');
  const [inboxOpen, setInboxOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  useEffect(() => subscribeNotificationInboxOpen(() => {
    consumeNotificationInboxOpen();
    setInboxOpen(true);
  }), []);
  useEffect(() => {
    if (!user) return;
    void fetchUnreadNotificationCount().then((res) => {
      if (res.success && res.data) setUnreadCount(res.data.count);
    });
  }, [user, appMode]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  // Quick Action Modal Visibility (Merchant only)
  const [quickActionVisible, setQuickActionVisible] = useState(false);

  // Phase 3: Customer Navigation Tabs & Sub-views:
  // Tabs: 'HOME' | 'SHOPS' | 'PENDING' | 'HISTORY' | 'PROFILE' | 'SETTINGS'
  const [customerNavTab, setCustomerNavTab] = useState<CustomerNavTab>('HOME');
  const [customerSubView, setCustomerSubView] = useState<'MAIN' | 'INVITATION'>('MAIN');
  const [splashVisible, setSplashVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setSplashVisible(false), STARTUP_SPLASH_MS);
    return () => clearTimeout(timer);
  }, []);

  if (splashVisible) {
    return <StartupSplash />;
  }

  if (authLoading) {
    return (
      <LoadingIndicator
        fullScreen
        message="Initializing Hisaab session..."
      />
    );
  }

  // If not logged in, render the unified authentication view
  if (!user) {
    return <AuthView onBackToHome={onNavigateHome} />;
  }

  // Phase 6 & 7: Existing user PIN migration flow
  if (user.authMigrationStatus === 'UNMIGRATED' || user.authMigrationStatus === 'FIREBASE_ONLY') {
    return <PinMigrationView onComplete={refreshProfile} />;
  }

  // Phase 2: First-time account selection screen after successful login
  // Existing users who have completed onboarding must not see this screen again.
  if (!user.isOnboarded) {
    return (
      <AccountTypeSelectionView
        onCompleted={(updatedUser) => {
          if (updatedUser.accountType === 'SHOP_OWNER' || updatedUser.roles?.includes('SHOP_OWNER')) {
            setAppMode('MERCHANT');
          } else {
            setAppMode('CUSTOMER');
          }
        }}
      />
    );
  }

  const handleSelectCustomer = (customer: ShopCustomerDTO) => {
    setSelectedCustomerId(customer.id);
    setMerchantTab('CUSTOMER_DETAIL');
  };

  const handleBackToCustomers = () => {
    setSelectedCustomerId(null);
    setMerchantTab('CUSTOMERS');
  };

  const handleQuickActionSuccess = (customerId: string) => {
    setSelectedCustomerId(customerId);
    setMerchantTab('CUSTOMER_DETAIL');
  };

  const topInset = Math.max(insets.top, 8);
  const bottomInset = Math.max(insets.bottom, 10);
  const leftInset = insets.left;
  const rightInset = insets.right;

  const showMerchantRail = showSidebar && appMode === 'MERCHANT' && isShopOwner && !!selectedShopId;
  const showCustomerRail = showSidebar && appMode === 'CUSTOMER';
  const showNavigationRail = showMerchantRail || showCustomerRail;

  const lockRole = appMode === 'MERCHANT' ? 'SHOP_OWNER' : appMode === 'ADMIN' ? 'ADMIN' : 'CUSTOMER';

  return (
    <AppLockGate role={lockRole}>
    <View
      style={[
        styles.rootContainer,
        {
          backgroundColor: colors.background,
          paddingTop: showNavigationRail ? 0 : topInset,
          paddingLeft: showNavigationRail ? 0 : leftInset,
          paddingRight: rightInset,
          flexDirection: showNavigationRail ? 'row' : 'column',
        },
      ]}
    >
      {showMerchantRail && (
        <HisaabNavigationRail
          currentTab={
            merchantTab === 'CUSTOMER_DETAIL'
              ? 'CUSTOMERS'
              : (merchantTab as BottomNavTab)
          }
          onTabChange={(tab) => setMerchantTab(tab)}
          onAddTransaction={() => setQuickActionVisible(true)}
          onSwitchToCustomerMode={() => void handleModeSwitch('CUSTOMER')}
        />
      )}

      {showCustomerRail && (
        <CustomerNavigationRail
          currentTab={customerNavTab}
          onTabChange={(tab) => {
            setCustomerNavTab(tab);
            setCustomerSubView('MAIN');
          }}
          isShopOwner={isShopOwner}
          onSwitchToShopMode={() => void handleModeSwitch('MERCHANT')}
        />
      )}

      <View
        style={[
          styles.mainContentArea,
          showNavigationRail && { paddingTop: topInset },
        ]}
      >
        <View
          style={[
            styles.mainContainer,
            (isDesktop || isTablet) && styles.mainContainerLarge,
          ]}
        >
          {/* STEP 1: HEADER - Premium Fintech Header with responsive wrapping */}
        <View
          style={[
            styles.topBar,
            {
              backgroundColor: 'transparent',
              borderColor: 'transparent',
              borderWidth: 0,
              flexDirection: isSmallMobile ? 'column' : 'row',
              alignItems: isSmallMobile ? 'stretch' : 'center',
              gap: isSmallMobile ? 8 : 12,
            },
          ]}
        >
          <View style={styles.brandingGroup}>
            <View style={styles.brandTitleRow}>
              <View style={[styles.brandLogoMark, { backgroundColor: colors.primary }]}>
                <Icon name="wallet" size={16} color="#FFFFFF" />
              </View>
              <Text style={[styles.brandTitle, { color: colors.primary }]}>{APP_CONFIG.name}</Text>
            </View>
            <Text
              style={[styles.brandSubtitle, { color: colors.textSecondary }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {appMode === 'MERCHANT' && isShopOwner
                ? selectedShop ? selectedShop.name : 'Store Accounting'
                : 'Customer Passbook & Ledger'}
            </Text>
          </View>

          <View style={[styles.userProfilePill, isSmallMobile && { justifyContent: 'flex-end' }]}>
            <TouchableOpacity
              style={[styles.notifyBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => setInboxOpen(true)}
              accessibilityLabel="Notifications"
            >
              <Icon name="bell" size={18} color={colors.primary} />
              {unreadCount > 0 ? (
                <View style={[styles.notifyBadge, { backgroundColor: colors.primary }]}>
                  <Text style={styles.notifyBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              ) : null}
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.signOutBtn,
                {
                  backgroundColor: colors.primary,
                  borderColor: colors.primary,
                  flexShrink: 1,
                },
              ]}
              onPress={logout}
              activeOpacity={0.75}
              accessibilityLabel="Log out of Hisaab"
            >
              <Icon name="logout" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={[styles.signOutBtnText, { color: '#FFFFFF', flexShrink: 1 }]}>{t('nav.logout')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Access Restriction & Deep-link Notification */}
        {accessDeniedNotice && (
          <View style={{ marginBottom: 8 }}>
            <AlertBanner
              message={accessDeniedNotice}
              variant="warning"
              onClose={() => setAccessDeniedNotice(null)}
            />
          </View>
        )}

        {/* STEP 2: SHOP OWNER / CUSTOMER SWITCHER - Completely Hidden for Pure Customers */}
        {(isShopOwner || isAdmin) && (
          <View
            style={[
              styles.modeSwitcherBar,
              {
                backgroundColor: colors.surfaceHighlight,
                borderColor: colors.border,
                borderRadius: radius.full,
              },
            ]}
          >
            {isShopOwner && (
              <TouchableOpacity
                style={[
                  styles.modeBtn,
                  appMode === 'MERCHANT' && [
                    styles.modeBtnActive,
                    {
                      backgroundColor: colors.surface,
                      ...shadows.sm,
                    },
                  ],
                  { borderRadius: radius.full },
                ]}
                onPress={() => void handleModeSwitch('MERCHANT')}
                disabled={switchingMode}
                activeOpacity={0.8}
              >
                <Icon
                  name="store"
                  size={14}
                  color={appMode === 'MERCHANT' ? colors.primary : colors.textSecondary}
                  style={{ marginRight: 5 }}
                />
                <Text
                  style={[
                    styles.modeBtnText,
                    { color: appMode === 'MERCHANT' ? colors.primary : colors.textSecondary },
                    appMode === 'MERCHANT' && styles.modeBtnTextActive,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  Shop Management
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.modeBtn,
                appMode === 'CUSTOMER' && [
                  styles.modeBtnActive,
                  {
                    backgroundColor: colors.surface,
                    ...shadows.sm,
                  },
                ],
                { borderRadius: radius.full },
              ]}
              onPress={() => void handleModeSwitch('CUSTOMER')}
              disabled={switchingMode}
              activeOpacity={0.8}
            >
              <Icon
                name="users"
                size={14}
                color={appMode === 'CUSTOMER' ? colors.primary : colors.textSecondary}
                style={{ marginRight: 5 }}
              />
              <Text
                style={[
                  styles.modeBtnText,
                  { color: appMode === 'CUSTOMER' ? colors.primary : colors.textSecondary },
                  appMode === 'CUSTOMER' && styles.modeBtnTextActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                My Purchases
              </Text>
            </TouchableOpacity>

            {isAdmin && (
              <TouchableOpacity
                style={[
                  styles.modeBtn,
                  appMode === 'ADMIN' && [
                    styles.modeBtnActive,
                    {
                      backgroundColor: colors.surface,
                      ...shadows.sm,
                    },
                  ],
                  { borderRadius: radius.full },
                ]}
                onPress={() => setAppMode('ADMIN')}
                activeOpacity={0.8}
              >
                <Icon
                  name="settings"
                  size={14}
                  color={appMode === 'ADMIN' ? colors.primary : colors.textSecondary}
                  style={{ marginRight: 5 }}
                />
                <Text
                  style={[
                    styles.modeBtnText,
                    { color: appMode === 'ADMIN' ? colors.primary : colors.textSecondary },
                    appMode === 'ADMIN' && styles.modeBtnTextActive,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  Admin
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Content Body Area - Fully Scrollable without Overlapping Fixed Bottom Nav */}
        <View style={styles.bodyContainer}>
          {appMode === 'MERCHANT' && isShopOwner && (
            <>
              {merchantTab === 'HOME' && (
                <ShopDashboardView onNavigateToTransactions={() => setMerchantTab('TRANSACTIONS')} />
              )}

              {merchantTab === 'CUSTOMERS' && (
                <CustomerListView onSelectCustomer={handleSelectCustomer} />
              )}

              {merchantTab === 'TRANSACTIONS' && selectedShopId && (
                <ShopTransactionsView shopId={selectedShopId} />
              )}

              {merchantTab === 'CUSTOMER_DETAIL' && selectedShopId && selectedCustomerId && (
                <CustomerDetailAndTransactionView
                  shopId={selectedShopId}
                  shopCustomerId={selectedCustomerId}
                  onBack={handleBackToCustomers}
                />
              )}

              {merchantTab === 'MORE' && (
                <MoreSectionView
                  onNavigateToTab={(tab) => setMerchantTab(tab)}
                  onOpenQuickAction={() => setQuickActionVisible(true)}
                  onOpenAdmin={isAdmin ? () => setAppMode('ADMIN') : undefined}
                  onSwitchToCustomerMode={() => void handleModeSwitch('CUSTOMER')}
                />
              )}
            </>
          )}

          {appMode === 'CUSTOMER' && (
            <>
              {customerSubView === 'INVITATION' ? (
                <InvitationAcceptanceView
                  onAccepted={() => setCustomerSubView('MAIN')}
                  onCancel={() => setCustomerSubView('MAIN')}
                />
              ) : (
                <CustomerPortalHomeView
                  currentTab={customerNavTab}
                  onTabChange={(tab) => {
                    setCustomerNavTab(tab);
                    setCustomerSubView('MAIN');
                  }}
                  onOpenInvitation={() => setCustomerSubView('INVITATION')}
                  onUpgradeSuccess={() => void handleModeSwitch('MERCHANT')}
                  isShopOwner={isShopOwner}
                  onSwitchToShopMode={() => void handleModeSwitch('MERCHANT')}
                />
              )}
            </>
          )}

          {appMode === 'ADMIN' && isAdmin && (
            <AdminPortalView />
          )}
          {inboxOpen ? (
            <View style={styles.inboxOverlay}>
              <NotificationCentre
                onClose={() => setInboxOpen(false)}
                onUnreadChange={setUnreadCount}
                onOpenReference={(destination) => {
                  setInboxOpen(false);
                  if (appMode === 'CUSTOMER' && destination === 'invitation') {
                    setCustomerSubView('INVITATION');
                  }
                  if (appMode === 'MERCHANT') {
                    if (destination === 'transactions') setMerchantTab('TRANSACTIONS');
                    if (destination === 'customers') setMerchantTab('CUSTOMERS');
                  }
                }}
              />
            </View>
          ) : null}
        </View>

        {/* Fixed Bottom Navigation for Merchant (Compact screens only, hidden when keyboard is open) */}
        {!inboxOpen && !showMerchantRail && !isKeyboardVisible && appMode === 'MERCHANT' && isShopOwner && selectedShopId && (
          <HisaabBottomNavigation
            currentTab={
              merchantTab === 'CUSTOMER_DETAIL'
                ? 'CUSTOMERS'
                : (merchantTab as BottomNavTab)
            }
            onTabChange={(tab) => setMerchantTab(tab)}
            onAddTransaction={() => setQuickActionVisible(true)}
          />
        )}

        {/* Fixed Bottom Navigation for Customer (Compact screens only, hidden when keyboard is open) */}
        {!inboxOpen && !showCustomerRail && !isKeyboardVisible && appMode === 'CUSTOMER' && customerSubView === 'MAIN' && (
          <CustomerBottomNavigation
            currentTab={customerNavTab}
            onTabChange={(tab) => {
              setCustomerNavTab(tab);
              setCustomerSubView('MAIN');
            }}
          />
        )}

        {/* Quick Action Modal (Shop Owners only) */}
        {isShopOwner && selectedShopId && (
          <QuickActionModal
            shopId={selectedShopId}
            visible={quickActionVisible}
            onClose={() => setQuickActionVisible(false)}
            onSuccessNavigate={handleQuickActionSuccess}
          />
        )}
      </View>
    </View>
  </View>
    </AppLockGate>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    height: '100%',
    maxHeight: '100%',
    minHeight: 0,
    width: '100%',
    overflow: 'hidden',
  },
  mainContentArea: {
    flex: 1,
    minHeight: 0,
    alignItems: 'center',
    overflow: 'hidden',
  },
  mainContainer: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    paddingHorizontal: 12,
  },
  mainContainerLarge: {
    maxWidth: 1360,
    width: '100%',
    paddingHorizontal: 20,
    alignSelf: 'stretch',
  },
  // Header
  topBar: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 0,
    marginBottom: 4,
    backgroundColor: 'transparent',
  },
  brandingGroup: {
    flex: 1,
    minWidth: 100,
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandLogoMark: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  brandSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  userProfilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  notifyBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifyBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  notifyBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  userPhoneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    backgroundColor: '#FFFFFF',
  },
  userPhoneText: {
    fontSize: 13,
    fontWeight: '700',
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 0,
    borderRadius: 999,
  },
  signOutBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  // Mode Switcher
  modeSwitcherBar: {
    flexDirection: 'row',
    padding: 3,
    borderWidth: 1,
    marginBottom: 10,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 4,
  },
  modeBtnActive: {},
  modeBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modeBtnTextActive: {
    fontWeight: '700',
  },
  // Content Body Area
  bodyContainer: {
    flex: 1,
    minHeight: 0,
    width: '100%',
  },
  inboxOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 30,
  },
  // Bottom Navigation
  bottomNav: {
    position: 'absolute',
    height: 62,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    zIndex: 100,
  },
  navTab: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    minWidth: 0,
    paddingVertical: 4,
  },
  navIconWrapper: {
    width: 32,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  navTextActive: {
    fontWeight: '700',
  },
  centerActionSlot: {
    width: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 2,
  },
  centerPlusBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
