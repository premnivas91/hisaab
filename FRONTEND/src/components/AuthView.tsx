import React, { useRef, useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  Image,
} from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { useLanguage } from '../contexts/LanguageContext';
import { AlertBanner } from './primitives/AlertBanner';
import { Icon } from './primitives/Icon';
import { KeyboardAwareScreen, KeyboardAwareScreenRef } from './layout/KeyboardAwareScreen';
import { useAuth } from '../contexts/AuthContext';
import {
  clearPhoneVerificationSession,
  consumeAutoVerificationCompleted,
  confirmPhoneVerificationCode,
  getFirebaseIdToken,
  getPhoneAuthErrorCode,
  getPhoneAuthErrorMessage,
  logPhoneAuthError,
  normalizePhoneNumber,
  sendPhoneVerificationCode,
} from '../../../../apps/client/src/services/firebase';
import {
  pinLogin,
  registerVerifyOtp,
  registerComplete,
  forgotPinVerifyOtp,
  forgotPinReset,
  exchangeFirebaseToken,
  migratePin,
} from '../api/client';
import { isRetryableApiCode, safeCaughtMessage } from '../api/userFacingError';
import { APP_CONFIG } from '@hisaab/config';
import { AccountType, RegisterCompletePayload, STANDARD_SHOP_CATEGORIES } from '@hisaab/contracts';

type AuthStep =
  | 'LOGIN'
  | 'REGISTER_PHONE'
  | 'REGISTER_OTP'
  | 'CREATE_PIN'
  | 'CONFIRM_PIN'
  | 'SELECT_ACCOUNT_TYPE'
  | 'FORGOT_PIN_PHONE'
  | 'FORGOT_PIN_OTP'
  | 'RESET_PIN'
  | 'MIGRATE_PIN';

function mapRegistrationVerificationError(code: string, message: string): string {
  switch (code) {
    case 'ACCOUNT_ALREADY_EXISTS':
      return 'An account already exists for this mobile number. Sign in with your PIN or use Forgot PIN to recover access.';
    case 'FIREBASE_TOKEN_EXPIRED':
    case 'auth/id-token-expired':
      return 'Firebase session expired. Please request a new verification code.';
    case 'FIREBASE_TOKEN_REVOKED':
    case 'auth/id-token-revoked':
      return 'Firebase session was revoked. Please request a new code.';
    case 'FIREBASE_PHONE_MISMATCH':
      return 'Phone number mismatch. The verified phone number does not match the registered number.';
    case 'FIREBASE_PHONE_REQUIRED':
      return 'Firebase verification is missing phone number identity. Please request a new code.';
    case 'INVALID_MOBILE_NUMBER':
    case 'INVALID_MOBILE':
      return 'Enter a valid mobile number with country code.';
    case 'NETWORK_ERROR':
      return "Network connection problem. We couldn't connect to the server. Please check your internet connection and try again later.";
    case 'INVALID_REGISTRATION_CHALLENGE':
    case 'REGISTRATION_CHALLENGE_FAILED':
      return 'Registration challenge generation failed. Please restart phone verification.';
    case 'INVALID_FIREBASE_TOKEN':
    case 'REGISTRATION_VERIFICATION_FAILED':
    case 'FIREBASE_AUTH_FAILED':
      return 'Backend token verification failed. Please restart phone verification.';
    default:
      if (!message || /https?:\/\/|\/api\//i.test(message)) {
        return 'Verification could not be completed. Please try again.';
      }
      return message;
  }
}

export interface AuthViewProps {
  onBackToHome?: () => void;
  initialAccountType?: AccountType;
}

