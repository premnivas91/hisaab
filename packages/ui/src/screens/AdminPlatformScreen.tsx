import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
  Image,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { adminForgotPinReset, adminLogin } from '../api/client';
import { safeCaughtMessage } from '../api/userFacingError';
import {
  confirmPhoneVerificationCode,
  getFirebaseIdToken,
  getPhoneAuthErrorMessage,
  logPhoneAuthError,
  normalizePhoneNumber,
  sendPhoneVerificationCode,
} from '../../../../apps/client/src/services/firebase';
import { AdminPortalView } from '../components/AdminPortalView';
import { Icon } from '../components/primitives/Icon';

interface AdminPlatformScreenProps {
  onNavigateHome?: () => void;
  onNavigateRetailer?: () => void;
  onNavigateCustomer?: () => void;
}

export function AdminPlatformScreen({
  onNavigateHome,
  onNavigateRetailer,
  onNavigateCustomer,
}: AdminPlatformScreenProps) {
  const { user, isLoading: authLoading, logout, refreshProfile } = useAuth();
  const { colors, isDark, toggleTheme } = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const isTablet = width >= 768 && width < 1024;

  const [mobileInput, setMobileInput] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authMode, setAuthMode] = useState<'LOGIN' | 'SEND' | 'OTP' | 'PIN'>('LOGIN');
  const [resetOtp, setResetOtp] = useState('');
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isAdmin = user?.roles?.includes('ADMIN') || false;

  const handleAdminSignIn = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    if (!/^\d{10}$/.test(mobileInput.trim()) || !/^\d{6}$/.test(passcodeInput.trim())) {
      setErrorMessage('Enter the 10-digit admin mobile number and the 6-digit PIN.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await adminLogin(mobileInput.trim(), passcodeInput.trim());
      if (res.success) {
        await refreshProfile();
      } else {
        setErrorMessage(res.error?.message || 'Administrative authentication failed.');
      }
    } catch (err: any) {
      setErrorMessage(safeCaughtMessage(err, 'Failed to authenticate administrator.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendResetCode = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    const digits = mobileInput.replace(/\D/g, '').replace(/^91/, '').slice(-10);
    if (!/^\d{10}$/.test(digits)) {
      setErrorMessage('Enter the 10-digit administrator mobile number first.');
      return;
    }
    setSubmitting(true);
    try {
      const phone = normalizePhoneNumber(digits, '+91');
      const vid = await sendPhoneVerificationCode(phone, false, {
        onVerificationError: (error) => {
          logPhoneAuthError(error, 'send');
          setErrorMessage(getPhoneAuthErrorMessage(error));
        },
      });
      setMobileInput(digits);
      setVerificationId(vid);
      setResetOtp('');
      setAuthMode('OTP');
      setInfoMessage(`Firebase sent a verification SMS to ${phone}. Enter that code.`);
    } catch (err: unknown) {
      logPhoneAuthError(err, 'send');
      setErrorMessage(getPhoneAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyResetCode = async () => {
    setErrorMessage(null);
    if (!verificationId || !/^\d{6}$/.test(resetOtp)) {
      setErrorMessage('Enter the 6-digit code from the Firebase SMS.');
      return;
    }
    setSubmitting(true);
    try {
      await confirmPhoneVerificationCode(verificationId, resetOtp);
      await getFirebaseIdToken();
      setAuthMode('PIN');
      setInfoMessage('Code verified. Choose a new 6-digit admin PIN.');
    } catch (err: unknown) {
      logPhoneAuthError(err, 'verify');
      setErrorMessage(getPhoneAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAdminPin = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    if (!/^\d{6}$/.test(newPin) || newPin !== confirmPin) {
      setErrorMessage('Enter a matching 6-digit PIN.');
      return;
    }
    setSubmitting(true);
    try {
      const idToken = await getFirebaseIdToken();
      const res = await adminForgotPinReset({
        mobile: mobileInput.trim(),
        idToken,
        newPin,
        confirmPin,
      });
      if (res.success) {
        setAuthMode('LOGIN');
        setPasscodeInput('');
        setResetOtp('');
        setNewPin('');
        setConfirmPin('');
        setVerificationId(null);
        setInfoMessage('PIN updated. Sign in with the new PIN.');
      } else {
        setErrorMessage(res.error?.message || 'Could not reset the PIN.');
      }
    } catch (err: any) {
      setErrorMessage(safeCaughtMessage(err, 'Could not reset the PIN.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: '#0B0F19' }]}>
        <ActivityIndicator size="large" color="#AA001A" />
        <Text style={styles.loadingText}>Verifying administrative authorization...</Text>
      </View>
    );
  }

  // 1. If user is authenticated and has the ADMIN role, render the complete Super Admin Platform
  if (user && isAdmin) {
    return (
      <View style={[styles.adminRoot, { backgroundColor: isDark ? '#0B0F19' : '#F5F6FA' }]}>
        {/* Top Corporate Administrative Bar */}
        <View
          style={[
            styles.adminTopBar,
            {
              backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
              borderBottomColor: isDark ? '#1E293B' : '#E2E8F0',
            },
          ]}
        >
          <View style={styles.topBarLeft}>
            <View style={styles.logoBadgeWrap}>
              <Image source={require('../../assets/hisaab-icon.jpg')} style={styles.brandMark} accessibilityLabel="Hisaab" />
              <Text style={[styles.adminLogoText, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                Hisaab
              </Text>
              <View style={styles.superAdminBadge}>
                <Text style={styles.superAdminBadgeText}>SUPER ADMIN</Text>
              </View>
            </View>
            <Text style={[styles.hitasoftSub, { color: isDark ? '#64748B' : '#64748B' }]}>
              Hitasoft Technology Solutions Pvt Ltd
            </Text>
          </View>

          <View style={styles.topBarCenter}>
            <View
              style={[
                styles.liveDbBadge,
                {
                  backgroundColor: isDark ? 'rgba(34, 197, 94, 0.1)' : '#F0FDF4',
                  borderColor: isDark ? 'rgba(34, 197, 94, 0.25)' : '#BBF7D0',
                },
              ]}
            >
              <View style={styles.liveDbDot} />
              <Text style={[styles.liveDbText, { color: isDark ? '#4ADE80' : '#16A34A' }]}>
                PRODUCTION LEDGER (MONGODB)
              </Text>
            </View>
          </View>

          <View style={styles.topBarRight}>
            {/* Theme Mode Toggle Button */}
            <TouchableOpacity
              style={[
                styles.themeToggleBtn,
                {
                  backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
                  borderColor: isDark ? '#334155' : '#CBD5E1',
                },
              ]}
              onPress={toggleTheme}
              activeOpacity={0.8}
              accessibilityLabel="Toggle Light/Dark Theme"
            >
              <Icon
                name={isDark ? 'sun' : 'moon'}
                size={14}
                color={isDark ? '#FACC15' : '#475569'}
              />
              <Text
                style={[
                  styles.themeToggleText,
                  { color: isDark ? '#F1F5F9' : '#1E293B' },
                ]}
              >
                {isDark ? 'Light Mode' : 'Dark Mode'}
              </Text>
            </TouchableOpacity>

            <View
              style={[
                styles.adminProfilePill,
                {
                  backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
                  borderColor: isDark ? '#334155' : '#E2E8F0',
                },
              ]}
            >
              <Icon name="shield" size={14} color="#AA001A" />
              <Text style={[styles.adminProfileName, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
                {user.name || 'Super Admin'}
              </Text>
              <Text style={[styles.adminProfilePhone, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                ({user.mobile})
              </Text>
            </View>

            {onNavigateRetailer && (
              <TouchableOpacity
                style={[
                  styles.navActionBtn,
                  {
                    backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
                    borderColor: isDark ? '#334155' : '#CBD5E1',
                  },
                ]}
                onPress={onNavigateRetailer}
                activeOpacity={0.8}
              >
                <Icon name="store" size={14} color={isDark ? '#FFFFFF' : '#334155'} />
                <Text style={[styles.navActionBtnText, { color: isDark ? '#FFFFFF' : '#334155' }]}>
                  Shop Owner View
                </Text>
              </TouchableOpacity>
            )}

            {onNavigateCustomer && (
              <TouchableOpacity
                style={[
                  styles.navActionBtn,
                  {
                    backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
                    borderColor: isDark ? '#334155' : '#CBD5E1',
                  },
                ]}
                onPress={onNavigateCustomer}
                activeOpacity={0.8}
              >
                <Icon name="users" size={14} color={isDark ? '#FFFFFF' : '#334155'} />
                <Text style={[styles.navActionBtnText, { color: isDark ? '#FFFFFF' : '#334155' }]}>
                  Customer View
                </Text>
              </TouchableOpacity>
            )}

            {onNavigateHome && (
              <TouchableOpacity
                style={[
                  styles.navActionBtn,
                  {
                    backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
                    borderColor: isDark ? '#334155' : '#CBD5E1',
                  },
                ]}
                onPress={onNavigateHome}
                activeOpacity={0.8}
              >
                <Icon name="home" size={14} color={isDark ? '#FFFFFF' : '#334155'} />
                <Text style={[styles.navActionBtnText, { color: isDark ? '#FFFFFF' : '#334155' }]}>
                  Website
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.logoutBtn,
                {
                  backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
                  borderColor: isDark ? 'rgba(239, 68, 68, 0.3)' : '#FEE2E2',
                },
              ]}
              onPress={() => logout()}
              activeOpacity={0.8}
            >
              <Text style={[styles.logoutBtnText, { color: isDark ? '#F87171' : '#DC2626' }]}>
                Sign Out
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Admin Management Workspace */}
        <View style={styles.adminContentWrapper}>
          <AdminPortalView />
        </View>
      </View>
    );
  }

  // 2. Dedicated Super Admin Login Gateway
  return (
    <View style={[styles.gatewayContainer, { backgroundColor: isDark ? '#0B0F19' : '#F5F6FA' }]}>
      <ScrollView contentContainerStyle={styles.gatewayScroll}>
        <View
          style={[
            styles.gatewayCard,
            {
              backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
              borderColor: isDark ? '#1E293B' : '#E2E8F0',
            },
          ]}
        >
          {/* Top Bar with Theme Toggle */}
          <View style={styles.gatewayTopActionRow}>
            <TouchableOpacity
              style={[
                styles.themeToggleBtn,
                {
                  backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
                  borderColor: isDark ? '#334155' : '#CBD5E1',
                },
              ]}
              onPress={toggleTheme}
              activeOpacity={0.8}
            >
              <Icon
                name={isDark ? 'sun' : 'moon'}
                size={14}
                color={isDark ? '#FACC15' : '#475569'}
              />
              <Text
                style={[
                  styles.themeToggleText,
                  { color: isDark ? '#F1F5F9' : '#1E293B' },
                ]}
              >
                {isDark ? 'Light Mode' : 'Dark Mode'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Header */}
          <View style={styles.gatewayHeader}>
            <View style={styles.shieldWrap}>
              <Icon name="shield" size={32} color="#FFFFFF" />
            </View>
            <Text style={[styles.gatewayTitle, { color: isDark ? '#F9FAFB' : '#0F172A' }]}>
              Hisaab Super Admin
            </Text>
            <Text style={[styles.gatewaySubtitle, { color: isDark ? '#9CA3AF' : '#64748B' }]}>
              Hitasoft Technology Solutions Pvt Ltd • Enterprise Gateway
            </Text>
          </View>

          {/* Security Notice */}
          <View
            style={[
              styles.securityBox,
              {
                backgroundColor: isDark ? '#1F1315' : '#FEF2F2',
                borderColor: isDark ? '#7F1D1D' : '#FECACA',
              },
            ]}
          >
            <Icon name="alert" size={16} color="#DC2626" />
            <Text style={[styles.securityText, { color: isDark ? '#FCA5A5' : '#991B1B' }]}>
              Restricted Console: Authorized Hitasoft Administrators only. All access, queries, and modifications are audited with IP and timestamp records.
            </Text>
          </View>

          {errorMessage && (
            <View style={styles.errorBox}>
              <Icon name="close" size={14} color="#EF4444" />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}
          {infoMessage && (
            <Text style={[styles.securityText, { color: isDark ? '#86EFAC' : '#166534', marginBottom: 12 }]}>
              {infoMessage}
            </Text>
          )}

          {/* Form */}
          <View style={styles.formGroup}>
            <Text style={[styles.inputLabel, { color: isDark ? '#E5E7EB' : '#374151' }]}>
              Administrator Mobile / ID
            </Text>
            <View
              style={[
                styles.inputRow,
                {
                  backgroundColor: isDark ? '#1F2937' : '#F8FAFC',
                  borderColor: isDark ? '#374151' : '#CBD5E1',
                },
              ]}
            >
              <View
                style={[
                  styles.prefixBox,
                  {
                    backgroundColor: isDark ? '#111827' : '#F1F5F9',
                    borderRightColor: isDark ? '#374151' : '#CBD5E1',
                  },
                ]}
              >
                <Text style={[styles.prefixText, { color: isDark ? '#9CA3AF' : '#475569' }]}>
                  +91
                </Text>
              </View>
              <TextInput
                style={[styles.textInput, { color: isDark ? '#F9FAFB' : '#0F172A' }]}
                placeholder="10-digit mobile number"
                placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                value={mobileInput}
                onChangeText={setMobileInput}
                keyboardType="phone-pad"
                editable={!submitting}
              />
            </View>
          </View>

          {authMode === 'LOGIN' && (
          <View style={styles.formGroup}>
            <Text style={[styles.inputLabel, { color: isDark ? '#E5E7EB' : '#374151' }]}>
              Admin PIN
            </Text>
            <TextInput
              style={[
                styles.textInput,
                styles.fullInput,
                {
                  backgroundColor: isDark ? '#1F2937' : '#F8FAFC',
                  borderColor: isDark ? '#374151' : '#CBD5E1',
                  color: isDark ? '#F9FAFB' : '#0F172A',
                },
              ]}
              placeholder="6-digit PIN"
              placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
              value={passcodeInput}
              onChangeText={setPasscodeInput}
              secureTextEntry
              keyboardType="number-pad"
              maxLength={6}
              editable={!submitting}
            />
          </View>
          )}

          {authMode === 'OTP' && (
            <View style={styles.formGroup}>
              <Text style={[styles.inputLabel, { color: isDark ? '#E5E7EB' : '#374151' }]}>SMS reset code</Text>
              <TextInput
                style={[styles.textInput, styles.fullInput, { backgroundColor: isDark ? '#1F2937' : '#F8FAFC', borderColor: isDark ? '#374151' : '#CBD5E1', color: isDark ? '#F9FAFB' : '#0F172A' }]}
                placeholder="Code from the Firebase SMS"
                placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                value={resetOtp}
                onChangeText={setResetOtp}
                keyboardType="number-pad"
                maxLength={6}
                editable={!submitting}
              />
            </View>
          )}

          {authMode === 'PIN' && (
            <>
              <View style={styles.formGroup}>
                <Text style={[styles.inputLabel, { color: isDark ? '#E5E7EB' : '#374151' }]}>New PIN</Text>
                <TextInput
                  style={[styles.textInput, styles.fullInput, { backgroundColor: isDark ? '#1F2937' : '#F8FAFC', borderColor: isDark ? '#374151' : '#CBD5E1', color: isDark ? '#F9FAFB' : '#0F172A' }]}
                  placeholder="New 6-digit PIN"
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  value={newPin}
                  onChangeText={setNewPin}
                  secureTextEntry
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!submitting}
                />
              </View>
              <View style={styles.formGroup}>
                <Text style={[styles.inputLabel, { color: isDark ? '#E5E7EB' : '#374151' }]}>Confirm PIN</Text>
                <TextInput
                  style={[styles.textInput, styles.fullInput, { backgroundColor: isDark ? '#1F2937' : '#F8FAFC', borderColor: isDark ? '#374151' : '#CBD5E1', color: isDark ? '#F9FAFB' : '#0F172A' }]}
                  placeholder="Confirm 6-digit PIN"
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  value={confirmPin}
                  onChangeText={setConfirmPin}
                  secureTextEntry
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!submitting}
                />
              </View>
            </>
          )}

          <TouchableOpacity
            style={[styles.signInBtn, submitting && { opacity: 0.7 }]}
            onPress={
              authMode === 'LOGIN'
                ? handleAdminSignIn
                : authMode === 'SEND'
                  ? handleSendResetCode
                  : authMode === 'OTP'
                    ? handleVerifyResetCode
                    : handleResetAdminPin
            }
            disabled={submitting}
            activeOpacity={0.8}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Icon name="shield" size={16} color="#FFFFFF" />
                <Text style={styles.signInBtnText}>
                  {authMode === 'LOGIN'
                    ? 'Sign In to Super Admin Console'
                    : authMode === 'SEND'
                      ? 'Send verification SMS'
                      : authMode === 'OTP'
                        ? 'Verify SMS code'
                        : 'Save new PIN'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              setErrorMessage(null);
              if (authMode === 'LOGIN') {
                setAuthMode('SEND');
                setInfoMessage('Enter the admin mobile number, then send the Firebase SMS.');
              } else {
                setAuthMode('LOGIN');
                setInfoMessage(null);
              }
            }}
            disabled={submitting}
            style={{ marginTop: 14, alignItems: 'center' }}
          >
            <Text style={{ color: '#AA001A', fontWeight: '700', fontSize: 13 }}>
              {authMode === 'LOGIN' ? 'Forgot PIN?' : 'Back to sign in'}
            </Text>
          </TouchableOpacity>

          {/* Footer Navigation */}
          <View style={[styles.gatewayFooter, { borderTopColor: isDark ? '#1F2937' : '#E2E8F0' }]}>
            {onNavigateHome && (
              <TouchableOpacity onPress={onNavigateHome} style={styles.footerLink}>
                <Text style={[styles.footerLinkText, { color: isDark ? '#9CA3AF' : '#475569' }]}>
                  ← Public Website
                </Text>
              </TouchableOpacity>
            )}
            {onNavigateRetailer && (
              <TouchableOpacity onPress={onNavigateRetailer} style={styles.footerLink}>
                <Text style={[styles.footerLinkText, { color: isDark ? '#9CA3AF' : '#475569' }]}>
                  Shop Owner Login →
                </Text>
              </TouchableOpacity>
            )}
            {onNavigateCustomer && (
              <TouchableOpacity onPress={onNavigateCustomer} style={styles.footerLink}>
                <Text style={[styles.footerLinkText, { color: isDark ? '#9CA3AF' : '#475569' }]}>
                  Customer Portal →
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    color: '#94A3B8',
    marginTop: 16,
    fontSize: 14,
    fontWeight: '500',
  },
  adminRoot: {
    flex: 1,
  },
  adminTopBar: {
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  topBarLeft: {
    gap: 2,
  },
  logoBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandMark: {
    width: 28,
    height: 28,
    borderRadius: 7,
  },
  adminLogoText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  superAdminBadge: {
    backgroundColor: '#AA001A',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  superAdminBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  hitasoftSub: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '500',
  },
  topBarCenter: {
    alignItems: 'center',
  },
  liveDbBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  liveDbDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  liveDbText: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  themeToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  themeToggleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  gatewayTopActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 8,
  },
  adminProfilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  adminProfileName: {
    color: '#F1F5F9',
    fontSize: 12,
    fontWeight: '600',
  },
  adminProfilePhone: {
    color: '#94A3B8',
    fontSize: 11,
  },
  navActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  navActionBtnText: {
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '600',
  },
  logoutBtn: {
    backgroundColor: '#7F1D1D',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  logoutBtnText: {
    color: '#FECACA',
    fontSize: 11,
    fontWeight: '700',
  },
  adminContentWrapper: {
    flex: 1,
  },

  // Gateway styling
  gatewayContainer: {
    flex: 1,
    backgroundColor: '#0B0F19',
  },
  gatewayScroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  gatewayCard: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#111827',
    borderRadius: 16,
    padding: 32,
    borderWidth: 1,
    borderColor: '#1F2937',
    ...Platform.select({
      web: {
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
      },
    }),
  },
  gatewayHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  shieldWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#AA001A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  gatewayTitle: {
    color: '#F9FAFB',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  gatewaySubtitle: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },
  securityBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#1F1315',
    borderWidth: 1,
    borderColor: '#7F1D1D',
    borderRadius: 8,
    padding: 12,
    marginBottom: 20,
  },
  securityText: {
    color: '#FCA5A5',
    fontSize: 11,
    lineHeight: 16,
    flex: 1,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#450A0A',
    borderColor: '#DC2626',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 16,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  formGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    color: '#E5E7EB',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1F2937',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#374151',
    overflow: 'hidden',
  },
  prefixBox: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: '#111827',
    borderRightWidth: 1,
    borderRightColor: '#374151',
  },
  prefixText: {
    color: '#9CA3AF',
    fontSize: 14,
    fontWeight: '600',
  },
  textInput: {
    flex: 1,
    color: '#F9FAFB',
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  fullInput: {
    backgroundColor: '#1F2937',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#374151',
  },
  signInBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#AA001A',
    paddingVertical: 14,
    borderRadius: 8,
    marginTop: 8,
  },
  signInBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  demoDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 20,
    gap: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#1F2937',
  },
  dividerText: {
    color: '#6B7280',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  demoBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  demoBtnText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  gatewayFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
    flexWrap: 'wrap',
    gap: 8,
  },
  footerLink: {
    paddingVertical: 4,
  },
  footerLinkText: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '500',
  },
});
