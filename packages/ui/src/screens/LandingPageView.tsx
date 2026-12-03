import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  useWindowDimensions,
  Platform,
  Modal,
  Linking,
  Image,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { Icon, IconName } from '../components/primitives/Icon';
import { trackEvent } from '../analytics/gtm';

/** Replace these store URLs when the listings are published. */
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.hisaab';
export const APP_STORE_URL = 'https://apps.apple.com/app/hisaab/id0000000000';

interface LandingPageViewProps {
  onNavigateRetailer: () => void;
  onNavigateCustomer: () => void;
  onNavigateAdmin: () => void;
  onDownloadApp?: () => void;
  onNavigatePrivacy?: () => void;
  onNavigateTerms?: () => void;
  onNavigateDeletion?: () => void;
  onNavigateHelp?: () => void;
}

export function LandingPageView({
  onNavigateRetailer,
  onNavigateCustomer,
  onNavigateAdmin,
  onDownloadApp,
  onNavigatePrivacy,
  onNavigateTerms,
  onNavigateDeletion,
  onNavigateHelp,
}: LandingPageViewProps) {
  const { colors, isDark } = useTheme();
  const windowDims = useWindowDimensions();
  // Static export renders the mobile tree (no window). Keep that tree for the
  // first client render so desktop viewport width does not hydrate-mismatch.
  const [hasMounted, setHasMounted] = useState(Platform.OS !== 'web');
  useEffect(() => {
    if (Platform.OS === 'web') setHasMounted(true);
  }, []);
  const width = hasMounted ? windowDims.width : 0;
  const isDesktop = width >= 1024;
  const isTablet = width >= 768 && width < 1024;
  const isMobile = width < 768;

  // Mobile menu drawer toggle
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // FAQ open/close accordion state
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Legal and support modal state
  const [activeModal, setActiveModal] = useState<'HELP' | 'PRIVACY' | 'TERMS' | 'DELETION' | null>(null);

  const scrollViewRef = useRef<any>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);

  // Section position references for smooth scrolling across Native and Web
  const sectionPositions = useRef<{ [key: string]: number }>({});
  const setSectionPosition = (key: string, y: number) => {
    sectionPositions.current[key] = y;
  };

  const scrollToSection = (key: string) => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const el = document.getElementById(key);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    const targetY = sectionPositions.current[key];
    if (typeof targetY === 'number') {
      scrollViewRef.current?.scrollTo({ y: Math.max(0, targetY - 70), animated: true });
    }
  };

  const handleScroll = (event: any) => {
    const offsetY = event?.nativeEvent?.contentOffset?.y || 0;
    setShowBackToTop(offsetY > 300);
  };

  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const onWindowScroll = () => {
        const y = window.scrollY || document.documentElement.scrollTop || 0;
        setShowBackToTop(y > 300);
      };
      window.addEventListener('scroll', onWindowScroll, { passive: true });
      return () => window.removeEventListener('scroll', onWindowScroll);
    }
  }, []);

  const scrollToTop = () => {
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const toggleFaq = (idx: number) => {
    const nextIdx = openFaq === idx ? null : idx;
    setOpenFaq(nextIdx);
    if (nextIdx === 0) {
      trackEvent('view_pricing', { section: 'faq_pricing' });
    }
  };

  const openStore = (url: string) => {
    trackEvent('click_download', {
      store: url.includes('apple.com') ? 'app_store' : 'google_play',
    });
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    Linking.openURL(url).catch(() => undefined);
  };

  const PRIMARY_CRIMSON = '#AA001A';
  const SUCCESS_GREEN = '#20B981';
  const DARK_TEXT = isDark ? '#F5F6FA' : '#171717';
  const MUTED_TEXT = isDark ? '#9CA3AF' : '#52525B';
  const LIGHT_BG = isDark ? '#121214' : '#F5F6FA';
  const CARD_BG = isDark ? '#1C1C20' : '#FFFFFF';
  const BORDER_COLOR = isDark ? '#2D2D33' : '#E4E4E7';

  const faqItems = [
    {
      q: 'Is Hisaab free to use?',
      a: 'Yes, the core digital ledger functionality of Hisaab is completely free for both shop owners and customers. You can record unlimited credit purchases, payments, and customer accounts with no subscription fees.',
    },
    {
      q: 'How do I register as a shop owner?',
      a: 'Simply enter your 10-digit Indian mobile number. You will receive an instant 6-digit OTP code. Once verified, provide your store name and category to begin tracking your credit and debit accounts immediately.',
    },
    {
      q: 'How does a customer join or view their shop accounts?',
      a: 'When a shop owner adds a customer’s phone number, the customer account is provisioned. The customer can log in using their own phone number and 6-digit OTP to see their balances across all registered shops.',
    },
    {
      q: 'Can I manage multiple shops under one account?',
      a: 'Yes! Hisaab supports multi-store management. You can register multiple stores under a single owner mobile number, designate a Primary Store, and seamlessly switch between them without logging out.',
    },
    {
      q: 'Can customers see their outstanding balance?',
      a: 'Yes. Customers have a dedicated Customer Portal view where they can inspect their current pending balance ("You Owe"), view individual shop statements, and check payment history.',
    },
    {
      q: 'What happens if a transaction is entered incorrectly?',
      a: 'Hisaab maintains strict double-entry ledger integrity. Shop owners and administrators can perform authorized corrections or reversals with an audited reason. The original historical entry is preserved, preventing balance tampering.',
    },
    {
      q: 'How do I contact support?',
      a: 'You can reach our dedicated support team at support@hitasoft.com. You can also report transaction discrepancies directly within the app for swift resolution.',
    },
  ];

  return (
    <View style={[styles.rootWrapper, { backgroundColor: LIGHT_BG }]}>
      <ScrollView
        ref={scrollViewRef}
        style={[styles.container, { backgroundColor: LIGHT_BG }]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
      {/* 1. TOP NAVIGATION BAR */}
      <View style={[styles.navbar, { backgroundColor: CARD_BG, borderBottomColor: BORDER_COLOR }]}>
        <View style={styles.navContainer}>
          {/* Brand Logo */}
          <TouchableOpacity style={styles.brandRow} onPress={scrollToTop} activeOpacity={0.8} accessibilityLabel="Hisaab Home">
            <Image source={require('../../assets/hisaab-icon.jpg')} style={styles.logoBadge} accessibilityLabel="Hisaab" />
            <View>
              <Text style={[styles.brandTitle, { color: PRIMARY_CRIMSON }]}>Hisaab</Text>
              <Text style={[styles.brandSub, { color: MUTED_TEXT }]}>Simple accounts for your store</Text>
            </View>
          </TouchableOpacity>

          {/* Desktop Nav Links */}
          {isDesktop && (
            <View style={styles.navLinksRow}>
              <TouchableOpacity onPress={() => scrollToSection('features')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={[styles.navLinkText, { color: DARK_TEXT }]}>Features</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => scrollToSection('how-it-works')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={[styles.navLinkText, { color: DARK_TEXT }]}>How It Works</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => scrollToSection('benefits')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={[styles.navLinkText, { color: DARK_TEXT }]}>Benefits</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => scrollToSection('security')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={[styles.navLinkText, { color: DARK_TEXT }]}>Security</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => scrollToSection('faq')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={[styles.navLinkText, { color: DARK_TEXT }]}>FAQ</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Desktop Action Buttons */}
          {!isMobile ? (
            <View style={styles.navActionsRow}>
              <TouchableOpacity
                style={[styles.outlineBtn, { borderColor: PRIMARY_CRIMSON }]}
                onPress={onNavigateCustomer}
                activeOpacity={0.8}
              >
                <Text style={[styles.outlineBtnText, { color: PRIMARY_CRIMSON }]}>Customer Login</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: PRIMARY_CRIMSON }]}
                onPress={onNavigateRetailer}
                activeOpacity={0.8}
              >
                <Text style={styles.primaryBtnText}>Shop Owner Login</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.mobileHamburgerBtn}
              onPress={() => setMobileMenuOpen(!mobileMenuOpen)}
              accessibilityLabel="Open Navigation Menu"
            >
              <Icon name="menu" size={24} color={DARK_TEXT} />
            </TouchableOpacity>
          )}
        </View>

        {/* Mobile Navigation Dropdown */}
        {isMobile && mobileMenuOpen && (
          <View style={[styles.mobileMenuContainer, { backgroundColor: CARD_BG, borderTopColor: BORDER_COLOR }]}>
            <TouchableOpacity
              style={[styles.mobileMenuItem, { backgroundColor: PRIMARY_CRIMSON }]}
              onPress={() => {
                setMobileMenuOpen(false);
                onNavigateRetailer();
              }}
            >
              <Text style={styles.primaryBtnText}>🛍️ Shop Owner Login</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.mobileMenuItem, { borderColor: PRIMARY_CRIMSON, borderWidth: 1 }]}
              onPress={() => {
                setMobileMenuOpen(false);
                onNavigateCustomer();
              }}
            >
              <Text style={[styles.outlineBtnText, { color: PRIMARY_CRIMSON }]}>👤 Customer Portal</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.mobileMenuItem, { backgroundColor: isDark ? '#2D2D33' : '#F4F4F5' }]}
              onPress={() => {
                setMobileMenuOpen(false);
                openStore(PLAY_STORE_URL);
              }}
            >
              <Text style={[styles.outlineBtnText, { color: DARK_TEXT }]}>Get it on Google Play</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.mobileMenuItem, { backgroundColor: isDark ? '#2D2D33' : '#F4F4F5' }]}
              onPress={() => {
                setMobileMenuOpen(false);
                openStore(APP_STORE_URL);
              }}
            >
              <Text style={[styles.outlineBtnText, { color: DARK_TEXT }]}>Download on the App Store</Text>
            </TouchableOpacity>

            <View style={{ height: 1, backgroundColor: BORDER_COLOR, marginVertical: 6 }} />

            <TouchableOpacity
              style={styles.mobileNavSectionItem}
              onPress={() => {
                setMobileMenuOpen(false);
                scrollToSection('features');
              }}
            >
              <Text style={[styles.mobileNavSectionText, { color: DARK_TEXT }]}>✨ Features</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.mobileNavSectionItem}
              onPress={() => {
                setMobileMenuOpen(false);
                scrollToSection('how-it-works');
              }}
            >
              <Text style={[styles.mobileNavSectionText, { color: DARK_TEXT }]}>🔄 How It Works</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.mobileNavSectionItem}
              onPress={() => {
                setMobileMenuOpen(false);
                scrollToSection('benefits');
              }}
            >
              <Text style={[styles.mobileNavSectionText, { color: DARK_TEXT }]}>🤝 Benefits</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.mobileNavSectionItem}
              onPress={() => {
                setMobileMenuOpen(false);
                scrollToSection('security');
              }}
            >
              <Text style={[styles.mobileNavSectionText, { color: DARK_TEXT }]}>🔒 Security</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.mobileNavSectionItem}
              onPress={() => {
                setMobileMenuOpen(false);
                scrollToSection('faq');
              }}
            >
              <Text style={[styles.mobileNavSectionText, { color: DARK_TEXT }]}>❓ FAQ</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* 2. HERO SECTION */}
      <View style={styles.heroSection}>
        <View style={[styles.heroBadge, { backgroundColor: isDark ? '#3D151A' : '#FFF0F2', borderColor: PRIMARY_CRIMSON }]}>
          <Text style={[styles.heroBadgeText, { color: PRIMARY_CRIMSON }]}>
            ✨ Trusted Digital Ledger for Indian Retailers & Customers
          </Text>
        </View>

        <Text style={[styles.heroHeadline, { color: DARK_TEXT }]}>
          Manage Your Shop Credit & Payments in One Place
        </Text>

        <Text style={[styles.heroDescription, { color: MUTED_TEXT }]}>
          Keep track of customer credit, payments and outstanding balances with Hisaab. A simple digital ledger for shop owners and customers.
        </Text>

        <View style={styles.heroCtaRow}>
          <TouchableOpacity
            style={[styles.heroPrimaryBtn, { backgroundColor: PRIMARY_CRIMSON }]}
            onPress={() => {
              trackEvent('generate_lead', { lead_source: 'hero_retailer_cta' });
              onNavigateRetailer();
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.heroPrimaryBtnText}>Get Started — It's Free</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.heroSecondaryBtn, { borderColor: BORDER_COLOR, backgroundColor: CARD_BG }]}
            onPress={() => {
              trackEvent('generate_lead', { lead_source: 'hero_customer_cta' });
              onNavigateCustomer();
            }}
            activeOpacity={0.8}
          >
            <Text style={[styles.heroSecondaryBtnText, { color: DARK_TEXT }]}>Customer Portal</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.heroSecondaryBtn, { borderColor: SUCCESS_GREEN, backgroundColor: isDark ? '#0E3326' : '#ECFDF5' }]}
            onPress={() => openStore(PLAY_STORE_URL)}
            activeOpacity={0.8}
          >
            <Text style={[styles.heroSecondaryBtnText, { color: SUCCESS_GREEN }]}>Google Play</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.heroSecondaryBtn, { borderColor: BORDER_COLOR, backgroundColor: CARD_BG }]}
            onPress={() => openStore(APP_STORE_URL)}
            activeOpacity={0.8}
          >
            <Text style={[styles.heroSecondaryBtnText, { color: DARK_TEXT }]}>App Store</Text>
          </TouchableOpacity>
        </View>

        {/* Realistic Interactive Dashboard Mockup Preview */}
        <View style={[styles.previewWrapper, { backgroundColor: CARD_BG, borderColor: BORDER_COLOR }]}>
          <View style={styles.previewHeader}>
            <View style={styles.previewWindowDots}>
              <View style={[styles.dot, { backgroundColor: '#EF4444' }]} />
              <View style={[styles.dot, { backgroundColor: '#F59E0B' }]} />
              <View style={[styles.dot, { backgroundColor: '#10B981' }]} />
            </View>
            <Text style={[styles.previewUrl, { color: MUTED_TEXT }]}>hisaab.hitasoft.com/retailer</Text>
          </View>

          <View style={styles.previewBody}>
            {/* Top Store Ribbon */}
            <View style={styles.previewStoreRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={[styles.previewStoreIcon, { backgroundColor: isDark ? '#3D151A' : '#FFF0F2' }]}>
                  <Text style={{ fontSize: 16 }}>🏪</Text>
                </View>
                <View>
                  <Text style={[styles.previewStoreName, { color: DARK_TEXT }]}>Ramesh SuperStore</Text>
                  <Text style={[styles.previewStoreCategory, { color: MUTED_TEXT }]}>Retail Grocery • Active Store</Text>
                </View>
              </View>
              <View style={[styles.previewLivePill, { backgroundColor: isDark ? '#0E3326' : '#ECFDF5' }]}>
                <Text style={{ color: SUCCESS_GREEN, fontSize: 11, fontWeight: '700' }}>● LIVE LEDGER</Text>
              </View>
            </View>

            {/* Total Net Outstanding Banner */}
            <View style={[styles.previewTotalCard, { backgroundColor: PRIMARY_CRIMSON }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.previewTotalLabel}>TOTAL NET OUTSTANDING</Text>
                <View style={styles.previewDueBadge}>
                  <Text style={styles.previewDueText}>DUE</Text>
                </View>
              </View>
              <Text style={styles.previewTotalValue}>₹24,000.00</Text>
              <Text style={styles.previewTotalSub}>Across 1 registered active customer</Text>
            </View>

            {/* Split Metrics: Credit vs Debit */}
            <View style={styles.previewMetricsRow}>
              <View style={[styles.previewMetricCard, { backgroundColor: isDark ? '#261418' : '#FFF5F6', borderColor: '#FECDD3' }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={[styles.previewMetricTitle, { color: PRIMARY_CRIMSON }]}>TOTAL CREDIT</Text>
                  <View style={[styles.metricPill, { backgroundColor: PRIMARY_CRIMSON }]}>
                    <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700' }}>CREDIT</Text>
                  </View>
                </View>
                <Text style={[styles.previewMetricAmount, { color: PRIMARY_CRIMSON }]}>₹28,000.00</Text>
              </View>

              <View style={[styles.previewMetricCard, { backgroundColor: isDark ? '#0E2E22' : '#F0FDF4', borderColor: '#BBF7D0' }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={[styles.previewMetricTitle, { color: SUCCESS_GREEN }]}>PAYMENTS RECEIVED</Text>
                  <View style={[styles.metricPill, { backgroundColor: SUCCESS_GREEN }]}>
                    <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700' }}>DEBIT</Text>
                  </View>
                </View>
                <Text style={[styles.previewMetricAmount, { color: SUCCESS_GREEN }]}>₹4,000.00</Text>
              </View>
            </View>

            {/* Sample Recent Activity Row */}
            <View style={[styles.previewRecentRow, { borderTopColor: BORDER_COLOR }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={[styles.sampleAvatar, { backgroundColor: '#ECFDF5' }]}>
                  <Text style={{ color: SUCCESS_GREEN, fontWeight: '700' }}>TC</Text>
                </View>
                <View>
                  <Text style={[styles.sampleName, { color: DARK_TEXT }]}>Toda Customer</Text>
                  <Text style={[styles.sampleDate, { color: MUTED_TEXT }]}>Payment via Cash • Settled</Text>
                </View>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.sampleAmount, { color: SUCCESS_GREEN }]}>- ₹4,000.00</Text>
                <Text style={[styles.sampleBadge, { color: SUCCESS_GREEN }]}>DEBIT</Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* 3. KEY STATS RIBBON */}
      <View style={[styles.statsRibbon, { backgroundColor: CARD_BG, borderTopColor: BORDER_COLOR, borderBottomColor: BORDER_COLOR }]}>
        <View style={styles.statsContainer}>
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: PRIMARY_CRIMSON }]}>23</Text>
            <Text style={[styles.statLabel, { color: MUTED_TEXT }]}>Indian Languages Supported</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: SUCCESS_GREEN }]}>100%</Text>
            <Text style={[styles.statLabel, { color: MUTED_TEXT }]}>Immutable Financial Audit</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: PRIMARY_CRIMSON }]}>₹0</Text>
            <Text style={[styles.statLabel, { color: MUTED_TEXT }]}>Free Core Digital Ledger</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: DARK_TEXT }]}>10s</Text>
            <Text style={[styles.statLabel, { color: MUTED_TEXT }]}>Instant Mobile OTP Login</Text>
          </View>
        </View>
      </View>

      {/* 4. FEATURES SECTION */}
      <View
        nativeID="features"
        style={styles.sectionWrapper}
        onLayout={(e) => setSectionPosition('features', e.nativeEvent.layout.y)}
      >
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionSubtitle, { color: PRIMARY_CRIMSON }]}>POWERFUL & INTUITIVE</Text>
          <Text style={[styles.sectionTitle, { color: DARK_TEXT }]}>
            Everything You Need to Manage Shop Credit & Payments
          </Text>
          <Text style={[styles.sectionDesc, { color: MUTED_TEXT }]}>
            Built specifically for Indian retail merchants and everyday shoppers with zero complex accounting jargon.
          </Text>
        </View>

        <View style={styles.featuresGrid}>
          {(
            [
              {
                icon: 'credit',
                title: 'Digital Credit Ledger',
                desc: 'Record customer credit purchases in seconds. Attach bill details, item notes, and transaction dates with full audit trails.',
              },
              {
                icon: 'check-circle',
                title: 'Debit & Payment Tracking',
                desc: 'Log payments made via Cash, UPI, Cheque, or Bank Transfer. Balances automatically update across both owner and customer screens.',
              },
              {
                icon: 'users',
                title: 'Customer Management',
                desc: 'Store customer phone numbers, addresses, and individual transaction histories with one-tap calling and WhatsApp reminders.',
              },
              {
                icon: 'store',
                title: 'Multiple Store Management',
                desc: 'Run multiple business branches or counters under a single registered phone number without creating duplicate logins.',
              },
              {
                icon: 'rupee',
                title: 'Customer-Wise Pending Balances',
                desc: 'Instant clarity on who owes what. Color-coded crimson (due) and green (settled/advance) status badges prevent confusion.',
              },
              {
                icon: 'calendar',
                title: 'Transaction History',
                desc: 'Complete chronological history of every credit and debit ever recorded, filterable by date, type, and customer.',
              },
              {
                icon: 'refresh',
                title: 'Real-Time Balance Updates',
                desc: 'Backend atomic financial calculations ensure ledger balances always reconcile precisely down to the paisa.',
              },
              {
                icon: 'receipt',
                title: 'Easy Payment Recording',
                desc: 'Single-click payment entry with reference tracking. Generate instant digital receipts and payment confirmations.',
              },
              {
                icon: 'globe',
                title: '23 Indian Languages',
                desc: 'Native script rendering for English and all 22 Indian Scheduled Languages with adaptive typography and RTL support.',
              },
              {
                icon: 'shield',
                title: 'Secure Mobile Login',
                desc: 'No passwords to remember. Instant OTP authentication, session security, and one-tap device session revocation.',
              },
            ] as { icon: IconName; title: string; desc: string }[]
          ).map((item, idx) => (
            <View
              key={idx}
              style={[
                styles.featureCard,
                { backgroundColor: CARD_BG, borderColor: BORDER_COLOR },
                isDesktop && { width: '31%' },
                isTablet && { width: '48%' },
                isMobile && { width: '100%' },
              ]}
            >
              <View style={[styles.featureIconCircle, { backgroundColor: isDark ? '#3D151A' : '#FFF0F2' }]}>
                <Icon name={item.icon} size={22} color={PRIMARY_CRIMSON} />
              </View>
              <Text style={[styles.featureCardTitle, { color: DARK_TEXT }]}>{item.title}</Text>
              <Text style={[styles.featureCardDesc, { color: MUTED_TEXT }]}>{item.desc}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* 5. HOW HISAAB WORKS SECTION */}
      <View
        nativeID="how-it-works"
        style={[styles.sectionWrapper, { backgroundColor: isDark ? '#16161A' : '#FAFAFC' }]}
        onLayout={(e) => setSectionPosition('how-it-works', e.nativeEvent.layout.y)}
      >
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionSubtitle, { color: PRIMARY_CRIMSON }]}>SIMPLE 7-STEP WORKFLOW</Text>
          <Text style={[styles.sectionTitle, { color: DARK_TEXT }]}>How Hisaab Works</Text>
          <Text style={[styles.sectionDesc, { color: MUTED_TEXT }]}>
            Transparent, double-entry bookkeeping that connects shopkeepers and customers effortlessly.
          </Text>
        </View>

        <View style={styles.workflowGrid}>
          {[
            { step: '01', title: 'Owner Registers', desc: 'Shop owner enters 10-digit mobile number and verifies via fast OTP.' },
            { step: '02', title: 'Creates a Store', desc: 'Sets up shop name, retail category, and optional address details.' },
            { step: '03', title: 'Adds Customers', desc: 'Adds customer accounts with their mobile number and full name.' },
            { step: '04', title: 'Records Credit', desc: 'Logs daily purchases and credit entries with optional item notes.' },
            { step: '05', title: 'Customer Logs In', desc: 'Customer verifies with their mobile number on web or Android app.' },
            { step: '06', title: 'Views Live Balances', desc: 'Customer views pending dues and item bills across all linked stores.' },
            { step: '07', title: 'Tracks & Settles', desc: 'Both parties track payments, verify receipts, and maintain clear records.' },
          ].map((item, idx) => (
            <View
              key={idx}
              style={[
                styles.workflowCard,
                { backgroundColor: CARD_BG, borderColor: BORDER_COLOR },
                isDesktop && { width: '23%' },
                isTablet && { width: '48%' },
                isMobile && { width: '100%' },
              ]}
            >
              <View style={[styles.workflowStepBadge, { backgroundColor: PRIMARY_CRIMSON }]}>
                <Text style={styles.workflowStepText}>{item.step}</Text>
              </View>
              <Text style={[styles.workflowCardTitle, { color: DARK_TEXT }]}>{item.title}</Text>
              <Text style={[styles.workflowCardDesc, { color: MUTED_TEXT }]}>{item.desc}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* 6. BENEFITS: CUSTOMER VS SHOP OWNER */}
      <View
        nativeID="benefits"
        style={styles.sectionWrapper}
        onLayout={(e) => setSectionPosition('benefits', e.nativeEvent.layout.y)}
      >
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionSubtitle, { color: PRIMARY_CRIMSON }]}>MUTUAL TRANSPARENCY</Text>
          <Text style={[styles.sectionTitle, { color: DARK_TEXT }]}>Built for Both Retailers & Shoppers</Text>
          <Text style={[styles.sectionDesc, { color: MUTED_TEXT }]}>
            A unified digital ledger that creates trust, clarity, and faster settlements.
          </Text>
        </View>

        <View style={styles.benefitsRow}>
          {/* Shop Owner Benefits Card */}
          <View
            style={[
              styles.benefitCard,
              { backgroundColor: CARD_BG, borderColor: PRIMARY_CRIMSON },
              !isMobile && { flex: 1 },
            ]}
          >
            <View style={[styles.benefitHeaderPill, { backgroundColor: PRIMARY_CRIMSON }]}>
              <Text style={styles.benefitHeaderPillText}>FOR SHOP OWNERS</Text>
            </View>
            <Text style={[styles.benefitCardTitle, { color: DARK_TEXT }]}>Streamline Store Cash Flow</Text>
            <View style={styles.benefitList}>
              {[
                'Manage multiple stores with distinct customer directories.',
                'Record credit purchases and debit payments in under 5 seconds.',
                'Real-time overview of total outstanding receivables across all accounts.',
                'Track payments received across Cash, UPI, and Bank Transfers.',
                'Eliminate lost paper khata books, water damage, and calculation errors.',
                'Authorized transaction corrections with complete audit logs.',
              ].map((text, i) => (
                <View key={i} style={styles.benefitItemRow}>
                  <Text style={{ color: PRIMARY_CRIMSON, fontSize: 16 }}>✓</Text>
                  <Text style={[styles.benefitItemText, { color: DARK_TEXT }]}>{text}</Text>
                </View>
              ))}
            </View>
            <TouchableOpacity
              style={[styles.benefitActionBtn, { backgroundColor: PRIMARY_CRIMSON }]}
              onPress={onNavigateRetailer}
            >
              <Text style={styles.primaryBtnText}>Open Shop Owner Portal</Text>
            </TouchableOpacity>
          </View>

          {/* Customer Benefits Card */}
          <View
            style={[
              styles.benefitCard,
              { backgroundColor: CARD_BG, borderColor: SUCCESS_GREEN },
              !isMobile && { flex: 1 },
            ]}
          >
            <View style={[styles.benefitHeaderPill, { backgroundColor: SUCCESS_GREEN }]}>
              <Text style={styles.benefitHeaderPillText}>FOR CUSTOMERS</Text>
            </View>
            <Text style={[styles.benefitCardTitle, { color: DARK_TEXT }]}>Complete Financial Clarity</Text>
            <View style={styles.benefitList}>
              {[
                'See pending balances across all registered shops in one view.',
                'Check full itemized purchase and credit history anytime.',
                'Verify payment receipts and timestamps immediately.',
                'Report incorrect entries or dispute discrepancies with proof.',
                'Zero passwords to remember — secure mobile OTP login.',
                'Never get overcharged or lose track of payments made.',
              ].map((text, i) => (
                <View key={i} style={styles.benefitItemRow}>
                  <Text style={{ color: SUCCESS_GREEN, fontSize: 16 }}>✓</Text>
                  <Text style={[styles.benefitItemText, { color: DARK_TEXT }]}>{text}</Text>
                </View>
              ))}
            </View>
            <TouchableOpacity
              style={[styles.benefitActionBtn, { backgroundColor: SUCCESS_GREEN }]}
              onPress={onNavigateCustomer}
            >
              <Text style={styles.primaryBtnText}>Open Customer Portal</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* 7. TRUST & SECURITY SECTION */}
      <View
        nativeID="security"
        style={[styles.sectionWrapper, { backgroundColor: isDark ? '#141416' : '#F4F5F8' }]}
        onLayout={(e) => setSectionPosition('security', e.nativeEvent.layout.y)}
      >
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionSubtitle, { color: PRIMARY_CRIMSON }]}>BANK-GRADE PRIVACY</Text>
          <Text style={[styles.sectionTitle, { color: DARK_TEXT }]}>Trust & Security at the Core</Text>
          <Text style={[styles.sectionDesc, { color: MUTED_TEXT }]}>
            Transparent, verified, and audited financial tracking designed with zero-trust principles.
          </Text>
        </View>

        <View style={styles.securityGrid}>
          {[
            {
              title: 'Mobile OTP Authentication',
              desc: 'Verified access via 6-digit one-time passcodes sent to registered Indian mobile numbers. Eliminates weak or compromised passwords.',
            },
            {
              title: 'Immutable Ledger Audit',
              desc: 'Transactions are permanently archived. Edits and reversals create a transparent audit record recording previous values, actor ID, and reason.',
            },
            {
              title: 'Device & Session Controls',
              desc: 'Inspect all devices currently connected to your account. One-click revocation signs out all sessions immediately.',
            },
            {
              title: 'Atomic Double-Entry Calculations',
              desc: 'MongoDB ACID transactions ensure balances update consistently with zero possibility of partial writes or orphan credits.',
            },
          ].map((sec, idx) => (
            <View
              key={idx}
              style={[
                styles.securityCard,
                { backgroundColor: CARD_BG, borderColor: BORDER_COLOR },
                !isMobile && { width: '48%' },
                isMobile && { width: '100%' },
              ]}
            >
              <Text style={[styles.securityCardTitle, { color: DARK_TEXT }]}>🔒 {sec.title}</Text>
              <Text style={[styles.securityCardDesc, { color: MUTED_TEXT }]}>{sec.desc}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* 8. FAQ SECTION */}
      <View
        nativeID="faq"
        style={styles.sectionWrapper}
        onLayout={(e) => setSectionPosition('faq', e.nativeEvent.layout.y)}
      >
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionSubtitle, { color: PRIMARY_CRIMSON }]}>FREQUENTLY ASKED QUESTIONS</Text>
          <Text style={[styles.sectionTitle, { color: DARK_TEXT }]}>Got Questions? We Have Answers</Text>
        </View>

        <View style={styles.faqList}>
          {faqItems.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <View
                key={idx}
                style={[styles.faqCard, { backgroundColor: CARD_BG, borderColor: BORDER_COLOR }]}
              >
                <TouchableOpacity
                  style={styles.faqQuestionRow}
                  onPress={() => toggleFaq(idx)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.faqQuestionText, { color: DARK_TEXT }]}>{item.q}</Text>
                  <Text style={[styles.faqIconText, { color: PRIMARY_CRIMSON }]}>{isOpen ? '−' : '+'}</Text>
                </TouchableOpacity>
                {isOpen && (
                  <View style={[styles.faqAnswerContainer, { borderTopColor: BORDER_COLOR }]}>
                    <Text style={[styles.faqAnswerText, { color: MUTED_TEXT }]}>{item.a}</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </View>

      {/* 9. BOTTOM CTA BANNER */}
      <View style={[styles.ctaBanner, { backgroundColor: PRIMARY_CRIMSON }]}>
        <Text style={styles.ctaBannerTitle}>Ready to Digitize Your Store Khata?</Text>
        <Text style={styles.ctaBannerSub}>
          Join thousands of retail shop owners and customers managing daily credit and debit with zero errors.
        </Text>
        <View style={styles.ctaBannerButtons}>
          <TouchableOpacity
            style={[styles.ctaWhiteBtn, { backgroundColor: '#FFFFFF' }]}
            onPress={onNavigateRetailer}
          >
            <Text style={[styles.ctaWhiteBtnText, { color: PRIMARY_CRIMSON }]}>Get Started Now</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.ctaOutlineBtn, { borderColor: '#FFFFFF' }]}
            onPress={() => openStore(PLAY_STORE_URL)}
          >
            <Text style={styles.ctaOutlineBtnText}>Google Play</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.ctaOutlineBtn, { borderColor: '#FFFFFF' }]}
            onPress={() => openStore(APP_STORE_URL)}
          >
            <Text style={styles.ctaOutlineBtnText}>App Store</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 10. COMPREHENSIVE FOOTER */}
      <View
        nativeID="contact"
        style={[styles.footer, { backgroundColor: isDark ? '#0D0D0E' : '#18181B' }]}
        onLayout={(e) => setSectionPosition('contact', e.nativeEvent.layout.y)}
      >
        <View style={styles.footerContainer}>
          <View style={styles.footerColMain}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <Image source={require('../../assets/hisaab-icon.jpg')} style={styles.logoBadge} accessibilityLabel="Hisaab" />
              <Text style={styles.footerBrandTitle}>Hisaab</Text>
            </View>
            <Text style={styles.footerBrandDesc}>
              A digital bookkeeping and credit management platform engineered by Hitasoft Technology Solutions Pvt Ltd. Simple, transparent, and verified accounts for Indian retailers and customers.
            </Text>
            <Text style={styles.footerOrgNote}>
              Powered by Hitasoft Technology Solutions Pvt Ltd
            </Text>
          </View>

          <View style={styles.footerCol}>
            <Text style={styles.footerColHeading}>Portals</Text>
            <TouchableOpacity onPress={onNavigateRetailer} style={styles.footerLink}>
              <Text style={styles.footerLinkText}>Shop Owner Portal</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onNavigateCustomer} style={styles.footerLink}>
              <Text style={styles.footerLinkText}>Customer Khata Portal</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => openStore(PLAY_STORE_URL)} style={styles.footerLink}>
              <Text style={styles.footerLinkText}>Google Play</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => openStore(APP_STORE_URL)} style={styles.footerLink}>
              <Text style={styles.footerLinkText}>App Store</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onNavigateAdmin} style={styles.footerLink}>
              <Text style={[styles.footerLinkText, { color: '#F87171' }]}>Super Admin Login →</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.footerCol}>
            <Text style={styles.footerColHeading}>Support & Legal</Text>
            <TouchableOpacity
              onPress={onNavigateHelp || (() => setActiveModal('HELP'))}
              style={styles.footerLink}
              accessibilityLabel="Help and Support"
              accessibilityRole="link"
              {...(Platform.OS === 'web' ? { href: '/help-support' } : {})}
            >
              <Text style={[styles.footerLinkText, { color: '#60A5FA' }]}>Help & Support</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onNavigatePrivacy || (() => setActiveModal('PRIVACY'))}
              style={styles.footerLink}
              accessibilityLabel="Privacy Policy"
              accessibilityRole="link"
              {...(Platform.OS === 'web' ? { href: '/privacy-policy' } : {})}
            >
              <Text style={[styles.footerLinkText, { color: '#60A5FA' }]}>Privacy Policy</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onNavigateTerms || (() => setActiveModal('TERMS'))}
              style={styles.footerLink}
              accessibilityLabel="Terms and Conditions"
              accessibilityRole="link"
              {...(Platform.OS === 'web' ? { href: '/terms-and-conditions' } : {})}
            >
              <Text style={[styles.footerLinkText, { color: '#60A5FA' }]}>Terms & Conditions</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onNavigateDeletion || (() => setActiveModal('DELETION'))}
              style={styles.footerLink}
              accessibilityLabel="Account Deletion"
              accessibilityRole="link"
              {...(Platform.OS === 'web' ? { href: '/account-deletion' } : {})}
            >
              <Text style={[styles.footerLinkText, { color: '#60A5FA' }]}>Account Deletion</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.footerCol}>
            <Text style={styles.footerColHeading}>Contact</Text>
            <Text style={styles.footerContactText}>Hitasoft Technology Solutions Pvt Ltd</Text>
            <Text style={styles.footerContactText}>9/1, First & Second Floor, Karthick Centre, Kamala First Street,</Text>
            <Text style={styles.footerContactText}>Chinna Chokkikulam,</Text>
            <Text style={styles.footerContactText}>Madurai - 625002,</Text>
            <Text style={styles.footerContactText}>Tamil Nadu, India</Text>
            <TouchableOpacity
              onPress={() => {
                trackEvent('generate_lead', { lead_source: 'footer_email_inquiry' });
                Linking.openURL('mailto:support@hitasoft.com?subject=Hisaab%20Inquiry');
              }}
              style={{ paddingVertical: 4 }}
              accessibilityLabel="Email customer support at support@hitasoft.com"
            >
              <Text style={[styles.footerContactText, { color: '#60A5FA', textDecorationLine: 'underline' }]}>
                Email: support@hitasoft.com
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.footerBottomBar}>
          <Text style={styles.footerCopyright}>
            © 2026 Hitasoft Technology Solutions Pvt Ltd. All rights reserved.
          </Text>
          <Text style={styles.footerCopyrightSub}>
            Hisaab – Simple accounts for your store.
          </Text>
        </View>
      </View>
    </ScrollView>

    {/* Floating Back to Top Button */}
    {showBackToTop && (
      <TouchableOpacity
        style={[styles.backToTopBtn, { backgroundColor: PRIMARY_CRIMSON }]}
        onPress={scrollToTop}
        activeOpacity={0.85}
        accessibilityLabel="Back to top"
        accessibilityRole="button"
      >
        <Text style={styles.backToTopArrow}>↑</Text>
      </TouchableOpacity>
    )}

    {/* Interactive Support & Legal Modal */}
    <Modal
      visible={Boolean(activeModal)}
      transparent
      animationType="fade"
      onRequestClose={() => setActiveModal(null)}
    >
      <View style={styles.modalBackdrop}>
        <View style={[styles.modalContainer, { backgroundColor: CARD_BG, borderColor: BORDER_COLOR }]}>
          <View style={[styles.modalHeader, { borderBottomColor: BORDER_COLOR }]}>
            <Text style={[styles.modalTitle, { color: DARK_TEXT }]}>
              {activeModal === 'HELP' && 'Help & Customer Support'}
              {activeModal === 'PRIVACY' && 'Privacy Policy'}
              {activeModal === 'TERMS' && 'Terms & Conditions'}
              {activeModal === 'DELETION' && 'Account Deletion Policy'}
            </Text>
            <TouchableOpacity
              onPress={() => setActiveModal(null)}
              style={[styles.modalCloseBtn, { backgroundColor: isDark ? '#2D2D33' : '#F4F4F5' }]}
              accessibilityLabel="Close dialog"
            >
              <Text style={{ fontSize: 16, fontWeight: '700', color: DARK_TEXT }}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={true}>
            {activeModal === 'HELP' && (
              <View style={{ paddingBottom: 24 }}>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  Welcome to Hisaab Support. We are committed to helping shop owners and shoppers manage credit, debit, and store accounts effortlessly.
                </Text>

                <Text style={[styles.modalHeading, { color: DARK_TEXT }]}>Direct Contact Channels</Text>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  • Dedicated Email: support@hitasoft.com{'\n'}
                  • Working Hours: Monday – Saturday, 9:00 AM – 7:00 PM IST
                </Text>

                <Text style={[styles.modalHeading, { color: DARK_TEXT }]}>Headquarters & Registered Address</Text>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  Hitasoft Technology Solutions Pvt Ltd{'\n'}
                  9/1, First & Second Floor, Karthick Centre, Kamala First Street,{'\n'}
                  Chinna Chokkikulam,{'\n'}
                  Madurai - 625002, Tamil Nadu, India
                </Text>

                <View style={styles.modalActionRow}>
                  <TouchableOpacity
                    style={[styles.modalPrimaryBtn, { backgroundColor: SUCCESS_GREEN }]}
                    onPress={() => Linking.openURL('mailto:support@hitasoft.com?subject=Hisaab%20Support%20Request')}
                  >
                    <Text style={styles.primaryBtnText}>✉️ Email Support</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.modalSecondaryBtn, { borderColor: BORDER_COLOR }]}
                    onPress={() => {
                      setActiveModal(null);
                      scrollToSection('faq');
                    }}
                  >
                    <Text style={[styles.outlineBtnText, { color: DARK_TEXT }]}>View FAQ Section</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {activeModal === 'PRIVACY' && (
              <View style={{ paddingBottom: 24 }}>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  Last Updated: November 2026. This Privacy Policy describes how Hitasoft Technology Solutions Pvt Ltd ("we", "our", or "Hisaab") collects, uses, and safeguards information when you use our mobile and web applications.
                </Text>

                <Text style={[styles.modalHeading, { color: DARK_TEXT }]}>1. Information We Collect</Text>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  • Authentication Data: 10-digit Indian mobile numbers verified via Firebase SMS OTP authentication. We do not store plaintext passwords.{'\n'}
                  • Ledger Information: Customer names, phone numbers, transaction amounts (Credit/Debit), timestamps, item notes, and payment mode (Cash, UPI, Cheque, Bank Transfer).{'\n'}
                  • Business Profile: Store name, retail business category, optional shop address, and Indian PIN code.
                </Text>

                <Text style={[styles.modalHeading, { color: DARK_TEXT }]}>2. How Your Data is Used & Protected</Text>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  • All ledger calculations are strictly double-entry and audited to guarantee financial reconcilement.{'\n'}
                  • We do NOT sell, rent, or monetize your customer directories or financial transactions with third-party advertisers.{'\n'}
                  • Data transmission is encrypted via TLS 1.3/HTTPS, and persistent database storage is secured with AES-256 encryption at rest.{'\n'}
                  • Compliant with the Information Technology Act, 2000 and the Digital Personal Data Protection (DPDP) Act, 2023.
                </Text>

                <Text style={[styles.modalHeading, { color: DARK_TEXT }]}>3. Data Retention & Privacy Rights</Text>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  You retain the right to inspect, export, or request deletion of your account. For questions or grievances, contact our Grievance Officer at privacy@hitasoft.com or support@hitasoft.com.
                </Text>
              </View>
            )}

            {activeModal === 'TERMS' && (
              <View style={{ paddingBottom: 24 }}>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  Welcome to Hisaab. By accessing our platform, you agree to these Terms & Conditions provided by Hitasoft Technology Solutions Pvt Ltd.
                </Text>

                <Text style={[styles.modalHeading, { color: DARK_TEXT }]}>1. Platform Role & Ledger Integrity</Text>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  • Hisaab is a digital bookkeeping and ledger platform designed to record credit purchases, payments, and outstanding balances between retailers and their customers.{'\n'}
                  • Hisaab is not a banking institution or licensed payment aggregator. Financial transactions recorded in Hisaab represent mutual agreements between the shopkeeper and the customer.
                </Text>

                <Text style={[styles.modalHeading, { color: DARK_TEXT }]}>2. User Obligations & Accuracy</Text>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  • Shop owners must ensure that credit and debit entries recorded accurately reflect real commercial purchases and receipts.{'\n'}
                  • Any edits or adjustments to transaction amounts create an immutable audited reversal entry with actor ID and reason, preventing unrecorded modifications.
                </Text>

                <Text style={[styles.modalHeading, { color: DARK_TEXT }]}>3. Governing Law & Jurisdiction</Text>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  These terms are governed by the laws of India. Any disputes arising in connection with the platform shall be subject to the exclusive jurisdiction of the competent courts in Madurai, Tamil Nadu, India.
                </Text>
              </View>
            )}

            {activeModal === 'DELETION' && (
              <View style={{ paddingBottom: 24 }}>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  We respect your right to manage your personal data and account lifecycle in accordance with Google Play Developer Policies and Indian data protection regulations.
                </Text>

                <Text style={[styles.modalHeading, { color: DARK_TEXT }]}>How to Request Account Deletion</Text>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  1. Ensure All Balances are Settled: Before deleting your account, ensure that all outstanding customer credit ("You Are Owed") or pending dues ("You Owe") are settled with linked parties.{'\n'}
                  2. Email Request: Send an email from or referencing your registered 10-digit mobile number to support@hitasoft.com with the subject "Hisaab Account Deletion Request".{'\n'}
                  3. Verification & Processing: Our support team will verify your identity via OTP verification and process the deactivation and deletion of personal profile data within 48-72 business hours.
                </Text>

                <Text style={[styles.modalHeading, { color: DARK_TEXT }]}>Statutory Retention Note</Text>
                <Text style={[styles.modalParagraph, { color: MUTED_TEXT }]}>
                  In compliance with Indian financial recordkeeping regulations, past ledger entries and transaction logs linked to other active registered parties are anonymized and retained for statutory audit purposes.
                </Text>

                <View style={styles.modalActionRow}>
                  <TouchableOpacity
                    style={[styles.modalPrimaryBtn, { backgroundColor: PRIMARY_CRIMSON }]}
                    onPress={() => Linking.openURL('mailto:support@hitasoft.com?subject=Hisaab%20Account%20Deletion%20Request')}
                  >
                    <Text style={styles.primaryBtnText}>✉️ Submit Deletion Request</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  </View>
  );
}

