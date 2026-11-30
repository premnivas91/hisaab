import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';

export type LegalPageType = 'privacy' | 'terms' | 'deletion' | 'help';

export interface LegalPageViewProps {
  type: LegalPageType;
  onNavigateHome: () => void;
  onNavigateType?: (type: LegalPageType) => void;
}

export function LegalPageView({
  type,
  onNavigateHome,
  onNavigateType,
}: LegalPageViewProps) {
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const isMobile = width < 768;

  const PRIMARY_CRIMSON = '#AA001A';
  const SUCCESS_GREEN = '#20B981';
  const DARK_TEXT = isDark ? '#F5F6FA' : '#171717';
  const MUTED_TEXT = isDark ? '#9CA3AF' : '#52525B';
  const LIGHT_BG = isDark ? '#121214' : '#F8FAFC';
  const CARD_BG = isDark ? '#1C1C20' : '#FFFFFF';
  const BORDER_COLOR = isDark ? '#2D2D33' : '#E2E8F0';

  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      const titles: Record<LegalPageType, string> = {
        privacy: 'Privacy Policy – Hisaab | Hitasoft',
        terms: 'Terms & Conditions – Hisaab | Hitasoft',
        deletion: 'Account Deletion Policy – Hisaab | Hitasoft',
        help: 'Help & Customer Support – Hisaab | Hitasoft',
      };
      document.title = titles[type] || 'Legal – Hisaab';
    }
  }, [type]);

  const tabs: { key: LegalPageType; label: string }[] = [
    { key: 'privacy', label: 'Privacy Policy' },
    { key: 'terms', label: 'Terms & Conditions' },
    { key: 'deletion', label: 'Account Deletion' },
    { key: 'help', label: 'Help & Support' },
  ];

  return (
    <View style={[styles.root, { backgroundColor: LIGHT_BG }]}>
      {/* Top Header */}
      <View style={[styles.header, { backgroundColor: CARD_BG, borderBottomColor: BORDER_COLOR }]}>
        <View style={styles.headerContainer}>
          <TouchableOpacity
            style={styles.brandRow}
            onPress={onNavigateHome}
            activeOpacity={0.8}
            accessibilityLabel="Hisaab Home"
          >
            <View style={[styles.logoBadge, { backgroundColor: PRIMARY_CRIMSON }]}>
              <Text style={styles.logoBadgeText}>₹</Text>
            </View>
            <View>
              <Text style={[styles.brandTitle, { color: PRIMARY_CRIMSON }]}>Hisaab</Text>
              <Text style={[styles.brandSub, { color: MUTED_TEXT }]}>Simple accounts for your store</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.backHomeBtn, { borderColor: BORDER_COLOR, backgroundColor: LIGHT_BG }]}
            onPress={onNavigateHome}
            activeOpacity={0.8}
          >
            <Text style={{ fontSize: 14, color: DARK_TEXT, fontWeight: '700' }}>← Back to Home</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Content */}
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={true}
      >
        <View style={styles.contentWrapper}>
          {/* Navigation Pill Tabs */}
          <View style={[styles.tabsRow, { backgroundColor: CARD_BG, borderColor: BORDER_COLOR }]}>
            {tabs.map((tab) => {
              const active = tab.key === type;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[
                    styles.tabItem,
                    active && { backgroundColor: PRIMARY_CRIMSON },
                  ]}
                  onPress={() => onNavigateType?.(tab.key)}
                >
                  <Text
                    style={[
                      styles.tabText,
                      { color: active ? '#FFFFFF' : MUTED_TEXT },
                      active && { fontWeight: '700' },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Legal Document Card */}
          <View style={[styles.documentCard, { backgroundColor: CARD_BG, borderColor: BORDER_COLOR }]}>
            {/* 1. PRIVACY POLICY */}
            {type === 'privacy' && (
              <View>
                <View style={[styles.docHeader, { borderBottomColor: BORDER_COLOR }]}>
                  <Text style={[styles.docTitle, { color: DARK_TEXT }]}>Privacy Policy</Text>
                  <Text style={[styles.docMeta, { color: MUTED_TEXT }]}>
                    Last Updated: November 13, 2026 • Effective Date: November 13, 2026
                  </Text>
                  <Text style={[styles.docSubtitle, { color: MUTED_TEXT }]}>
                    Hitasoft Technology Solutions Pvt Ltd ("we", "our", or "Hisaab") is committed to protecting your personal information and financial records.
                  </Text>
                </View>

                <View style={styles.docBody}>
                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>1. Overview</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    Hisaab is a digital bookkeeping and ledger platform that enables Indian retail merchants and customers to record credit purchases, payments, and outstanding balances. This Privacy Policy describes how we collect, store, process, and protect your information across our web applications and Android mobile client.
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>2. Information We Collect</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    We only collect information necessary to provide and secure our digital ledger services:
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • <Text style={{ fontWeight: '700', color: DARK_TEXT }}>Mobile Identity:</Text> 10-digit Indian phone numbers verified via Firebase SMS One-Time Passcodes (OTP). We do not store plaintext passwords.
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • <Text style={{ fontWeight: '700', color: DARK_TEXT }}>Profile Information:</Text> Full name, shop name, retail store category (e.g. Grocery, Pharmacy, Textiles), and optional business address with PIN code.
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • <Text style={{ fontWeight: '700', color: DARK_TEXT }}>Ledger & Transaction Data:</Text> Financial entries representing Credit (Udhaar) and Debit (Jama/Payment), transaction amounts, timestamps, payment method (Cash, UPI, Cheque, Bank Transfer), and optional item notes.
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • <Text style={{ fontWeight: '700', color: DARK_TEXT }}>Device & Security Telemetry:</Text> Device model, operating system, and IP address collected strictly for session management, unauthorized access prevention, and fraud detection.
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>3. Data Security & Storage</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    Your financial data is protected with bank-grade security protocols:
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • <Text style={{ fontWeight: '700', color: DARK_TEXT }}>Encryption in Transit:</Text> All communications between your device and Hisaab servers are encrypted using Transport Layer Security (TLS 1.3 / HTTPS).
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • <Text style={{ fontWeight: '700', color: DARK_TEXT }}>Encryption at Rest:</Text> Database records and sensitive tokens are encrypted using AES-256 encryption.
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • <Text style={{ fontWeight: '700', color: DARK_TEXT }}>Double-Entry Auditing:</Text> Transactions cannot be tampered with. Any edit or cancellation creates an immutable reversal record tracking the modifying user ID and timestamp.
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>4. No Third-Party Data Monetization</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    We strictly <Text style={{ fontWeight: '700', color: PRIMARY_CRIMSON }}>DO NOT sell, rent, or trade</Text> your customer phone numbers, transaction history, or store business figures to any third-party advertisers, data brokers, or marketing networks.
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>5. Legal & Regulatory Compliance</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    This policy adheres to the Information Technology Act, 2000, the Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011, and the Digital Personal Data Protection (DPDP) Act, 2023.
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>6. Contacting the Grievance Officer</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    For any questions, data export requests, or privacy grievances, please contact:
                  </Text>
                  <View style={[styles.contactCard, { backgroundColor: LIGHT_BG, borderColor: BORDER_COLOR }]}>
                    <Text style={[styles.contactText, { color: DARK_TEXT, fontWeight: '700' }]}>
                      Grievance Officer – Hisaab
                    </Text>
                    <Text style={[styles.contactText, { color: MUTED_TEXT }]}>
                      Hitasoft Technology Solutions Pvt Ltd
                    </Text>
                    <Text style={[styles.contactText, { color: MUTED_TEXT }]}>
                      9/1, First & Second Floor, Karthick Centre, Kamala First Street, Chinna Chokkikulam, Madurai - 625002, Tamil Nadu, India
                    </Text>
                    <Text style={[styles.contactText, { color: MUTED_TEXT }]}>
                      Email: privacy@hitasoft.com / support@hitasoft.com
                    </Text>
                    <Text style={[styles.contactText, { color: MUTED_TEXT }]}>
                      Phone: +91-7708006856
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* 2. TERMS & CONDITIONS */}
            {type === 'terms' && (
              <View>
                <View style={[styles.docHeader, { borderBottomColor: BORDER_COLOR }]}>
                  <Text style={[styles.docTitle, { color: DARK_TEXT }]}>Terms & Conditions</Text>
                  <Text style={[styles.docMeta, { color: MUTED_TEXT }]}>
                    Last Updated: November 13, 2026 • Applicable across Web & Mobile
                  </Text>
                  <Text style={[styles.docSubtitle, { color: MUTED_TEXT }]}>
                    Please review these terms carefully before creating an account or using Hisaab.
                  </Text>
                </View>

                <View style={styles.docBody}>
                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>1. Acceptance of Terms</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    By registering an account, verifying your mobile number via OTP, or accessing Hisaab through web or mobile applications, you agree to be bound by these Terms & Conditions provided by Hitasoft Technology Solutions Pvt Ltd ("Hitasoft").
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>2. Nature of Platform</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    Hisaab is a digital bookkeeping and credit recording platform designed to streamline ledger calculations between store owners and customers.
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • <Text style={{ fontWeight: '700', color: DARK_TEXT }}>Not a Banking Institution:</Text> Hisaab does not hold deposits, manage escrow funds, or issue credit lines. Ledger entries represent mutual agreements and private records between retail merchants and their customers.
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • <Text style={{ fontWeight: '700', color: DARK_TEXT }}>Accuracy of Data:</Text> Shop owners are solely responsible for ensuring that entered amounts, transaction notes, and customer numbers reflect accurate retail purchases and payments.
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>3. User Accounts & PIN Security</Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • You must be at least 18 years of age and hold an active Indian mobile number (+91).
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • You are solely responsible for maintaining the confidentiality of your 6-digit security PIN. You agree to notify us immediately of any unauthorized access to your account.
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>4. Intellectual Property</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    All trademarks, software code, user interface designs, logos, and digital branding associated with Hisaab are the exclusive intellectual property of Hitasoft Technology Solutions Pvt Ltd.
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>5. Dispute Resolution & Governing Law</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    These terms are governed by the laws of India. Any legal dispute, controversy, or claim arising out of or relating to these terms shall be subject to the exclusive jurisdiction of the competent courts in Madurai, Tamil Nadu, India.
                  </Text>
                </View>
              </View>
            )}

            {/* 3. ACCOUNT DELETION */}
            {type === 'deletion' && (
              <View>
                <View style={[styles.docHeader, { borderBottomColor: BORDER_COLOR }]}>
                  <Text style={[styles.docTitle, { color: DARK_TEXT }]}>Account Deletion Policy</Text>
                  <Text style={[styles.docMeta, { color: MUTED_TEXT }]}>
                    In compliance with Google Play Developer Policies & Indian DPDP Act
                  </Text>
                  <Text style={[styles.docSubtitle, { color: MUTED_TEXT }]}>
                    Understand your rights and instructions for closing your Hisaab account and requesting personal data removal.
                  </Text>
                </View>

                <View style={styles.docBody}>
                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>1. Right to Delete Your Account</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    Every registered Hisaab user (both Shop Owners and Customers) has the right to permanently close their account and request deletion of their personal identity data.
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>2. Pre-requisite: Settlement of Balances</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    Because Hisaab operates as a dual-party financial ledger:
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • Customers must clear all pending "You Owe" balances with linked registered merchants prior to closure.
                  </Text>
                  <Text style={[styles.bulletPoint, { color: MUTED_TEXT }]}>
                    • Shop Owners must ensure all outstanding receivables ("You Are Owed") and pending debts are settled or closed.
                  </Text>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>3. Step-by-Step Deletion Process</Text>
                  <View style={[styles.stepBox, { backgroundColor: LIGHT_BG, borderColor: BORDER_COLOR }]}>
                    <Text style={[styles.stepItem, { color: DARK_TEXT }]}>
                      <Text style={{ fontWeight: '700', color: PRIMARY_CRIMSON }}>Step 1: </Text>
                      Send an email from your registered email address or reference your 10-digit registered mobile number to{' '}
                      <Text style={{ fontWeight: '700', color: PRIMARY_CRIMSON }}>support@hitasoft.com</Text> with the subject line "Hisaab Account Deletion Request".
                    </Text>
                    <Text style={[styles.stepItem, { color: DARK_TEXT }]}>
                      <Text style={{ fontWeight: '700', color: PRIMARY_CRIMSON }}>Step 2: </Text>
                      Our verification team will initiate a secure mobile OTP challenge to confirm account ownership.
                    </Text>
                    <Text style={[styles.stepItem, { color: DARK_TEXT }]}>
                      <Text style={{ fontWeight: '700', color: PRIMARY_CRIMSON }}>Step 3: </Text>
                      Upon verification, your profile, authentication credentials, and session tokens will be permanently erased within 48 to 72 business hours.
                    </Text>
                  </View>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>4. Statutory Retention Requirements</Text>
                  <Text style={[styles.paragraph, { color: MUTED_TEXT }]}>
                    In accordance with applicable Indian financial and taxation laws, historical transaction records linked to other active shops are anonymized and retained solely for mandatory statutory audit compliance.
                  </Text>

                  <View style={styles.actionBtnRow}>
                    <TouchableOpacity
                      style={[styles.primaryCtaBtn, { backgroundColor: PRIMARY_CRIMSON }]}
                      onPress={() => Linking.openURL('mailto:support@hitasoft.com?subject=Hisaab%20Account%20Deletion%20Request')}
                    >
                      <Text style={styles.primaryCtaBtnText}>✉️ Send Deletion Request Email</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.secondaryCtaBtn, { borderColor: BORDER_COLOR }]}
                      onPress={() => Linking.openURL('tel:+917708006856')}
                    >
                      <Text style={[styles.secondaryCtaBtnText, { color: DARK_TEXT }]}>📞 Call Support Team</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            )}

            {/* 4. HELP & SUPPORT */}
            {type === 'help' && (
              <View>
                <View style={[styles.docHeader, { borderBottomColor: BORDER_COLOR }]}>
                  <Text style={[styles.docTitle, { color: DARK_TEXT }]}>Help & Customer Support</Text>
                  <Text style={[styles.docMeta, { color: MUTED_TEXT }]}>
                    Dedicated assistance for Indian Shop Owners and Customers
                  </Text>
                  <Text style={[styles.docSubtitle, { color: MUTED_TEXT }]}>
                    Have questions about ledger entries, OTP login, or reconciling balances? We are here to help.
                  </Text>
                </View>

                <View style={styles.docBody}>
                  <Text style={[styles.sectionHeading, { color: DARK_TEXT }]}>Direct Contact Channels</Text>
                  
                  <View style={styles.supportChannelsRow}>
                    <View style={[styles.supportChannelCard, { backgroundColor: LIGHT_BG, borderColor: BORDER_COLOR }]}>
                      <Text style={{ fontSize: 24, marginBottom: 8 }}>📞</Text>
                      <Text style={[styles.channelTitle, { color: DARK_TEXT }]}>Phone Support</Text>
                      <Text style={[styles.channelValue, { color: PRIMARY_CRIMSON }]}>+91-7708006856</Text>
                      <Text style={[styles.channelNote, { color: MUTED_TEXT }]}>Mon – Sat, 9:00 AM – 7:00 PM IST</Text>
                      <TouchableOpacity
                        style={[styles.channelActionBtn, { backgroundColor: PRIMARY_CRIMSON }]}
                        onPress={() => Linking.openURL('tel:+917708006856')}
                      >
                        <Text style={styles.channelActionText}>Call Now</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={[styles.supportChannelCard, { backgroundColor: LIGHT_BG, borderColor: BORDER_COLOR }]}>
                      <Text style={{ fontSize: 24, marginBottom: 8 }}>✉️</Text>
                      <Text style={[styles.channelTitle, { color: DARK_TEXT }]}>Email Support</Text>
                      <Text style={[styles.channelValue, { color: SUCCESS_GREEN }]}>support@hitasoft.com</Text>
                      <Text style={[styles.channelNote, { color: MUTED_TEXT }]}>Average response within 2 hours</Text>
                      <TouchableOpacity
                        style={[styles.channelActionBtn, { backgroundColor: SUCCESS_GREEN }]}
                        onPress={() => Linking.openURL('mailto:support@hitasoft.com?subject=Hisaab%20Support%20Inquiry')}
                      >
                        <Text style={styles.channelActionText}>Email Us</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <Text style={[styles.sectionHeading, { color: DARK_TEXT, marginTop: 24 }]}>
                    Registered Office & Headquarters
                  </Text>
                  <View style={[styles.contactCard, { backgroundColor: LIGHT_BG, borderColor: BORDER_COLOR }]}>
                    <Text style={[styles.contactText, { color: DARK_TEXT, fontWeight: '700', fontSize: 15 }]}>
                      Hitasoft Technology Solutions Pvt Ltd
                    </Text>
                    <Text style={[styles.contactText, { color: MUTED_TEXT }]}>
                      9/1, First & Second Floor, Karthick Centre, Kamala First Street,
                    </Text>
                    <Text style={[styles.contactText, { color: MUTED_TEXT }]}>
                      Chinna Chokkikulam,
                    </Text>
                    <Text style={[styles.contactText, { color: MUTED_TEXT }]}>
                      Madurai - 625002, Tamil Nadu, India
                    </Text>
                    <Text style={[styles.contactText, { color: MUTED_TEXT, marginTop: 6 }]}>
                      Official Website: https://hitasoft.com
                    </Text>
                  </View>
                </View>
              </View>
            )}
          </View>
        </View>

        {/* Footer */}
        <View style={[styles.footer, { backgroundColor: isDark ? '#0D0D0E' : '#18181B' }]}>
          <View style={styles.footerInner}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <View style={[styles.logoBadgeSmall, { backgroundColor: PRIMARY_CRIMSON }]}>
                <Text style={styles.logoBadgeSmallText}>₹</Text>
              </View>
              <Text style={styles.footerBrandText}>Hisaab by Hitasoft</Text>
            </View>
            <Text style={styles.footerSubText}>
              © 2026 Hitasoft Technology Solutions Pvt Ltd. All rights reserved.
            </Text>
            <View style={styles.footerLinksRow}>
              {tabs.map((tab) => (
                <TouchableOpacity
                  key={tab.key}
                  onPress={() => onNavigateType?.(tab.key)}
                  style={{ paddingHorizontal: 8, paddingVertical: 4 }}
                >
                  <Text style={[styles.footerLinkText, tab.key === type && { color: '#F87171' }]}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                onPress={onNavigateHome}
                style={{ paddingHorizontal: 8, paddingVertical: 4 }}
              >
                <Text style={[styles.footerLinkText, { color: '#60A5FA' }]}>Home →</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    position: 'sticky' as any,
    top: 0,
    zIndex: 100,
  },
  headerContainer: {
    maxWidth: 1100,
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
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoBadgeText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  brandSub: {
    fontSize: 11,
    fontWeight: '500',
  },
  backHomeBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  contentWrapper: {
    maxWidth: 960,
    width: '100%',
    marginHorizontal: 'auto' as any,
    paddingHorizontal: 20,
    paddingVertical: 32,
  },
  tabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 24,
  },
  tabItem: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
  },
  documentCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 32,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 3,
  },
  docHeader: {
    paddingBottom: 20,
    marginBottom: 24,
    borderBottomWidth: 1,
  },
  docTitle: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  docMeta: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 12,
  },
  docSubtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  docBody: {
    gap: 14,
  },
  sectionHeading: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 18,
    marginBottom: 6,
  },
  paragraph: {
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 8,
  },
  bulletPoint: {
    fontSize: 14,
    lineHeight: 22,
    paddingLeft: 12,
    marginBottom: 6,
  },
  contactCard: {
    padding: 18,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 12,
    gap: 4,
  },
  contactText: {
    fontSize: 13,
    lineHeight: 20,
  },
  stepBox: {
    padding: 18,
    borderRadius: 12,
    borderWidth: 1,
    marginVertical: 12,
    gap: 12,
  },
  stepItem: {
    fontSize: 14,
    lineHeight: 22,
  },
  actionBtnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 20,
  },
  primaryCtaBtn: {
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 8,
  },
  primaryCtaBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryCtaBtn: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  secondaryCtaBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  supportChannelsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    marginTop: 12,
  },
  supportChannelCard: {
    flex: 1,
    minWidth: 260,
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    textAlign: 'center' as any,
  },
  channelTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  channelValue: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },
  channelNote: {
    fontSize: 12,
    marginBottom: 16,
  },
  channelActionBtn: {
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  channelActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  footer: {
    paddingVertical: 28,
    paddingHorizontal: 24,
    marginTop: 40,
  },
  footerInner: {
    maxWidth: 960,
    marginHorizontal: 'auto' as any,
    width: '100%',
    alignItems: 'center',
  },
  logoBadgeSmall: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoBadgeSmallText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  footerBrandText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  footerSubText: {
    color: '#71717A',
    fontSize: 12,
    marginBottom: 14,
  },
  footerLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  footerLinkText: {
    color: '#A1A1AA',
    fontSize: 12,
  },
});