export function AuthView({ onBackToHome, initialAccountType }: AuthViewProps = {}) {
  const screenRef = useRef<KeyboardAwareScreenRef>(null);
  const { isSessionExpired, refreshProfile, setUser } = useAuth();
  const { colors, radius, shadows, isDark } = useTheme();
  const { insets, isMobile, isDesktop, isTablet } = useResponsive();
  const { t } = useLanguage();
  const isWide = isDesktop || isTablet;

  const handleInputFocus = (targetY: number) => {
    if (isMobile) {
      setTimeout(() => {
        screenRef.current?.scrollTo({ y: targetY, animated: true });
      }, 150);
    }
  };

  // Current Screen / Step
  const [step, setStep] = useState<AuthStep>('LOGIN');

  // Phone Inputs
  const [mobile, setMobile] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [registeredPhone, setRegisteredPhone] = useState('');

  // PIN Inputs (transient only, never saved in persistent storage)
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);

  // OTP Verification
  const [otp, setOtp] = useState('');
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  // Challenge Tokens (transient in-memory)
  const [registrationChallenge, setRegistrationChallenge] = useState<string | null>(null);
  const [recoveryChallenge, setRecoveryChallenge] = useState<string | null>(null);

  // Registration Attributes & Conditional Profile State
  const [accountType, setAccountType] = useState<AccountType>('CUSTOMER');
  const [fullName, setFullName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [shopName, setShopName] = useState('');
  const [shopCategory, setShopCategory] = useState<string>(STANDARD_SHOP_CATEGORIES[0]);
  const [categoryDescription, setCategoryDescription] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [addressArea, setAddressArea] = useState('');
  const [addressCity, setAddressCity] = useState('');
  const [addressState, setAddressState] = useState('');
  const [addressPincode, setAddressPincode] = useState('');
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);

  // Form validity for conditional registration
  const isFormValid = useMemo(() => {
    if (accountType === 'CUSTOMER') {
      const trimmed = fullName.trim();
      return trimmed.length >= 2 && trimmed.length <= 100;
    } else {
      const trimmedShop = shopName.trim();
      if (trimmedShop.length < 2 || trimmedShop.length > 150) return false;
      if (!shopCategory || !shopCategory.trim()) return false;
      if (shopCategory === 'Other') {
        const trimmedDesc = categoryDescription.trim();
        if (trimmedDesc.length < 2 || trimmedDesc.length > 100) return false;
      }
      if (addressLine1.trim().length < 2) return false;
      if (addressArea.trim().length < 2) return false;
      if (addressCity.trim().length < 2) return false;
      if (addressState.trim().length < 2) return false;
      if (!/^\d{6}$/.test(addressPincode.trim())) return false;
      if (ownerName.trim().length > 0 && ownerName.trim().length < 2) return false;
      return true;
    }
  }, [
    accountType,
    fullName,
    shopName,
    shopCategory,
    categoryDescription,
    addressLine1,
    addressArea,
    addressCity,
    addressState,
    addressPincode,
    ownerName,
  ]);

  // Lockout & Rate-limit states
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  // Feedback Messages
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorTitle, setErrorTitle] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const requestInFlight = useRef(false);
  const otpVerifyLock = useRef(false);

  // Live countdown timer for lockout
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const interval = setInterval(() => {
      setLockoutSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [lockoutSeconds]);

  // Live countdown timer for OTP resend cooldown
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // Reset transient forms when transitioning steps
  const clearErrors = () => {
    setErrorMsg(null);
    setErrorTitle(null);
    setErrorCode(null);
    setInfoMsg(null);
  };

  const showApiError = (code: string | undefined, message: string) => {
    setErrorCode(code || null);
    if (code === 'NETWORK_ERROR') {
      setErrorTitle('Network connection problem');
      setErrorMsg(message);
      return;
    }
    if (code === 'TIMEOUT') {
      setErrorTitle('Connection timed out');
      setErrorMsg(message);
      return;
    }
    if (code?.startsWith('HTTP_5')) {
      setErrorTitle('Service temporarily unavailable');
      setErrorMsg(message);
      return;
    }
    setErrorTitle(null);
    setErrorMsg(message);
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Screen 1: Canonical PIN Login Handler
  // ─────────────────────────────────────────────────────────────────────────
  const handlePinLogin = async () => {
    if (loading || lockoutSeconds > 0) return;
    clearErrors();

    const normalized = normalizePhoneNumber(mobile, countryCode);
    if (!normalized || mobile.trim().length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }

    if (!/^\d{6}$/.test(pin)) {
      setErrorMsg('PIN must be exactly six numeric digits.');
      return;
    }

    setLoading(true);
    try {
      const res = await pinLogin(normalized, pin);

      if (res.success && res.data?.user) {
        Keyboard.dismiss();
        setUser(res.data.user);
        return;
      }

      if (!res.success) {
        // Handle specific error codes
        const code = res.error?.code;
        if (code === 'ACCOUNT_LOCKED') {
          const retrySec = (res.error as any)?.retryAfterSeconds || 30;
          setLockoutSeconds(retrySec);
          setErrorMsg(`Account is temporarily locked due to multiple failed attempts. Please try again in ${retrySec} seconds.`);
        } else if (code === 'AUTH_MIGRATION_REQUIRED') {
          setErrorMsg('PIN setup required. Please authenticate via OTP to configure your PIN.');
          // Enable user to jump straight into migration flow
          setRegisteredPhone(normalized);
        } else if (code === 'PIN_NOT_SET') {
          setErrorMsg('A PIN has not been configured for this account. Please use Forgot PIN or OTP login.');
        } else if (code === 'RATE_LIMIT_EXCEEDED') {
          setErrorMsg('Too many sign-in attempts. Please wait a moment before trying again.');
        } else {
          showApiError(
            res.error?.code,
            res.error?.message || 'Mobile number or PIN is incorrect, or sign-in is temporarily unavailable.'
          );
        }
        return;
      }
    } catch (err: any) {
      showApiError(
        'NETWORK_ERROR',
        safeCaughtMessage(
          err,
          "Network connection problem. We couldn't connect to the server. Please check your internet connection and try again later."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Screen 2 & 8: Request Firebase Phone OTP
  // ─────────────────────────────────────────────────────────────────────────
  const handleSendOtp = async (purpose: 'REGISTER' | 'FORGOT_PIN' | 'MIGRATE', resend = false) => {
    if (requestInFlight.current || loading || (resend && cooldown > 0)) return;
    clearErrors();

    const phoneToUse = purpose === 'MIGRATE' && registeredPhone ? registeredPhone : mobile;
    const normalized = normalizePhoneNumber(phoneToUse, countryCode);
    if (!normalized || phoneToUse.trim().length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }

    requestInFlight.current = true;
    setLoading(true);
    if (__DEV__) {
      console.log(`[HISAAB_OTP][01_SEND] Starting send: purpose=${purpose}, resend=${resend}, Platform=${Platform.OS}`);
    }
    try {
      const vid = await sendPhoneVerificationCode(normalized, resend, {
        onAutoVerified: async () => {
          // Native Android auto-verification callback
          if (__DEV__) {
            console.log(`[HISAAB_OTP][02_CONFIRM] onAutoVerified callback triggered`);
          }
          if (purpose === 'REGISTER') {
            await handleFinishRegistrationOtp();
          } else if (purpose === 'FORGOT_PIN') {
            await handleFinishForgotPinOtp();
          } else if (purpose === 'MIGRATE') {
            await handleFinishMigrateOtp();
          }
        },
        onVerificationError: (error: unknown) => {
          logPhoneAuthError(error, 'send');
          setErrorMsg(getPhoneAuthErrorMessage(error));
        },
      });

      setRegisteredPhone(normalized);
      setVerificationId(vid);
      setCooldown(60);
      if (consumeAutoVerificationCompleted()) {
        return;
      }
      setInfoMsg(`Verification code sent to ${normalized}.`);

      if (purpose === 'REGISTER') {
        setStep('REGISTER_OTP');
      } else if (purpose === 'FORGOT_PIN') {
        setStep('FORGOT_PIN_OTP');
      } else if (purpose === 'MIGRATE') {
        setStep('REGISTER_OTP'); // Reuse OTP verification screen
      }
    } catch (error) {
      logPhoneAuthError(error, 'send');
      setErrorMsg(getPhoneAuthErrorMessage(error));
    } finally {
      requestInFlight.current = false;
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Screen 3: Verify Registration OTP
  // ─────────────────────────────────────────────────────────────────────────
  const handleFinishRegistrationOtp = async () => {
    if (otpVerifyLock.current) return;
    otpVerifyLock.current = true;
    const tokenStart = Date.now();
    try {
      if (__DEV__) {
        console.log(`[HISAAB_OTP][04_ID_TOKEN] Requesting Firebase ID token`);
      }
      let idToken: string;
      try {
        idToken = await getFirebaseIdToken();
      } catch (tokenErr: any) {
        if (__DEV__) {
          console.warn(`[HISAAB_OTP][04_ID_TOKEN] Token acquisition failed:`, tokenErr?.message);
        }
        setErrorMsg('Firebase ID token generation failed. Please try again.');
        return;
      }

      if (__DEV__) {
        console.log(`[HISAAB_OTP][04_ID_TOKEN] Token acquired: hasToken=${Boolean(idToken)}, length=${idToken?.length}, elapsed=${Date.now() - tokenStart}ms`);
      }

      const verifyStart = Date.now();
      if (__DEV__) {
        console.log(`[HISAAB_OTP][05_BACKEND_VERIFY] Calling POST /api/v1/auth/register/verify-otp`);
      }
      const res = await registerVerifyOtp(registeredPhone, idToken);
      const verifyElapsed = Date.now() - verifyStart;

      if (__DEV__) {
        console.log(`[HISAAB_OTP][05_BACKEND_VERIFY] Backend response received: success=${res.success}, elapsed=${verifyElapsed}ms, code=${res.success ? 'OK' : res.error?.code}`);
      }

      if (res.success && res.data?.registrationChallenge) {
        if (__DEV__) {
          console.log(`[HISAAB_OTP][06_CHALLENGE] Challenge received: hasChallenge=true, expiresInSeconds=${res.data.expiresInSeconds}`);
        }
        setRegistrationChallenge(res.data.registrationChallenge);
        setPin('');
        setConfirmPin('');
        setStep('CREATE_PIN');
      } else if (!res.success) {
        const backendCode = res.error?.code || 'VERIFICATION_FAILED';
        const backendMsg = res.error?.message || 'Verification could not be completed.';
        if (__DEV__) {
          console.warn(`[HISAAB_OTP][05_BACKEND_VERIFY] Backend rejected: code=${backendCode}, message=${backendMsg}`);
        }
        setErrorMsg(mapRegistrationVerificationError(backendCode, backendMsg));
      }
    } catch (err: any) {
      if (__DEV__) {
        console.warn(`[HISAAB_OTP][05_BACKEND_VERIFY] Exception during OTP verification finish:`, err?.message);
      }
      const msg = safeCaughtMessage(err, '');
      if (msg.startsWith('Network connection problem') || msg === 'Connection timed out. Please try again.') {
        showApiError('NETWORK_ERROR', "Network connection problem. We couldn't connect to the server. Please check your internet connection and try again later.");
      } else {
        setErrorMsg('Verification failed. Please request a new code and try again.');
      }
    } finally {
      otpVerifyLock.current = false;
    }
  };

  const handleVerifyRegistrationOtp = async () => {
    if (loading || otp.length !== 6 || !verificationId) return;
    clearErrors();
    setLoading(true);
    const confirmStart = Date.now();

    try {
      if (__DEV__) {
        console.log(`[HISAAB_OTP][02_CONFIRM] Submitting OTP confirmation: Platform=${Platform.OS}`);
      }
      await confirmPhoneVerificationCode(verificationId, otp);
      if (__DEV__) {
        console.log(`[HISAAB_OTP][02_CONFIRM] OTP confirmation resolved in ${Date.now() - confirmStart}ms`);
      }
      await handleFinishRegistrationOtp();
    } catch (error: any) {
      const elapsed = Date.now() - confirmStart;
      const code = getPhoneAuthErrorCode(error) || error?.code || 'unknown';
      const msg = error?.message || 'OTP confirmation failed';
      if (__DEV__) {
        console.warn(`[HISAAB_OTP][02_CONFIRM] OTP confirmation rejected: code=${code}, message=${msg}, elapsed=${elapsed}ms`);
      }
      logPhoneAuthError(error, 'verify');
      setErrorMsg(getPhoneAuthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Screen 7: Finalize Registration
  // ─────────────────────────────────────────────────────────────────────────
  const handleCompleteRegistration = async () => {
    if (loading || !registrationChallenge || !isFormValid) return;
    clearErrors();

    if (!/^\d{6}$/.test(pin)) {
      setErrorMsg('PIN must be exactly six numeric digits.');
      return;
    }

    if (pin !== confirmPin) {
      setErrorMsg('PIN and confirmation PIN do not match.');
      return;
    }

    setLoading(true);
    try {
      const payload: RegisterCompletePayload = {
        registrationChallenge,
        pin,
        confirmPin,
        accountType,
      };

      if (accountType === 'CUSTOMER') {
        payload.fullName = fullName.trim();
      } else {
        payload.name = ownerName.trim() || undefined;
        payload.shopName = shopName.trim();
        payload.shopCategory = shopCategory.trim();
        if (shopCategory === 'Other') {
          payload.categoryDescription = categoryDescription.trim();
        }
        payload.shopAddress = {
          line1: addressLine1.trim(),
          line2: addressLine2.trim() || undefined,
          area: addressArea.trim(),
          city: addressCity.trim(),
          state: addressState.trim(),
          pincode: addressPincode.trim(),
        };
      }

      const res = await registerComplete(payload);

      if (res.success && res.data?.user) {
        Keyboard.dismiss();
        setUser(res.data.user);
      } else if (!res.success) {
        setErrorMsg(res.error?.message || 'Account registration could not be completed.');
      }
    } catch (err: any) {
      showApiError('NETWORK_ERROR', safeCaughtMessage(err, 'Registration failed due to a network error. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Screen 8 & 9: Forgot PIN Flow
  // ─────────────────────────────────────────────────────────────────────────
  const handleFinishForgotPinOtp = async () => {
    if (otpVerifyLock.current) return;
    otpVerifyLock.current = true;
    try {
      const idToken = await getFirebaseIdToken();
      const res = await forgotPinVerifyOtp(registeredPhone, idToken);

      if (res.success && res.data?.recoveryChallenge) {
        setRecoveryChallenge(res.data.recoveryChallenge);
        setPin('');
        setConfirmPin('');
        setStep('RESET_PIN');
      } else if (!res.success) {
        setErrorMsg(mapRegistrationVerificationError(res.error?.code || '', res.error?.message || 'Recovery verification failed. Please try again.'));
      }
    } catch (err: any) {
      showApiError('NETWORK_ERROR', safeCaughtMessage(err, 'Recovery verification failed.'));
    } finally {
      otpVerifyLock.current = false;
    }
  };

  const handleVerifyForgotPinOtp = async () => {
    if (loading || otp.length !== 6 || !verificationId) return;
    clearErrors();
    setLoading(true);

    try {
      await confirmPhoneVerificationCode(verificationId, otp);
      await handleFinishForgotPinOtp();
    } catch (error) {
      logPhoneAuthError(error, 'verify');
      setErrorMsg(getPhoneAuthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPin = async () => {
    if (loading || !recoveryChallenge) return;
    clearErrors();

    if (!/^\d{6}$/.test(pin)) {
      setErrorMsg('New PIN must be exactly six numeric digits.');
      return;
    }

    if (pin !== confirmPin) {
      setErrorMsg('PIN and confirmation PIN do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await forgotPinReset({
        recoveryChallenge,
        newPin: pin,
        confirmPin,
      });

      if (res.success) {
        // Success: Clear challenges and return to login screen
        setPin('');
        setConfirmPin('');
        setRecoveryChallenge(null);
        setSuccessBanner('PIN reset successfully! Please sign in with your new PIN.');
        setStep('LOGIN');
      } else {
        setErrorMsg(res.error?.message || 'Failed to reset PIN. Please try again.');
      }
    } catch (err: any) {
      showApiError('NETWORK_ERROR', safeCaughtMessage(err, 'PIN reset failed due to a network error.'));
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Screen 10: PIN Migration for Unmigrated Firebase Accounts
  // ─────────────────────────────────────────────────────────────────────────
  const handleFinishMigrateOtp = async () => {
    if (otpVerifyLock.current) return;
    otpVerifyLock.current = true;
    try {
      const idToken = await getFirebaseIdToken();
      const res = await exchangeFirebaseToken(idToken);
      if (res.success) {
        setPin('');
        setConfirmPin('');
        setStep('MIGRATE_PIN');
      } else {
        setErrorMsg(res.error?.message || 'Failed to verify account.');
      }
    } catch (err: any) {
      showApiError('NETWORK_ERROR', safeCaughtMessage(err, 'Sign in failed.'));
    } finally {
      otpVerifyLock.current = false;
    }
  };

  const handleExecutePinMigrate = async () => {
    if (loading) return;
    clearErrors();

    if (!/^\d{6}$/.test(pin)) {
      setErrorMsg('PIN must be exactly six numeric digits.');
      return;
    }

    if (pin !== confirmPin) {
      setErrorMsg('PIN and confirmation PIN do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await migratePin(pin, confirmPin);
      if (res.success) {
        setSuccessBanner('PIN set successfully! Loading your account...');
        await refreshProfile();
      } else {
        setErrorMsg(res.error?.message || 'Failed to set PIN. Please try again.');
      }
    } catch (err: any) {
      showApiError('NETWORK_ERROR', safeCaughtMessage(err, 'Failed to set PIN due to network error.'));
    } finally {
      setLoading(false);
    }
  };

  const topInset = Math.max(insets.top, 16);
  const bottomInset = Math.max(insets.bottom, 16);

  // ─────────────────────────────────────────────────────────────────────────
  // Render Helpers
  // ─────────────────────────────────────────────────────────────────────────

  const renderHeader = (title: string, subtitle: string) => (
    <View style={styles.header}>
      {onBackToHome && (
        <TouchableOpacity
          onPress={onBackToHome}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12, alignSelf: 'flex-start' }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={{ fontSize: 16, color: colors.primary, fontWeight: '700' }}>←</Text>
          <Text style={{ fontSize: 13, fontWeight: '600', color: colors.primary }}>Back to Home</Text>
        </TouchableOpacity>
      )}
      <View style={styles.brandingRow}>
        <Image source={require('../../assets/hisaab-icon.jpg')} style={styles.brandMark} accessibilityLabel="Hisaab" />
        <Text style={[styles.brandTitle, { color: colors.primary }]}>{APP_CONFIG.name}</Text>
      </View>
      <Text style={[styles.screenTitle, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.screenSubtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
    </View>
  );

  return (
    <KeyboardAwareScreen
      ref={screenRef}
      style={[styles.screenContainer, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: topInset + (isMobile ? 12 : 36),
          paddingHorizontal: isMobile ? 16 : 24,
        },
      ]}
      centerContent={step !== 'SELECT_ACCOUNT_TYPE'}
      extraScrollHeight={isMobile ? 64 : 24}
      showsVerticalScrollIndicator={false}
    >
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.xl,
              ...shadows.md,
            },
            step === 'SELECT_ACCOUNT_TYPE' && {
              maxWidth: isWide ? 760 : 520,
              padding: isMobile ? 18 : 28,
            },
          ]}
        >
          {/* Success Banner */}
          {successBanner && (
            <AlertBanner
              variant="success"
              message={successBanner}
              onClose={() => setSuccessBanner(null)}
              style={styles.banner}
            />
          )}

          {/* Session Expired Banner */}
          {isSessionExpired && step === 'LOGIN' && !successBanner && (
            <AlertBanner
              variant="warning"
              message="Your session has expired. Please sign in again."
              style={styles.banner}
            />
          )}

          {/* Error Banner */}
          {errorMsg && (
            <AlertBanner
              variant="error"
              title={errorTitle || undefined}
              message={errorMsg}
              onClose={() => {
                setErrorMsg(null);
                setErrorTitle(null);
                setErrorCode(null);
              }}
              action={
                step === 'LOGIN' && isRetryableApiCode(errorCode)
                  ? {
                      label: loading ? 'Retrying…' : 'Retry',
                      onPress: () => {
                        if (!loading) handlePinLogin();
                      },
                    }
                  : undefined
              }
              style={styles.banner}
            />
          )}

          {/* Info Banner */}
          {infoMsg && (
            <AlertBanner
              variant="info"
              message={infoMsg}
              onClose={() => setInfoMsg(null)}
              style={styles.banner}
            />
          )}

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* SCREEN 1: CANONICAL PIN LOGIN                                    */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          {step === 'LOGIN' && (
            <>
              {renderHeader('Welcome Back', 'Sign in with your mobile number and 6-digit PIN')}

              {/* Mobile Input */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>Mobile Number</Text>
                <View style={[styles.phoneRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <View style={[styles.countryCodeBadge, { borderRightColor: colors.border }]}>
                    <Text style={[styles.countryCodeText, { color: colors.text }]}>{countryCode}</Text>
                  </View>
                  <TextInput
                    style={[styles.phoneInput, { color: colors.text }]}
                    value={mobile}
                    onChangeText={(t) => {
                      setMobile(t.replace(/\D/g, '').slice(0, 10));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onFocus={() => handleInputFocus(40)}
                    placeholder="98765 43210"
                    placeholderTextColor={colors.placeholder || '#94A3B8'}
                    keyboardType="phone-pad"
                    maxLength={10}
                    editable={!loading}
                  />
                </View>
              </View>

              {/* PIN Input */}
              <View style={styles.inputGroup}>
                <View style={styles.labelRow}>
                  <Text style={[styles.inputLabel, { color: colors.text }]}>Security PIN</Text>
                  <TouchableOpacity
                    onPress={() => {
                      clearErrors();
                      setStep('FORGOT_PIN_PHONE');
                    }}
                    disabled={loading}
                  >
                    <Text style={[styles.forgotPinLink, { color: colors.primary }]}>Forgot PIN?</Text>
                  </TouchableOpacity>
                </View>
                <View style={[styles.pinRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <TextInput
                    style={[styles.pinInput, { color: colors.text }]}
                    value={pin}
                    onChangeText={(t) => {
                      setPin(t.replace(/\D/g, '').slice(0, 6));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onFocus={() => handleInputFocus(140)}
                    placeholder="••••••"
                    placeholderTextColor={colors.placeholder || '#94A3B8'}
                    keyboardType="numeric"
                    secureTextEntry={!showPin}
                    maxLength={6}
                    editable={!loading && lockoutSeconds === 0}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPin(!showPin)}
                    style={styles.eyeBtn}
                    accessibilityLabel={showPin ? 'Hide PIN' : 'Show PIN'}
                  >
                    <Icon name={showPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Lockout Notice */}
              {lockoutSeconds > 0 && (
                <View style={[styles.lockoutBadge, { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' }]}>
                  <Icon name="alert-circle" size={18} color="#DC2626" />
                  <Text style={styles.lockoutText}>
                    Sign-in locked. Retry available in <Text style={{ fontWeight: '700' }}>{lockoutSeconds}s</Text>
                  </Text>
                </View>
              )}

              {/* Sign In Button */}
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: loading || mobile.length < 10 || pin.length !== 6 || lockoutSeconds > 0 ? 0.6 : 1,
                  },
                ]}
                onPress={handlePinLogin}
                disabled={loading || mobile.length < 10 || pin.length !== 6 || lockoutSeconds > 0}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Sign In</Text>
                )}
              </TouchableOpacity>

              {/* Register Prompt */}
              <View style={styles.footerRow}>
                <Text style={[styles.footerText, { color: colors.textSecondary }]}>New to Hisaab? </Text>
                <TouchableOpacity
                  onPress={() => {
                    clearErrors();
                    setStep('REGISTER_PHONE');
                  }}
                  disabled={loading}
                >
                  <Text style={[styles.footerLink, { color: colors.primary }]}>Create an account</Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* SCREEN 2: REGISTRATION - MOBILE NUMBER                            */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          {step === 'REGISTER_PHONE' && (
            <>
              {renderHeader('Create Account', 'Enter your mobile number to get started with Hisaab')}

              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>Mobile Number</Text>
                <View style={[styles.phoneRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <View style={[styles.countryCodeBadge, { borderRightColor: colors.border }]}>
                    <Text style={[styles.countryCodeText, { color: colors.text }]}>{countryCode}</Text>
                  </View>
                  <TextInput
                    style={[styles.phoneInput, { color: colors.text }]}
                    value={mobile}
                    onChangeText={(t) => {
                      setMobile(t.replace(/\D/g, '').slice(0, 10));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onFocus={() => handleInputFocus(40)}
                    placeholder="98765 43210"
                    placeholderTextColor={colors.placeholder || '#94A3B8'}
                    keyboardType="phone-pad"
                    maxLength={10}
                    editable={!loading}
                  />
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: loading || mobile.length < 10 ? 0.6 : 1,
                  },
                ]}
                onPress={() => handleSendOtp('REGISTER')}
                disabled={loading || mobile.length < 10}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Continue with OTP</Text>
                )}
              </TouchableOpacity>

              <View style={styles.footerRow}>
                <Text style={[styles.footerText, { color: colors.textSecondary }]}>Already have an account? </Text>
                <TouchableOpacity
                  onPress={() => {
                    clearErrors();
                    setStep('LOGIN');
                  }}
                  disabled={loading}
                >
                  <Text style={[styles.footerLink, { color: colors.primary }]}>Sign In</Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* SCREEN 3: REGISTRATION - OTP VERIFICATION                         */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          {step === 'REGISTER_OTP' && (
            <>
              {renderHeader('Verify Phone', `Enter the 6-digit code sent to ${registeredPhone}`)}

              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>6-Digit OTP</Text>
                <TextInput
                  style={[
                    styles.otpInput,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.background,
                      color: colors.text,
                    },
                  ]}
                  value={otp}
                  onChangeText={(t) => {
                    setOtp(t.replace(/\D/g, '').slice(0, 6));
                    if (errorMsg) setErrorMsg(null);
                  }}
                  onFocus={() => handleInputFocus(80)}
                  placeholder="000000"
                  placeholderTextColor={colors.placeholder || '#94A3B8'}
                  keyboardType="numeric"
                  maxLength={6}
                  editable={!loading}
                />
              </View>

              <View style={styles.resendRow}>
                <TouchableOpacity
                  onPress={() => handleSendOtp('REGISTER', true)}
                  disabled={cooldown > 0 || loading}
                >
                  <Text
                    style={[
                      styles.resendText,
                      { color: cooldown > 0 ? colors.placeholder : colors.primary },
                    ]}
                  >
                    {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend Code'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    clearPhoneVerificationSession();
                    setOtp('');
                    clearErrors();
                    setStep('REGISTER_PHONE');
                  }}
                  disabled={loading}
                >
                  <Text style={[styles.changePhoneText, { color: colors.textSecondary }]}>Change Number</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: loading || otp.length !== 6 ? 0.6 : 1,
                  },
                ]}
                onPress={handleVerifyRegistrationOtp}
                disabled={loading || otp.length !== 6}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Verify & Create PIN</Text>
                )}
              </TouchableOpacity>
            </>
          )}

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* SCREEN 4: CREATE 6-DIGIT PIN                                      */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          {step === 'CREATE_PIN' && (
            <>
              {renderHeader('Create PIN', 'Choose a secure 6-digit PIN for your Hisaab account')}

              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>6-Digit PIN</Text>
                <View style={[styles.pinRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <TextInput
                    style={[styles.pinInput, { color: colors.text }]}
                    value={pin}
                    onChangeText={(t) => {
                      setPin(t.replace(/\D/g, '').slice(0, 6));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onFocus={() => handleInputFocus(80)}
                    placeholder="••••••"
                    placeholderTextColor={colors.placeholder || '#94A3B8'}
                    keyboardType="numeric"
                    secureTextEntry={!showPin}
                    maxLength={6}
                    editable={!loading}
                  />
                  <TouchableOpacity onPress={() => setShowPin(!showPin)} style={styles.eyeBtn}>
                    <Icon name={showPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: pin.length !== 6 ? 0.6 : 1,
                  },
                ]}
                onPress={() => {
                  if (pin.length === 6) {
                    clearErrors();
                    setStep('CONFIRM_PIN');
                  }
                }}
                disabled={pin.length !== 6}
              >
                <Text style={styles.primaryBtnText}>Continue</Text>
              </TouchableOpacity>
            </>
          )}

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* SCREEN 5: CONFIRM 6-DIGIT PIN                                     */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          {step === 'CONFIRM_PIN' && (
            <>
              {renderHeader('Confirm PIN', 'Re-enter your 6-digit PIN to ensure it matches')}

              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>Confirm 6-Digit PIN</Text>
                <View style={[styles.pinRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <TextInput
                    style={[styles.pinInput, { color: colors.text }]}
                    value={confirmPin}
                    onChangeText={(t) => {
                      setConfirmPin(t.replace(/\D/g, '').slice(0, 6));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onFocus={() => handleInputFocus(80)}
                    placeholder="••••••"
                    placeholderTextColor={colors.placeholder || '#94A3B8'}
                    keyboardType="numeric"
                    secureTextEntry={!showConfirmPin}
                    maxLength={6}
                    editable={!loading}
                  />
                  <TouchableOpacity onPress={() => setShowConfirmPin(!showConfirmPin)} style={styles.eyeBtn}>
                    <Icon name={showConfirmPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: confirmPin.length !== 6 ? 0.6 : 1,
                  },
                ]}
                onPress={() => {
                  if (pin !== confirmPin) {
                    setErrorMsg('PINs do not match. Please re-enter.');
                    return;
                  }
                  clearErrors();
                  Keyboard.dismiss();
                  setStep('SELECT_ACCOUNT_TYPE');
                }}
                disabled={confirmPin.length !== 6}
              >
                <Text style={styles.primaryBtnText}>Confirm & Continue</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.backBtn}
                onPress={() => {
                  setConfirmPin('');
                  setStep('CREATE_PIN');
                }}
              >
                <Text style={[styles.backBtnText, { color: colors.textSecondary }]}>Back to edit PIN</Text>
              </TouchableOpacity>
            </>
          )}

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* SCREEN 6: SELECT ACCOUNT TYPE & CONDITIONAL PROFILE REGISTRATION  */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          {step === 'SELECT_ACCOUNT_TYPE' && (
            <>
              {/* Header with Red 'हि' Badge */}
              <View style={styles.accountHeader}>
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
                <Text style={[styles.mainAccountTitle, { color: colors.text }]}>
                  Choose Your Account Type
                </Text>
                <Text style={[styles.mainAccountSubtitle, { color: colors.textSecondary }]}>
                  Select how you plan to use Hisaab. Roles and permissions adapt automatically.
                </Text>
              </View>

              {/* Cards Container */}
              <View style={[styles.accountCardsContainer, isWide && styles.accountCardsRow]}>
                {/* Account Choice 1: Customer */}
                <TouchableOpacity
                  activeOpacity={0.88}
                  style={[
                    styles.richChoiceCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: accountType === 'CUSTOMER' ? colors.primary : colors.border,
                      borderWidth: accountType === 'CUSTOMER' ? 2 : 1,
                      borderRadius: radius.lg,
                    },
                    accountType === 'CUSTOMER' && {
                      backgroundColor: isDark ? 'rgba(200, 16, 46, 0.08)' : '#FFF6F7',
                    },
                    shadows.sm,
                  ]}
                  onPress={() => {
                    Keyboard.dismiss();
                    setAccountType('CUSTOMER');
                    if (ownerName && !fullName) {
                      setFullName(ownerName);
                    }
                  }}
                  disabled={loading}
                >
                  <View style={styles.richCardHeader}>
                    <View
                      style={[
                        styles.richIconCircle,
                        {
                          backgroundColor:
                            accountType === 'CUSTOMER'
                              ? colors.primary
                              : isDark
                              ? 'rgba(255,255,255,0.08)'
                              : '#F1F5F9',
                        },
                      ]}
                    >
                      <Icon
                        name="wallet"
                        size={22}
                        color={accountType === 'CUSTOMER' ? '#FFFFFF' : colors.textSecondary}
                      />
                    </View>

                    <View style={styles.richTitleArea}>
                      <View style={styles.richTitleRow}>
                        <Text style={[styles.richCardTitle, { color: colors.text }]}>Customer</Text>
                        <View
                          style={[
                            styles.richRoleTag,
                            {
                              backgroundColor:
                                accountType === 'CUSTOMER'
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
                              styles.richRoleTagText,
                              {
                                color:
                                  accountType === 'CUSTOMER'
                                    ? colors.primary
                                    : colors.textSecondary,
                              },
                            ]}
                          >
                            Personal
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.richCardDescription, { color: colors.textSecondary }]}>
                        Track your personal credit balance and view digital statements across stores.
                      </Text>
                    </View>

                    {/* Radio Indicator */}
                    <View
                      style={[
                        styles.richRadioButton,
                        {
                          borderColor: accountType === 'CUSTOMER' ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      {accountType === 'CUSTOMER' && (
                        <View style={[styles.richRadioInner, { backgroundColor: colors.primary }]} />
                      )}
                    </View>
                  </View>

                  <View
                    style={[
                      styles.richDivider,
                      { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E8ECF2' },
                    ]}
                  />

                  {/* Feature Checklist */}
                  <View style={styles.richFeatureList}>
                    <View style={styles.richFeatureItem}>
                      <Icon name="check-circle" size={15} color={colors.success} />
                      <Text style={[styles.richFeatureText, { color: colors.text }]}>
                        Track Udhaar & payments across all registered shops
                      </Text>
                    </View>
                    <View style={styles.richFeatureItem}>
                      <Icon name="check-circle" size={15} color={colors.success} />
                      <Text style={[styles.richFeatureText, { color: colors.text }]}>
                        Instant digital transaction statements & receipts
                      </Text>
                    </View>
                    <View style={styles.richFeatureItem}>
                      <Icon name="check-circle" size={15} color={colors.success} />
                      <Text style={[styles.richFeatureText, { color: colors.text }]}>
                        One-tap discrepancy reporting & disputes
                      </Text>
                    </View>
                    <View style={styles.richFeatureItem}>
                      <Icon name="check-circle" size={15} color={colors.success} />
                      <Text style={[styles.richFeatureText, { color: colors.text }]}>
                        CUSTOMER role only (Safe & lightweight)
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>

                {/* Account Choice 2: Shop Owner */}
                <TouchableOpacity
                  activeOpacity={0.88}
                  style={[
                    styles.richChoiceCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: accountType === 'SHOP_OWNER' ? colors.primary : colors.border,
                      borderWidth: accountType === 'SHOP_OWNER' ? 2 : 1,
                      borderRadius: radius.lg,
                    },
                    accountType === 'SHOP_OWNER' && {
                      backgroundColor: isDark ? 'rgba(200, 16, 46, 0.08)' : '#FFF6F7',
                    },
                    shadows.sm,
                  ]}
                  onPress={() => {
                    Keyboard.dismiss();
                    setAccountType('SHOP_OWNER');
                    if (fullName && !ownerName) {
                      setOwnerName(fullName);
                    }
                  }}
                  disabled={loading}
                >
                  <View style={styles.richCardHeader}>
                    <View
                      style={[
                        styles.richIconCircle,
                        {
                          backgroundColor:
                            accountType === 'SHOP_OWNER'
                              ? colors.primary
                              : isDark
                              ? 'rgba(255,255,255,0.08)'
                              : '#F1F5F9',
                        },
                      ]}
                    >
                      <Icon
                        name="store"
                        size={22}
                        color={accountType === 'SHOP_OWNER' ? '#FFFFFF' : colors.textSecondary}
                      />
                    </View>

                    <View style={styles.richTitleArea}>
                      <View style={styles.richTitleRow}>
                        <Text style={[styles.richCardTitle, { color: colors.text }]}>Shop Owner</Text>
                        <View
                          style={[
                            styles.richRoleTag,
                            {
                              backgroundColor:
                                accountType === 'SHOP_OWNER'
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
                              styles.richRoleTagText,
                              {
                                color:
                                  accountType === 'SHOP_OWNER'
                                    ? colors.primary
                                    : colors.textSecondary,
                              },
                            ]}
                          >
                            Business
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.richCardDescription, { color: colors.textSecondary }]}>
                        Record customer credit, accept payments, and manage store books.
                      </Text>
                    </View>

                    {/* Radio Indicator */}
                    <View
                      style={[
                        styles.richRadioButton,
                        {
                          borderColor: accountType === 'SHOP_OWNER' ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      {accountType === 'SHOP_OWNER' && (
                        <View style={[styles.richRadioInner, { backgroundColor: colors.primary }]} />
                      )}
                    </View>
                  </View>

                  <View
                    style={[
                      styles.richDivider,
                      { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E8ECF2' },
                    ]}
                  />

                  {/* Feature Checklist */}
                  <View style={styles.richFeatureList}>
                    <View style={styles.richFeatureItem}>
                      <Icon name="check-circle" size={15} color={colors.success} />
                      <Text style={[styles.richFeatureText, { color: colors.text }]}>
                        Full Dual Access: Holds both SHOP_OWNER & CUSTOMER roles
                      </Text>
                    </View>
                    <View style={styles.richFeatureItem}>
                      <Icon name="check-circle" size={15} color={colors.success} />
                      <Text style={[styles.richFeatureText, { color: colors.text }]}>
                        Record customer credit (Udhaar) & received payments
                      </Text>
                    </View>
                    <View style={styles.richFeatureItem}>
                      <Icon name="check-circle" size={15} color={colors.success} />
                      <Text style={[styles.richFeatureText, { color: colors.text }]}>
                        Multi-store management, ledger statements & reminders
                      </Text>
                    </View>
                    <View style={styles.richFeatureItem}>
                      <Icon name="check-circle" size={15} color={colors.success} />
                      <Text style={[styles.richFeatureText, { color: colors.text }]}>
                        Switch between Shop Owner and Customer mode anytime
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Conditional Form: Customer */}
              {accountType === 'CUSTOMER' && (
                <View
                  style={[
                    styles.formSection,
                    {
                      backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                      borderColor: colors.border,
                      borderRadius: radius.lg,
                    },
                  ]}
                >
                  <Text style={[styles.sectionHeading, { color: colors.text }]}>
                    Personal Information
                  </Text>

                  {/* Read-only Mobile Number */}
                  <View style={styles.inputGroup}>
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                      Verified Mobile Number
                    </Text>
                    <View
                      style={[
                        styles.readOnlyRow,
                        {
                          borderColor: colors.border,
                          backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#EDF2F7',
                        },
                      ]}
                    >
                      <Text style={[styles.readOnlyText, { color: colors.text }]}>
                        {registeredPhone || normalizePhoneNumber(mobile, countryCode) || mobile}
                      </Text>
                      <View style={styles.verifiedBadge}>
                        <Icon name="check-circle" size={14} color="#15803D" />
                        <Text style={styles.verifiedBadgeText}>Verified</Text>
                      </View>
                    </View>
                  </View>

                  {/* Full Name */}
                  <View style={styles.inputGroup}>
                    <Text style={[styles.inputLabel, { color: colors.text }]}>Full Name *</Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          borderColor:
                            fullName.length > 0 && fullName.trim().length < 2
                              ? colors.error
                              : colors.border,
                          backgroundColor: colors.background,
                          color: colors.text,
                        },
                      ]}
                      value={fullName}
                      onChangeText={setFullName}
                      onFocus={() => handleInputFocus(650)}
                      placeholder="e.g., Ramesh Kumar"
                      placeholderTextColor={colors.placeholder || '#94A3B8'}
                      maxLength={100}
                      editable={!loading}
                    />
                    {fullName.length > 0 && fullName.trim().length < 2 && (
                      <Text style={[styles.errorHelperText, { color: colors.error }]}>
                        Full name must be at least 2 characters.
                      </Text>
                    )}
                  </View>
                </View>
              )}

              {/* Conditional Form: Shop Owner */}
              {accountType === 'SHOP_OWNER' && (
                <View
                  style={[
                    styles.formSection,
                    {
                      backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                      borderColor: colors.border,
                      borderRadius: radius.lg,
                    },
                  ]}
                >
                  <Text style={[styles.sectionHeading, { color: colors.text }]}>
                    Shop Information
                  </Text>

                  {/* Shop Name */}
                  <View style={styles.inputGroup}>
                    <Text style={[styles.inputLabel, { color: colors.text }]}>
                      Shop / Business Name *
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          borderColor:
                            shopName.length > 0 && shopName.trim().length < 2
                              ? colors.error
                              : colors.border,
                          backgroundColor: colors.background,
                          color: colors.text,
                        },
                      ]}
                      value={shopName}
                      onChangeText={setShopName}
                      onFocus={() => handleInputFocus(650)}
                      placeholder="e.g., Ramesh Kirana & General Store"
                      placeholderTextColor={colors.placeholder || '#94A3B8'}
                      maxLength={150}
                      editable={!loading}
                    />
                    {shopName.length > 0 && shopName.trim().length < 2 && (
                      <Text style={[styles.errorHelperText, { color: colors.error }]}>
                        Shop name must be at least 2 characters.
                      </Text>
                    )}
                  </View>

                  {/* Shop Category Dropdown */}
                  <View style={styles.inputGroup}>
                    <Text style={[styles.inputLabel, { color: colors.text }]}>
                      Shop Category *
                    </Text>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => setCategoryPickerOpen(!categoryPickerOpen)}
                      style={[
                        styles.dropdownTrigger,
                        {
                          borderColor: categoryPickerOpen ? colors.primary : colors.border,
                          backgroundColor: colors.background,
                        },
                      ]}
                      disabled={loading}
                    >
                      <Text style={[styles.dropdownTriggerText, { color: colors.text }]}>
                        {shopCategory}
                      </Text>
                      <Icon
                        name={categoryPickerOpen ? 'chevron-up' : 'chevron-down'}
                        size={18}
                        color={colors.textSecondary}
                      />
                    </TouchableOpacity>

                    {/* Category List */}
                    {categoryPickerOpen && (
                      <View
                        style={[
                          styles.dropdownMenu,
                          {
                            borderColor: colors.border,
                            backgroundColor: colors.surface,
                            ...shadows.md,
                          },
                        ]}
                      >
                        <ScrollView
                          nestedScrollEnabled
                          style={styles.dropdownScroll}
                          showsVerticalScrollIndicator
                        >
                          {STANDARD_SHOP_CATEGORIES.map((cat) => (
                            <TouchableOpacity
                              key={cat}
                              style={[
                                styles.dropdownMenuItem,
                                shopCategory === cat && {
                                  backgroundColor: isDark ? 'rgba(200, 16, 46, 0.15)' : '#FFF1F2',
                                },
                              ]}
                              onPress={() => {
                                setShopCategory(cat);
                                setCategoryPickerOpen(false);
                              }}
                            >
                              <Text
                                style={[
                                  styles.dropdownMenuItemText,
                                  {
                                    color: shopCategory === cat ? colors.primary : colors.text,
                                    fontWeight: shopCategory === cat ? '700' : '500',
                                  },
                                ]}
                              >
                                {cat}
                              </Text>
                              {shopCategory === cat && (
                                <Icon name="check" size={16} color={colors.primary} />
                              )}
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    )}

                    {/* Category Description if 'Other' */}
                    {shopCategory === 'Other' && (
                      <View style={{ marginTop: 10 }}>
                        <Text style={[styles.inputLabel, { color: colors.text }]}>
                          Specify Category Description *
                        </Text>
                        <TextInput
                          style={[
                            styles.textInput,
                            {
                              borderColor:
                                categoryDescription.length > 0 &&
                                categoryDescription.trim().length < 2
                                  ? colors.error
                                  : colors.border,
                              backgroundColor: colors.background,
                              color: colors.text,
                            },
                          ]}
                          value={categoryDescription}
                          onChangeText={setCategoryDescription}
                          onFocus={() => handleInputFocus(750)}
                          placeholder="e.g., Handicrafts & Pottery"
                          placeholderTextColor={colors.placeholder || '#94A3B8'}
                          maxLength={100}
                          editable={!loading}
                        />
                        {categoryDescription.length > 0 &&
                          categoryDescription.trim().length < 2 && (
                            <Text style={[styles.errorHelperText, { color: colors.error }]}>
                              Category description must be at least 2 characters.
                            </Text>
                          )}
                      </View>
                    )}
                  </View>

                  {/* Shop Address Section */}
                  <View style={styles.inputGroup}>
                    <Text style={[styles.inputLabel, { color: colors.text }]}>Shop Address *</Text>
                    {/* Line 1 */}
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          borderColor:
                            addressLine1.length > 0 && addressLine1.trim().length < 2
                              ? colors.error
                              : colors.border,
                          backgroundColor: colors.background,
                          color: colors.text,
                          marginBottom: 8,
                        },
                      ]}
                      value={addressLine1}
                      onChangeText={setAddressLine1}
                      onFocus={() => handleInputFocus(850)}
                      placeholder="Address Line 1 (Shop No., Building, Street) *"
                      placeholderTextColor={colors.placeholder || '#94A3B8'}
                      maxLength={150}
                      editable={!loading}
                    />

                    {/* Line 2 (Optional) */}
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          borderColor: colors.border,
                          backgroundColor: colors.background,
                          color: colors.text,
                          marginBottom: 8,
                        },
                      ]}
                      value={addressLine2}
                      onChangeText={setAddressLine2}
                      onFocus={() => handleInputFocus(920)}
                      placeholder="Address Line 2 (Landmark, Floor - Optional)"
                      placeholderTextColor={colors.placeholder || '#94A3B8'}
                      maxLength={150}
                      editable={!loading}
                    />

                    {/* Row: Area & City */}
                    <View style={styles.inlineRow}>
                      <View style={{ flex: 1 }}>
                        <TextInput
                          style={[
                            styles.textInput,
                            {
                              borderColor:
                                addressArea.length > 0 && addressArea.trim().length < 2
                                  ? colors.error
                                  : colors.border,
                              backgroundColor: colors.background,
                              color: colors.text,
                            },
                          ]}
                          value={addressArea}
                          onChangeText={setAddressArea}
                          onFocus={() => handleInputFocus(990)}
                          placeholder="Area / Colony *"
                          placeholderTextColor={colors.placeholder || '#94A3B8'}
                          maxLength={100}
                          editable={!loading}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <TextInput
                          style={[
                            styles.textInput,
                            {
                              borderColor:
                                addressCity.length > 0 && addressCity.trim().length < 2
                                  ? colors.error
                                  : colors.border,
                              backgroundColor: colors.background,
                              color: colors.text,
                            },
                          ]}
                          value={addressCity}
                          onChangeText={setAddressCity}
                          onFocus={() => handleInputFocus(990)}
                          placeholder="City *"
                          placeholderTextColor={colors.placeholder || '#94A3B8'}
                          maxLength={100}
                          editable={!loading}
                        />
                      </View>
                    </View>

                    {/* Row: State & PIN Code */}
                    <View style={[styles.inlineRow, { marginTop: 8 }]}>
                      <View style={{ flex: 1 }}>
                        <TextInput
                          style={[
                            styles.textInput,
                            {
                              borderColor:
                                addressState.length > 0 && addressState.trim().length < 2
                                  ? colors.error
                                  : colors.border,
                              backgroundColor: colors.background,
                              color: colors.text,
                            },
                          ]}
                          value={addressState}
                          onChangeText={setAddressState}
                          onFocus={() => handleInputFocus(1060)}
                          placeholder="State *"
                          placeholderTextColor={colors.placeholder || '#94A3B8'}
                          maxLength={100}
                          editable={!loading}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <TextInput
                          style={[
                            styles.textInput,
                            {
                              borderColor:
                                addressPincode.length > 0 &&
                                !/^\d{6}$/.test(addressPincode.trim())
                                  ? colors.error
                                  : colors.border,
                              backgroundColor: colors.background,
                              color: colors.text,
                            },
                          ]}
                          value={addressPincode}
                          onChangeText={(t) =>
                            setAddressPincode(t.replace(/\D/g, '').slice(0, 6))
                          }
                          onFocus={() => handleInputFocus(1060)}
                          placeholder="PIN Code (6 digits) *"
                          placeholderTextColor={colors.placeholder || '#94A3B8'}
                          keyboardType="numeric"
                          maxLength={6}
                          editable={!loading}
                        />
                      </View>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.richDivider,
                      {
                        backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E8ECF2',
                        marginVertical: 14,
                      },
                    ]}
                  />

                  {/* Personal Information */}
                  <Text style={[styles.sectionHeading, { color: colors.text }]}>
                    Personal Information
                  </Text>

                  {/* Owner Display Name (Optional) */}
                  <View style={styles.inputGroup}>
                    <Text style={[styles.inputLabel, { color: colors.text }]}>
                      Owner Name (Optional)
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          borderColor: colors.border,
                          backgroundColor: colors.background,
                          color: colors.text,
                        },
                      ]}
                      value={ownerName}
                      onChangeText={setOwnerName}
                      onFocus={() => handleInputFocus(1140)}
                      placeholder="e.g., Ramesh Kumar"
                      placeholderTextColor={colors.placeholder || '#94A3B8'}
                      maxLength={100}
                      editable={!loading}
                    />
                  </View>

                  {/* Read-only Mobile Number */}
                  <View style={styles.inputGroup}>
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                      Verified Mobile Number
                    </Text>
                    <View
                      style={[
                        styles.readOnlyRow,
                        {
                          borderColor: colors.border,
                          backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#EDF2F7',
                        },
                      ]}
                    >
                      <Text style={[styles.readOnlyText, { color: colors.text }]}>
                        {registeredPhone || normalizePhoneNumber(mobile, countryCode) || mobile}
                      </Text>
                      <View style={styles.verifiedBadge}>
                        <Icon name="check-circle" size={14} color="#15803D" />
                        <Text style={styles.verifiedBadgeText}>Verified</Text>
                      </View>
                    </View>
                  </View>
                </View>
              )}

              {/* Complete Registration Button */}
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: loading || !isFormValid ? 0.5 : 1,
                    marginTop: 8,
                  },
                ]}
                onPress={handleCompleteRegistration}
                disabled={loading || !isFormValid}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Complete Registration</Text>
                )}
              </TouchableOpacity>

              {/* Back to Edit PIN */}
              <TouchableOpacity
                style={styles.backBtn}
                onPress={() => {
                  setConfirmPin('');
                  setStep('CREATE_PIN');
                }}
                disabled={loading}
              >
                <Text style={[styles.backBtnText, { color: colors.textSecondary }]}>
                  Back to edit PIN
                </Text>
              </TouchableOpacity>
            </>
          )}

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* SCREEN 8: FORGOT PIN - MOBILE NUMBER                             */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          {step === 'FORGOT_PIN_PHONE' && (
            <>
              {renderHeader('Reset Security PIN', 'Enter your registered mobile number to receive a verification code')}

              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>Registered Mobile Number</Text>
                <View style={[styles.phoneRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <View style={[styles.countryCodeBadge, { borderRightColor: colors.border }]}>
                    <Text style={[styles.countryCodeText, { color: colors.text }]}>{countryCode}</Text>
                  </View>
                  <TextInput
                    style={[styles.phoneInput, { color: colors.text }]}
                    value={mobile}
                    onChangeText={(t) => {
                      setMobile(t.replace(/\D/g, '').slice(0, 10));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onFocus={() => handleInputFocus(40)}
                    placeholder="98765 43210"
                    placeholderTextColor={colors.placeholder || '#94A3B8'}
                    keyboardType="phone-pad"
                    maxLength={10}
                    editable={!loading}
                  />
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: loading || mobile.length < 10 ? 0.6 : 1,
                  },
                ]}
                onPress={() => handleSendOtp('FORGOT_PIN')}
                disabled={loading || mobile.length < 10}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Send Verification Code</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.backBtn}
                onPress={() => {
                  clearErrors();
                  setStep('LOGIN');
                }}
                disabled={loading}
              >
                <Text style={[styles.backBtnText, { color: colors.textSecondary }]}>Back to Sign In</Text>
              </TouchableOpacity>
            </>
          )}

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* SCREEN 8 CONTINUED: FORGOT PIN - OTP VERIFICATION                */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          {step === 'FORGOT_PIN_OTP' && (
            <>
              {renderHeader('Verify Identity', `Enter the 6-digit code sent to ${registeredPhone}`)}

              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>6-Digit OTP</Text>
                <TextInput
                  style={[
                    styles.otpInput,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.background,
                      color: colors.text,
                    },
                  ]}
                  value={otp}
                  onChangeText={(t) => {
                    setOtp(t.replace(/\D/g, '').slice(0, 6));
                    if (errorMsg) setErrorMsg(null);
                  }}
                  onFocus={() => handleInputFocus(80)}
                  placeholder="000000"
                  placeholderTextColor={colors.placeholder || '#94A3B8'}
                  keyboardType="numeric"
                  maxLength={6}
                  editable={!loading}
                />
              </View>

              <View style={styles.resendRow}>
                <TouchableOpacity
                  onPress={() => handleSendOtp('FORGOT_PIN', true)}
                  disabled={cooldown > 0 || loading}
                >
                  <Text
                    style={[
                      styles.resendText,
                      { color: cooldown > 0 ? colors.placeholder : colors.primary },
                    ]}
                  >
                    {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend Code'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    clearPhoneVerificationSession();
                    setOtp('');
                    clearErrors();
                    setStep('FORGOT_PIN_PHONE');
                  }}
                  disabled={loading}
                >
                  <Text style={[styles.changePhoneText, { color: colors.textSecondary }]}>Change Number</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: loading || otp.length !== 6 ? 0.6 : 1,
                  },
                ]}
                onPress={handleVerifyForgotPinOtp}
                disabled={loading || otp.length !== 6}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Verify & Reset PIN</Text>
                )}
              </TouchableOpacity>
            </>
          )}

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* SCREEN 9: RESET PIN                                              */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          {step === 'RESET_PIN' && (
            <>
              {renderHeader('Set New PIN', 'Choose a new 6-digit PIN for your Hisaab account')}

              {/* New PIN */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>New 6-Digit PIN</Text>
                <View style={[styles.pinRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <TextInput
                    style={[styles.pinInput, { color: colors.text }]}
                    value={pin}
                    onChangeText={(t) => {
                      setPin(t.replace(/\D/g, '').slice(0, 6));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onFocus={() => handleInputFocus(80)}
                    placeholder="••••••"
                    placeholderTextColor={colors.placeholder || '#94A3B8'}
                    keyboardType="numeric"
                    secureTextEntry={!showPin}
                    maxLength={6}
                    editable={!loading}
                  />
                  <TouchableOpacity onPress={() => setShowPin(!showPin)} style={styles.eyeBtn}>
                    <Icon name={showPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Confirm New PIN */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>Confirm New PIN</Text>
                <View style={[styles.pinRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <TextInput
                    style={[styles.pinInput, { color: colors.text }]}
                    value={confirmPin}
                    onChangeText={(t) => {
                      setConfirmPin(t.replace(/\D/g, '').slice(0, 6));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onFocus={() => handleInputFocus(80)}
                    placeholder="••••••"
                    placeholderTextColor={colors.placeholder || '#94A3B8'}
                    keyboardType="numeric"
                    secureTextEntry={!showConfirmPin}
                    maxLength={6}
                    editable={!loading}
                  />
                  <TouchableOpacity onPress={() => setShowConfirmPin(!showConfirmPin)} style={styles.eyeBtn}>
                    <Icon name={showConfirmPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: loading || pin.length !== 6 || confirmPin.length !== 6 ? 0.6 : 1,
                  },
                ]}
                onPress={handleResetPin}
                disabled={loading || pin.length !== 6 || confirmPin.length !== 6}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Save New PIN</Text>
                )}
              </TouchableOpacity>
            </>
          )}

          {/* ═════════════════════════════════════════════════════════════════ */}
          {/* SCREEN 10: PIN MIGRATION INLINE HANDLER                          */}
          {/* ═════════════════════════════════════════════════════════════════ */}
          {step === 'MIGRATE_PIN' && (
            <>
              {renderHeader('Configure Security PIN', 'Your account is verified! Create a 6-digit PIN for future sign-ins.')}

              {/* PIN Input */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>New 6-Digit PIN</Text>
                <View style={[styles.pinRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <TextInput
                    style={[styles.pinInput, { color: colors.text }]}
                    value={pin}
                    onChangeText={(t) => {
                      setPin(t.replace(/\D/g, '').slice(0, 6));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onFocus={() => handleInputFocus(80)}
                    placeholder="••••••"
                    placeholderTextColor={colors.placeholder || '#94A3B8'}
                    keyboardType="numeric"
                    secureTextEntry={!showPin}
                    maxLength={6}
                    editable={!loading}
                  />
                  <TouchableOpacity onPress={() => setShowPin(!showPin)} style={styles.eyeBtn}>
                    <Icon name={showPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Confirm PIN Input */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.text }]}>Confirm 6-Digit PIN</Text>
                <View style={[styles.pinRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <TextInput
                    style={[styles.pinInput, { color: colors.text }]}
                    value={confirmPin}
                    onChangeText={(t) => {
                      setConfirmPin(t.replace(/\D/g, '').slice(0, 6));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onFocus={() => handleInputFocus(80)}
                    placeholder="••••••"
                    placeholderTextColor={colors.placeholder || '#94A3B8'}
                    keyboardType="numeric"
                    secureTextEntry={!showConfirmPin}
                    maxLength={6}
                    editable={!loading}
                  />
                  <TouchableOpacity onPress={() => setShowConfirmPin(!showConfirmPin)} style={styles.eyeBtn}>
                    <Icon name={showConfirmPin ? 'eye-off' : 'eye'} size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: loading || pin.length !== 6 || confirmPin.length !== 6 ? 0.6 : 1,
                  },
                ]}
                onPress={handleExecutePinMigrate}
                disabled={loading || pin.length !== 6 || confirmPin.length !== 6}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Enable PIN & Continue</Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    padding: 24,
    borderWidth: 1,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  brandingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  brandMark: {
    width: 32,
    height: 32,
    borderRadius: 8,
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  screenSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  banner: {
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 16,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  forgotPinLink: {
    fontSize: 13,
    fontWeight: '600',
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  countryCodeBadge: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRightWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countryCodeText: {
    fontSize: 15,
    fontWeight: '700',
  },
  phoneInput: {
    flex: 1,
    height: 48,
    paddingHorizontal: 12,
    fontSize: 16,
    fontWeight: '500',
  },
  pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  pinInput: {
    flex: 1,
    height: 48,
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: 4,
  },
  otpInput: {
    height: 52,
    borderWidth: 1,
    borderRadius: 10,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 8,
  },
  textInput: {
    height: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  eyeBtn: {
    padding: 8,
  },
  lockoutBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 16,
  },
  lockoutText: {
    color: '#B91C1C',
    fontSize: 13,
    flex: 1,
  },
  resendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  resendText: {
    fontSize: 13,
    fontWeight: '600',
  },
  changePhoneText: {
    fontSize: 13,
  },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    gap: 12,
  },
  choiceIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceDetails: {
    flex: 1,
  },
  choiceTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 3,
  },
  choiceDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    marginBottom: 14,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  backBtn: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '500',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  footerText: {
    fontSize: 14,
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '700',
  },
  accountHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  brandBadge: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  brandBadgeText: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif-medium',
  },
  mainAccountTitle: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: -0.3,
  },
  mainAccountSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    maxWidth: 480,
  },
  accountCardsContainer: {
    flexDirection: 'column',
    gap: 14,
    marginBottom: 18,
  },
  accountCardsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  richChoiceCard: {
    flex: 1,
    padding: 18,
  },
  richCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  richIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  richTitleArea: {
    flex: 1,
  },
  richTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  richCardTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  richRoleTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  richRoleTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  richCardDescription: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  richRadioButton: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
    marginTop: 2,
  },
  richRadioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  richDivider: {
    height: 1,
    marginVertical: 12,
  },
  richFeatureList: {
    gap: 7,
  },
  richFeatureItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  richFeatureText: {
    fontSize: 12,
    lineHeight: 16.5,
    flex: 1,
  },
  formSection: {
    padding: 16,
    borderWidth: 1,
    marginBottom: 18,
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 14,
  },
  readOnlyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
  },
  readOnlyText: {
    fontSize: 15,
    fontWeight: '600',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  verifiedBadgeText: {
    color: '#15803D',
    fontSize: 11.5,
    fontWeight: '700',
  },
  errorHelperText: {
    fontSize: 12,
    marginTop: 4,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
  },
  dropdownTriggerText: {
    fontSize: 15,
    fontWeight: '500',
  },
  dropdownMenu: {
    marginTop: 6,
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
    maxHeight: 220,
    zIndex: 99,
  },
  dropdownScroll: {
    maxHeight: 220,
  },
  dropdownMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 0.5,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  dropdownMenuItemText: {
    fontSize: 14,
  },
  inlineRow: {
    flexDirection: 'row',
    gap: 10,
  },
});