const styles = StyleSheet.create({
  rootWrapper: {
    flex: 1,
    position: 'relative',
  },
  backToTopBtn: {
    position: 'absolute',
    bottom: 32,
    right: 32,
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
    cursor: 'pointer' as any,
  },
  backToTopArrow: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 26,
    textAlign: 'center',
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  navbar: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    position: 'sticky' as any,
    top: 0,
    zIndex: 100,
  },
  navContainer: {
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  brandSub: {
    fontSize: 11,
    fontWeight: '500',
  },
  navLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 28,
  },
  navLinkText: {
    fontSize: 14,
    fontWeight: '600',
  },
  navActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  outlineBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  primaryBtn: {
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  mobileHamburgerBtn: {
    padding: 6,
  },
  mobileMenuContainer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 10,
  },
  mobileMenuItem: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  heroSection: {
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    width: '100%',
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 40,
    alignItems: 'center',
  },
  heroBadge: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 20,
  },
  heroBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  heroHeadline: {
    fontSize: 38,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 46,
    maxWidth: 780,
    letterSpacing: -0.8,
    marginBottom: 16,
  },
  heroDescription: {
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
    maxWidth: 640,
    marginBottom: 32,
  },
  heroCtaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 14,
    marginBottom: 44,
  },
  heroPrimaryBtn: {
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 10,
    shadowColor: '#AA001A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  heroPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  heroSecondaryBtn: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  heroSecondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  previewWrapper: {
    width: '100%',
    maxWidth: 820,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
  },
  previewHeader: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(0,0,0,0.03)',
    flexDirection: 'row',
    alignItems: 'center',
  },
  previewWindowDots: {
    flexDirection: 'row',
    gap: 6,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  previewUrl: {
    marginLeft: 16,
    fontSize: 11,
    fontWeight: '500',
  },
  previewBody: {
    padding: 20,
    gap: 14,
  },
  previewStoreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewStoreIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewStoreName: {
    fontSize: 15,
    fontWeight: '700',
  },
  previewStoreCategory: {
    fontSize: 11,
  },
  previewLivePill: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  previewTotalCard: {
    padding: 18,
    borderRadius: 12,
  },
  previewTotalLabel: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  previewDueBadge: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  previewDueText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  previewTotalValue: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '800',
    marginVertical: 4,
  },
  previewTotalSub: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
  },
  previewMetricsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  previewMetricCard: {
    flex: 1,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  previewMetricTitle: {
    fontSize: 10,
    fontWeight: '800',
  },
  metricPill: {
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 4,
  },
  previewMetricAmount: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 6,
  },
  previewRecentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
  },
  sampleAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sampleName: {
    fontSize: 13,
    fontWeight: '700',
  },
  sampleDate: {
    fontSize: 11,
  },
  sampleAmount: {
    fontSize: 14,
    fontWeight: '800',
  },
  sampleBadge: {
    fontSize: 9,
    fontWeight: '800',
  },
  statsRibbon: {
    paddingVertical: 28,
    paddingHorizontal: 24,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  statsContainer: {
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    gap: 20,
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  sectionWrapper: {
    paddingVertical: 64,
    paddingHorizontal: 24,
  },
  sectionHeader: {
    maxWidth: 760,
    marginHorizontal: 'auto' as any,
    alignItems: 'center',
    marginBottom: 44,
  },
  sectionSubtitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 28,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.5,
    marginBottom: 12,
  },
  sectionDesc: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  featuresGrid: {
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 20,
    justifyContent: 'center',
  },
  featureCard: {
    padding: 22,
    borderRadius: 14,
    borderWidth: 1,
  },
  featureIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  featureCardTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  featureCardDesc: {
    fontSize: 13,
    lineHeight: 19,
  },
  workflowGrid: {
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    justifyContent: 'center',
  },
  workflowCard: {
    padding: 18,
    borderRadius: 12,
    borderWidth: 1,
  },
  workflowStepBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  workflowStepText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  workflowCardTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
  },
  workflowCardDesc: {
    fontSize: 12,
    lineHeight: 18,
  },
  benefitsRow: {
    maxWidth: 1100,
    marginHorizontal: 'auto' as any,
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 24,
  },
  benefitCard: {
    padding: 30,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  benefitHeaderPill: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 6,
    marginBottom: 14,
  },
  benefitHeaderPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  benefitCardTitle: {
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 20,
  },
  benefitList: {
    gap: 12,
    marginBottom: 26,
  },
  benefitItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  benefitItemText: {
    fontSize: 13,
    lineHeight: 19,
    flex: 1,
  },
  benefitActionBtn: {
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  securityGrid: {
    maxWidth: 1100,
    marginHorizontal: 'auto' as any,
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 20,
  },
  securityCard: {
    padding: 24,
    borderRadius: 14,
    borderWidth: 1,
  },
  securityCardTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  securityCardDesc: {
    fontSize: 13,
    lineHeight: 20,
  },
  faqList: {
    maxWidth: 820,
    marginHorizontal: 'auto' as any,
    width: '100%',
    gap: 12,
  },
  faqCard: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  faqQuestionRow: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  faqQuestionText: {
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  faqIconText: {
    fontSize: 20,
    fontWeight: '800',
    marginLeft: 12,
  },
  faqAnswerContainer: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  faqAnswerText: {
    fontSize: 13,
    lineHeight: 21,
  },
  ctaBanner: {
    paddingVertical: 56,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  ctaBannerTitle: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 10,
  },
  ctaBannerSub: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 15,
    textAlign: 'center',
    maxWidth: 620,
    marginBottom: 28,
  },
  ctaBannerButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    justifyContent: 'center',
  },
  ctaWhiteBtn: {
    paddingVertical: 13,
    paddingHorizontal: 28,
    borderRadius: 8,
  },
  ctaWhiteBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  ctaOutlineBtn: {
    paddingVertical: 13,
    paddingHorizontal: 24,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  ctaOutlineBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  footer: {
    paddingTop: 56,
    paddingBottom: 32,
    paddingHorizontal: 24,
  },
  footerContainer: {
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 36,
    justifyContent: 'space-between',
    marginBottom: 44,
  },
  footerColMain: {
    maxWidth: 380,
    flex: 1,
    minWidth: 260,
  },
  footerBrandTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
  },
  footerBrandDesc: {
    color: '#A1A1AA',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  footerOrgNote: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '600',
  },
  footerCol: {
    minWidth: 160,
  },
  footerColHeading: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 14,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  footerLink: {
    paddingVertical: 5,
  },
  footerLinkText: {
    color: '#A1A1AA',
    fontSize: 13,
  },
  footerContactText: {
    color: '#A1A1AA',
    fontSize: 12,
    lineHeight: 20,
  },
  footerBottomBar: {
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    width: '100%',
    paddingTop: 24,
    borderTopColor: '#27272A',
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  footerCopyright: {
    color: '#71717A',
    fontSize: 11,
  },
  footerCopyrightSub: {
    color: '#71717A',
    fontSize: 11,
  },
  mobileNavSectionItem: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  mobileNavSectionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    zIndex: 9999,
  },
  modalContainer: {
    width: '100%',
    maxWidth: 680,
    maxHeight: '85%',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 18,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalCloseBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  modalBody: {
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  modalParagraph: {
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 14,
  },
  modalHeading: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 6,
  },
  modalActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 16,
    marginBottom: 12,
  },
  modalPrimaryBtn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 8,
  },
  modalSecondaryBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1.5,
  },
});
