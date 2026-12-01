import { NativeModules, Platform } from 'react-native';
import { httpFailureError, networkFailureError } from './userFacingError';
import {
  HealthResponse,
  ReadinessResponse,
  ApiResponse,
  RequestOtpResponse,
  VerifyOtpResponse,
  SelectAccountTypePayload,
  SelectAccountTypeResponse,
  UpgradeToShopOwnerPayload,
  UpgradeToShopOwnerResponse,
  SwitchModePayload,
  SwitchModeResponse,
  UserProfile,
  AuthTokens,
  ShopDTO,
  CreateShopPayload,
  UpdateShopPayload,
  DeleteShopResponse,
  ShopCustomerDTO,
  AddCustomerPayload,
  CreditEntryDTO,
  CreateCreditPayload,
  UpdateCreditPayload,
  PaymentDTO,
  RecordPaymentPayload,
  UpdatePaymentPayload,
  ShopDashboardDTO,
  CustomerMultiShopLedgerDTO,
  PaginatedData,
  ShopInvitationDTO,
  PublicInvitationDetailsDTO,
  AcceptInvitationResponse,
  AdminDashboardMetricsDTO,
  AdminUserListItemDTO,
  AdminShopListItemDTO,
  MobileDeviceDTO,
  GoogleAdConfigDTO,
  UpdateAdConfigPayload,
  AdminAuditLogDTO,
  AdminTransactionListItemDTO,
  AdminDisputeDTO,
  AdminSupportTicketDTO,
  AdminNotificationDTO,
  AdminSystemHealthDTO,
  AdminUserDetailsDTO,
  AdminUpdateUserProfilePayload,
  AdminUserAuditLogItemDTO,
  UserStatus,
  AdminStoreDetailsDTO,
  AdminStoreCustomerItemDTO,
  AdminUpdateStorePayload,
  GoogleAnalyticsConfigDTO,
  UpdateGoogleAnalyticsPayload,
  GoogleAnalyticsOverviewDTO,
  AdminUserAnalyticsDTO,
  AdminStoreAnalyticsDTO,
  AdminTransactionAnalyticsDTO,
  AdminUserItemDTO,
  AdminRbacOverviewDTO,
  CreateAdminUserPayload,
  UpdateAdminUserPayload,
  CreateFeedbackInput,
  FeedbackItem,
  AdminFeedbackOverview,
  AdminUpdateFeedbackPayload,
  AdminReplyFeedbackPayload,
  PinLoginResponse,
  RegisterVerifyOtpResponse,
  RegisterCompletePayload,
  RegisterCompleteResponse,
  ForgotPinVerifyOtpResponse,
  ForgotPinResetPayload,
  ForgotPinResetResponse,
  PinMigrateResponse,
} from '@hisaab/contracts';
import { tokenStorage } from '../storage/tokenStorage';

function hostFromUrl(value: string | undefined): string | null {
  if (!value || !value.startsWith('http')) return null;
  try {
    const host = new URL(value).hostname;
    if (!host) return null;
    return host === 'localhost' ? '127.0.0.1' : host;
  } catch {
    return null;
  }
}

/**
 * Host the running debug bundle was loaded from. On a phone this is 127.0.0.1
 * when `adb reverse` is set, or the computer's LAN address. 10.0.2.2 only
 * exists inside the Android emulator, so a physical device must not use it.
 */
function devServerHost(): string | null {
  const sourceCode = NativeModules.SourceCode as
    | { scriptURL?: string; getConstants?: () => { scriptURL?: string } }
    | undefined;
  const scriptUrl = sourceCode?.scriptURL ?? sourceCode?.getConstants?.()?.scriptURL;
  return hostFromUrl(scriptUrl);
}

function resolveApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl) {
    // API methods already include /api/v1. Accept older EAS/environment values that
    // include the prefix, but store only the origin/path prefix as the base URL.
    const normalized = envUrl.replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
    const isLocal =
      normalized.includes('localhost') ||
      normalized.includes('127.0.0.1') ||
      normalized.includes('10.0.2.2') ||
      /^http:\/\/192\.168\.\d+\.\d+(:[0-9]+)?$/.test(normalized) ||
      /^http:\/\/10\.\d+\.\d+\.\d+(:[0-9]+)?$/.test(normalized);

    if (!__DEV__ && !normalized.startsWith('https://') && !isLocal) {
      throw new Error('Production EXPO_PUBLIC_API_URL must use HTTPS or local LAN test IP.');
    }
    return normalized;
  }

  const lanIp = process.env.EXPO_PUBLIC_DEV_LAN_IP;
  if (lanIp) return `http://${lanIp}:3000`;

  if (Platform.OS === 'web') {
    return 'http://localhost:3000';
  }

  const metroHost = devServerHost();
  if (metroHost) {
    return `http://${metroHost}:3000`;
  }

  if (Platform.OS === 'android') {
    return 'http://192.168.0.60:3000';
  }

  return 'http://localhost:3000';
}

export const API_BASE_URL = resolveApiBaseUrl();

export interface RequestOptions extends RequestInit {
  timeoutMs?: number;
  skipAuth?: boolean;
  turnstileToken?: string;
}

/**
 * Single-flight promise lock to prevent concurrent refresh storms or replay conflicts.
 */
let activeRefreshPromise: Promise<ApiResponse<AuthTokens>> | null = null;

async function performSingleFlightRefresh(refreshToken: string | null): Promise<ApiResponse<AuthTokens>> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }
  activeRefreshPromise = (async () => {
    try {
      const res = await apiRequest<AuthTokens>('/api/v1/auth/refresh', {
        method: 'POST',
        ...(refreshToken ? { body: JSON.stringify({ refreshToken }) } : {}),
        skipAuth: true,
      });
      return res;
    } finally {
      activeRefreshPromise = null;
    }
  })();
  return activeRefreshPromise;
}

/**
 * Universal safe request fetcher with automatic token attachment, refresh rotation, and timeout.
 */
export async function apiRequest<T>(endpoint: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
  const { timeoutMs = 15000, skipAuth = false, turnstileToken, ...fetchOptions } = options;
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const headers: Record<string, string> = {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    'X-Hisaab-Client': Platform.OS,
    ...(turnstileToken ? { 'cf-turnstile-response': turnstileToken } : {}),
    ...(fetchOptions.headers as Record<string, string> || {}),
  };

  if (!skipAuth) {
    const token = await tokenStorage.getAccessToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...fetchOptions,
      headers,
      signal: controller.signal,
      credentials: 'include',
    });

    clearTimeout(timeoutId);

    // Auto-refresh token on 401 if refreshToken is available, excluding auth and handshake routes
    const isAuthEndpoint =
      endpoint.includes('/auth/refresh') ||
      endpoint.includes('/auth/logout') ||
      endpoint.includes('/auth/firebase') ||
      endpoint.includes('/auth/pin/login') ||
      endpoint.includes('/auth/login') ||
      endpoint.includes('/auth/register/') ||
      endpoint.includes('/auth/forgot-pin/') ||
      endpoint.includes('/auth/request-otp') ||
      endpoint.includes('/auth/verify-otp');

    if (res.status === 401 && !isAuthEndpoint) {
      const refreshToken = await tokenStorage.getRefreshToken();
      const hasCookieSession = Platform.OS === 'web' && await tokenStorage.hasSession();
      if (refreshToken || hasCookieSession) {
        const refreshRes = await performSingleFlightRefresh(refreshToken);

        if (refreshRes.success) {
          await tokenStorage.setTokens(refreshRes.data.accessToken, refreshRes.data.refreshToken);
          if (Platform.OS !== 'web') {
            headers['Authorization'] = `Bearer ${refreshRes.data.accessToken}`;
          }
          const retryRes = await fetch(url, {
            ...fetchOptions,
            headers,
            credentials: 'include',
          });
          const retryData = await retryRes.json().catch(() => null);
          if (retryRes.status === 401 || retryRes.status === 403) {
            await tokenStorage.clearTokens();
          }
          return retryData as ApiResponse<T>;
        } else {
          await tokenStorage.clearTokens();
        }
      }
    }

    const data = await res.json().catch(() => null);

    if (__DEV__ && endpoint.includes('/customers/lookup')) {
      console.log('customer-lookup', res.status, data?.success ? data?.data?.status : data?.error?.code);
    }

    if (!res.ok) {
      const friendly = httpFailureError(res.status, data?.error?.message, data?.error?.code);
      if (__DEV__) {
        console.warn('[api] request failed', { endpoint, status: res.status, code: friendly.code });
      }
      return {
        success: false,
        error: {
          code: friendly.code,
          message: friendly.message,
          details: data?.error?.details,
        },
      };
    }

    return data as ApiResponse<T>;
  } catch (err: any) {
    clearTimeout(timeoutId);

    const message = err instanceof Error ? err.message : '';
    const aborted =
      err?.name === 'AbortError' || /aborted|canceled|cancelled/i.test(message);

    const friendly = networkFailureError(aborted ? 'timeout' : 'network');
    if (__DEV__) {
      console.warn('[api] request failed', { endpoint, code: friendly.code });
    }
    return {
      success: false,
      error: {
        code: friendly.code,
        message: friendly.message,
      },
    };
  }
}

// System Health Checks
export const fetchHealth = () => apiRequest<HealthResponse>('/health', { skipAuth: true });
export const fetchV1Health = () => apiRequest<HealthResponse>('/api/v1/health', { skipAuth: true });
export const fetchReadiness = () => apiRequest<ReadinessResponse>('/api/v1/ready', { skipAuth: true });

// Authentication Methods
export async function requestOtp(mobile: string): Promise<ApiResponse<RequestOtpResponse>> {
  return apiRequest<RequestOtpResponse>('/api/v1/auth/request-otp', {
    method: 'POST',
    body: JSON.stringify({ mobile }),
    skipAuth: true,
  });
}

export async function verifyOtp(mobile: string, otp: string, name?: string): Promise<ApiResponse<VerifyOtpResponse>> {
  const res = await apiRequest<VerifyOtpResponse>('/api/v1/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ mobile, otp, name: name?.trim() || undefined }),
    skipAuth: true,
  });

  if (res.success) {
    await tokenStorage.setTokens(res.data.tokens.accessToken, res.data.tokens.refreshToken);
  }

  return res;
}

/** Exchange a Firebase verified ID token for a Hisaab application session. */
export async function exchangeFirebaseToken(idToken: string): Promise<ApiResponse<VerifyOtpResponse>> {
  const res = await apiRequest<VerifyOtpResponse>('/api/v1/auth/firebase', {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
    skipAuth: true,
  });

  if (res.success) {
    await tokenStorage.setTokens(res.data.tokens.accessToken, res.data.tokens.refreshToken);
  }

  return res;
}

/**
 * Canonical mobile number + PIN login endpoint (Screen 1).
 */
export async function pinLogin(mobileNumber: string, pin: string): Promise<ApiResponse<PinLoginResponse>> {
  const res = await apiRequest<PinLoginResponse>('/api/v1/auth/pin/login', {
    method: 'POST',
    body: JSON.stringify({ mobileNumber, pin }),
    skipAuth: true,
  });

  if (res.success && res.data?.tokens) {
    await tokenStorage.setTokens(res.data.tokens.accessToken, res.data.tokens.refreshToken);
  }

  return res;
}

/**
 * Registration OTP verification with Firebase ID token (Screen 3).
 */
export async function registerVerifyOtp(
  mobileNumber: string,
  idToken: string
): Promise<ApiResponse<RegisterVerifyOtpResponse>> {
  return apiRequest<RegisterVerifyOtpResponse>('/api/v1/auth/register/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ mobileNumber, idToken }),
    skipAuth: true,
  });
}

/**
 * Finalize registration with PIN, account type and challenge (Screen 7).
 */
export async function registerComplete(
  payload: RegisterCompletePayload
): Promise<ApiResponse<RegisterCompleteResponse>> {
  const res = await apiRequest<RegisterCompleteResponse>('/api/v1/auth/register/complete', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
  });

  if (res.success && res.data?.tokens) {
    await tokenStorage.setTokens(res.data.tokens.accessToken, res.data.tokens.refreshToken);
  }

  return res;
}

/**
 * Forgot PIN OTP verification with Firebase ID token (Screen 8).
 */
export async function forgotPinVerifyOtp(
  mobileNumber: string,
  idToken: string
): Promise<ApiResponse<ForgotPinVerifyOtpResponse>> {
  return apiRequest<ForgotPinVerifyOtpResponse>('/api/v1/auth/forgot-pin/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ mobileNumber, idToken }),
    skipAuth: true,
  });
}

/**
 * Reset PIN using recovery challenge (Screen 9).
 */
export async function forgotPinReset(
  payload: ForgotPinResetPayload
): Promise<ApiResponse<ForgotPinResetResponse>> {
  return apiRequest<ForgotPinResetResponse>('/api/v1/auth/forgot-pin/reset', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
  });
}

/**
 * Existing user PIN migration (Screen 10).
 */
export async function migratePin(
  pin: string,
  confirmPin: string
): Promise<ApiResponse<PinMigrateResponse>> {
  return apiRequest<PinMigrateResponse>('/api/v1/auth/pin/migrate', {
    method: 'POST',
    body: JSON.stringify({ pin, confirmPin }),
  });
}

/**
 * Authenticated user Change PIN (Screen 11).
 */
export async function changePin(
  currentPin: string,
  newPin: string
): Promise<ApiResponse<{ message: string }>> {
  return apiRequest<{ message: string }>('/api/v1/auth/change-pin', {
    method: 'POST',
    body: JSON.stringify({ currentPin, newPin }),
  });
}

export async function fetchCurrentUser(): Promise<ApiResponse<UserProfile>> {
  return apiRequest<UserProfile>('/api/v1/auth/me');
}

export async function updateUserProfile(name: string): Promise<ApiResponse<UserProfile>> {
  return apiRequest<UserProfile>('/api/v1/auth/me', {
    method: 'PUT',
    body: JSON.stringify({ name }),
  });
}

export const updateProfile = (payload: { name?: string }) => updateUserProfile(payload.name || '');

export async function upgradeToShopOwner(
  payload: UpgradeToShopOwnerPayload
): Promise<ApiResponse<UpgradeToShopOwnerResponse>> {
  const res = await apiRequest<UpgradeToShopOwnerResponse>('/api/v1/auth/upgrade-to-shop-owner', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (res.success && res.data.tokens) {
    await tokenStorage.setTokens(res.data.tokens.accessToken, res.data.tokens.refreshToken);
  }
  return res;
}

export async function selectAccountType(
  payload: SelectAccountTypePayload
): Promise<ApiResponse<SelectAccountTypeResponse>> {
  const res = await apiRequest<SelectAccountTypeResponse>('/api/v1/auth/select-account-type', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (res.success && res.data.tokens) {
    await tokenStorage.setTokens(res.data.tokens.accessToken, res.data.tokens.refreshToken);
  }
  return res;
}

export async function switchAccountMode(
  targetMode: 'CUSTOMER' | 'SHOP_OWNER'
): Promise<ApiResponse<SwitchModeResponse>> {
  const res = await apiRequest<SwitchModeResponse>('/api/v1/auth/switch-mode', {
    method: 'POST',
    body: JSON.stringify({ mode: targetMode }),
  });
  if (res.success && res.data.tokens) {
    await tokenStorage.setTokens(res.data.tokens.accessToken, res.data.tokens.refreshToken);
  }
  return res;
}

export async function logoutUser(): Promise<void> {
  const refreshToken = await tokenStorage.getRefreshToken();
  try {
    await apiRequest('/api/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });
  } finally {
    await tokenStorage.clearTokens();
  }
}

export async function logoutAllSessions(): Promise<void> {
  try {
    await apiRequest('/api/v1/auth/logout-all', {
      method: 'POST',
    });
  } finally {
    await tokenStorage.clearTokens();
  }
}

// ==========================================
// Phase 05: Business API Client Methods
// ==========================================

// Shops
export const createShop = (payload: CreateShopPayload) =>
  apiRequest<ShopDTO>('/api/v1/shops', { method: 'POST', body: JSON.stringify(payload) });

export const fetchMyShops = () =>
  apiRequest<ShopDTO[]>('/api/v1/shops');

export const fetchShopDetails = (shopId: string) =>
  apiRequest<ShopDTO>(`/api/v1/shops/${shopId}`);

export const updateShop = (shopId: string, payload: UpdateShopPayload) =>
  apiRequest<ShopDTO>(`/api/v1/shops/${shopId}`, { method: 'PUT', body: JSON.stringify(payload) });

export const deleteShop = (shopId: string) =>
  apiRequest<DeleteShopResponse>(`/api/v1/shops/${shopId}`, { method: 'DELETE' });

export const setPrimaryShop = (shopId: string) =>
  apiRequest<ShopDTO>(`/api/v1/shops/${shopId}/primary`, { method: 'POST' });

// Customers
export const addShopCustomer = (shopId: string, payload: AddCustomerPayload) =>
  apiRequest<ShopCustomerDTO>(`/api/v1/shops/${shopId}/customers`, { method: 'POST', body: JSON.stringify(payload) });

export const fetchShopCustomers = (shopId: string, params: { page?: number; limit?: number; search?: string } = {}) => {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  if (params.search) searchParams.set('search', params.search);
  return apiRequest<PaginatedData<ShopCustomerDTO>>(`/api/v1/shops/${shopId}/customers?${searchParams.toString()}`);
};

export interface CustomerLookupResult {
  status: 'ALREADY_LINKED' | 'REGISTERED_UNLINKED' | 'NOT_FOUND' | 'INCOMPATIBLE_ROLE';
  normalizedPhone: string;
  displayPhone: string;
  shopCustomer?: ShopCustomerDTO;
  customer?: {
    userId: string;
    name: string;
    displayPhone: string;
  };
  message?: string;
}

export const lookupShopCustomerByPhone = (shopId: string, phone: string) =>
  apiRequest<CustomerLookupResult>(
    `/api/v1/shops/${shopId}/customers/lookup?phone=${encodeURIComponent(phone)}`
  );

export const fetchShopCustomerDetails = (shopId: string, shopCustomerId: string) =>
  apiRequest<ShopCustomerDTO>(`/api/v1/shops/${shopId}/customers/${shopCustomerId}`);

// Credits & Payments
export const fetchCredits = (shopId: string, params: { shopCustomerId?: string; page?: number; limit?: number } = {}) => {
  const searchParams = new URLSearchParams();
  if (params.shopCustomerId) searchParams.set('shopCustomerId', params.shopCustomerId);
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  return apiRequest<PaginatedData<CreditEntryDTO>>(`/api/v1/shops/${shopId}/credits?${searchParams.toString()}`);
};

export const fetchPayments = (shopId: string, params: { shopCustomerId?: string; page?: number; limit?: number } = {}) => {
  const searchParams = new URLSearchParams();
  if (params.shopCustomerId) searchParams.set('shopCustomerId', params.shopCustomerId);
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  return apiRequest<PaginatedData<PaymentDTO>>(`/api/v1/shops/${shopId}/payments?${searchParams.toString()}`);
};

export const recordCreditEntry = (
  shopId: string,
  payload: CreateCreditPayload & {
    shopCustomerId?: string;
    newCustomer?: { phone: string; name?: string; address?: string; notes?: string };
  }
) =>
  apiRequest<{ creditEntry: CreditEntryDTO; customer?: ShopCustomerDTO; isDuplicate: boolean; balance: any }>(
    `/api/v1/shops/${shopId}/credits`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );

export const recordPayment = (
  shopId: string,
  payload: RecordPaymentPayload & {
    shopCustomerId?: string;
    newCustomer?: { phone: string; name?: string; address?: string; notes?: string };
  }
) =>
  apiRequest<{ payment: PaymentDTO; customer?: ShopCustomerDTO; isDuplicate: boolean; balance: any }>(
    `/api/v1/shops/${shopId}/payments`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );

// Dashboard
export const fetchShopDashboard = (shopId: string) =>
  apiRequest<ShopDashboardDTO>(`/api/v1/shops/${shopId}/dashboard`);

// Customer Portal
export const fetchCustomerShops = () =>
  apiRequest<CustomerMultiShopLedgerDTO>('/api/v1/customer/shops');

export interface ShopSearchResult {
  shopId: string;
  shopName: string;
  sellerName?: string;
  mobileMasked: string;
  location?: string;
  linkStatus: 'AVAILABLE' | 'ALREADY_LINKED' | 'BLOCKED';
}

export const searchShopByMobile = (phone: string) =>
  apiRequest<{ status: 'FOUND' | 'NOT_FOUND'; shops?: ShopSearchResult[] }>(
    `/api/v1/customer/shops/search?phone=${encodeURIComponent(phone)}`
  );

export const linkCustomerShop = (shopId: string) =>
  apiRequest<{ alreadyLinked: boolean; shopCustomerId: string; shopId: string; shopName: string }>(
    '/api/v1/customer/shops/link',
    { method: 'POST', body: JSON.stringify({ shopId }) }
  );

export const fetchCustomerStatement = (shopCustomerId: string) =>
  apiRequest<{
    shop: { id: string; name: string; phone?: string; category?: string; address?: any };
    relationship: { id: string; customerName: string; customerPhone: string; status: string; createdAt: string };
    balance: any;
    credits: CreditEntryDTO[];
    payments: PaymentDTO[];
  }>(`/api/v1/customer/shops/${shopCustomerId}/statement`);

// Invitations
export const createShopInvitation = (shopId: string, shopCustomerId: string, expiresInDays?: number) =>
  apiRequest<ShopInvitationDTO & { token: string; invitationUrl: string }>(`/api/v1/shops/${shopId}/invitations`, {
    method: 'POST',
    body: JSON.stringify({ shopCustomerId, expiresInDays }),
  });

export const fetchShopInvitations = (shopId: string, shopCustomerId?: string) => {
  const searchParams = new URLSearchParams();
  if (shopCustomerId) searchParams.set('shopCustomerId', shopCustomerId);
  return apiRequest<ShopInvitationDTO[]>(`/api/v1/shops/${shopId}/invitations?${searchParams.toString()}`);
};

export const revokeShopInvitation = (shopId: string, invitationId: string) =>
  apiRequest<ShopInvitationDTO>(`/api/v1/shops/${shopId}/invitations/${invitationId}/revoke`, {
    method: 'POST',
  });

export const inspectPublicInvitation = (token: string) =>
  apiRequest<PublicInvitationDetailsDTO>(`/api/v1/invitations/${token}`, {
    skipAuth: true,
  });

export const acceptShopInvitation = (token: string) =>
  apiRequest<AcceptInvitationResponse>(`/api/v1/invitations/${token}/accept`, {
    method: 'POST',
  });

// Reversals
export const reverseCreditEntry = (shopId: string, creditId: string, reason: string) =>
  apiRequest<{ creditEntry: CreditEntryDTO; balance: any }>(`/api/v1/shops/${shopId}/credits/${creditId}/reverse`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

export const reversePayment = (shopId: string, paymentId: string, reason: string) =>
  apiRequest<{ payment: PaymentDTO; balance: any }>(`/api/v1/shops/${shopId}/payments/${paymentId}/reverse`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

// Edits / Updates
export const updateCreditEntry = (shopId: string, creditId: string, payload: UpdateCreditPayload) =>
  apiRequest<{ creditEntry: CreditEntryDTO; balance: any }>(`/api/v1/shops/${shopId}/credits/${creditId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

export const updatePayment = (shopId: string, paymentId: string, payload: UpdatePaymentPayload) =>
  apiRequest<{ payment: PaymentDTO; balance: any }>(`/api/v1/shops/${shopId}/payments/${paymentId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

// ==========================================
// Phase 09: Protected Admin Client Endpoints
// ==========================================

export const fetchAdminDashboardMetrics = () =>
  apiRequest<AdminDashboardMetricsDTO>('/api/v1/admin/dashboard');

export const fetchAdminUsers = (params: { page?: number; limit?: number; search?: string; role?: string } = {}) => {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  if (params.search) searchParams.set('search', params.search);
  if (params.role) searchParams.set('role', params.role);
  return apiRequest<PaginatedData<AdminUserListItemDTO>>(`/api/v1/admin/users?${searchParams.toString()}`);
};

export const fetchAdminUserDetails = (userId: string) =>
  apiRequest<AdminUserDetailsDTO>(`/api/v1/admin/users/${userId}`);

export const updateAdminUserProfile = (userId: string, data: AdminUpdateUserProfilePayload) =>
  apiRequest<AdminUserDetailsDTO>(`/api/v1/admin/users/${userId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const updateAdminUserStatus = (userId: string, status: UserStatus, reason: string) =>
  apiRequest<{ status: string }>(`/api/v1/admin/users/${userId}/status`, {
    method: 'POST',
    body: JSON.stringify({ status, reason }),
  });

export const requestAdminUserMobileChange = (userId: string, newMobile: string) =>
  apiRequest<{ success: boolean; mobile: string; expiresInSeconds: number; _devOtp?: string }>(
    `/api/v1/admin/users/${userId}/change-mobile/request-otp`,
    {
      method: 'POST',
      body: JSON.stringify({ newMobile }),
    }
  );

export const verifyAdminUserMobileChange = (
  userId: string,
  newMobile: string,
  otp: string,
  reason: string
) =>
  apiRequest<{ success: boolean; message: string }>(
    `/api/v1/admin/users/${userId}/change-mobile/verify-otp`,
    {
      method: 'POST',
      body: JSON.stringify({ newMobile, otp, reason }),
    }
  );

export const fetchAdminUserAuditHistory = (userId: string) =>
  apiRequest<AdminUserAuditLogItemDTO[]>(`/api/v1/admin/users/${userId}/audit-history`);

export const deleteAdminUser = (userId: string, reason: string) =>
  apiRequest<{ success: boolean }>(`/api/v1/admin/users/${userId}`, {
    method: 'DELETE',
    body: JSON.stringify({ reason }),
  });

export const revokeAdminUserSessions = (userId: string) =>
  apiRequest<{ success: boolean }>(`/api/v1/admin/users/${userId}/revoke-sessions`, {
    method: 'POST',
  });

export const fetchAdminShops = (params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  category?: string;
  filter?: 'ACTIVE' | 'SUSPENDED' | 'RECENT' | 'ACTIVITY';
} = {}) => {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  if (params.search) searchParams.set('search', params.search);
  if (params.status) searchParams.set('status', params.status);
  if (params.category) searchParams.set('category', params.category);
  if (params.filter) searchParams.set('filter', params.filter);
  return apiRequest<PaginatedData<AdminShopListItemDTO>>(`/api/v1/admin/shops?${searchParams.toString()}`);
};

export const fetchAdminStoreDetails = (shopId: string) =>
  apiRequest<AdminStoreDetailsDTO>(`/api/v1/admin/shops/${shopId}`);

export const updateAdminStoreDetails = (shopId: string, payload: AdminUpdateStorePayload) =>
  apiRequest<AdminStoreDetailsDTO>(`/api/v1/admin/shops/${shopId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

export const fetchAdminStoreCustomers = (
  shopId: string,
  params: { page?: number; limit?: number; search?: string } = {}
) => {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  if (params.search) searchParams.set('search', params.search);
  return apiRequest<PaginatedData<AdminStoreCustomerItemDTO>>(
    `/api/v1/admin/shops/${shopId}/customers?${searchParams.toString()}`
  );
};

export const fetchAdminStoreTransactions = (
  shopId: string,
  params: {
    page?: number;
    limit?: number;
    search?: string;
    type?: 'CREDIT' | 'DEBIT';
    status?: string;
  } = {}
) => {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  if (params.search) searchParams.set('search', params.search);
  if (params.type) searchParams.set('type', params.type);
  if (params.status) searchParams.set('status', params.status);
  return apiRequest<PaginatedData<AdminTransactionListItemDTO>>(
    `/api/v1/admin/shops/${shopId}/transactions?${searchParams.toString()}`
  );
};

export const correctAdminStoreTransaction = (
  shopId: string,
  transactionId: string,
  payload: {
    type: 'CREDIT' | 'DEBIT';
    newAmountMinor: number;
    reason: string;
    description?: string;
  }
) =>
  apiRequest<{ original: any; adjustment: any }>(
    `/api/v1/admin/shops/${shopId}/transactions/${transactionId}/correct`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );

export const updateAdminShopStatus = (shopId: string, status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED', reason?: string) =>
  apiRequest<{ status: string }>(`/api/v1/admin/shops/${shopId}/status`, {
    method: 'POST',
    body: JSON.stringify({ status, reason }),
  });

export const fetchAdminGoogleAnalyticsConfig = () =>
  apiRequest<GoogleAnalyticsConfigDTO>('/api/v1/admin/analytics/google/config');

export const connectAdminGoogleAnalytics = (payload: UpdateGoogleAnalyticsPayload) =>
  apiRequest<GoogleAnalyticsConfigDTO>('/api/v1/admin/analytics/google/connect', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const disconnectAdminGoogleAnalytics = () =>
  apiRequest<{ success: boolean }>('/api/v1/admin/analytics/google/disconnect', {
    method: 'POST',
  });

export const fetchAdminGoogleAnalyticsOverview = (range: string = '30D') =>
  apiRequest<GoogleAnalyticsOverviewDTO>(`/api/v1/admin/analytics/google/overview?range=${range}`);

export const fetchAdminUserAnalytics = (period: string = '30D') =>
  apiRequest<AdminUserAnalyticsDTO>(`/api/v1/admin/analytics/users?period=${period}`);

export const fetchAdminStoreAnalytics = (period: string = '30D') =>
  apiRequest<AdminStoreAnalyticsDTO>(`/api/v1/admin/analytics/stores?period=${period}`);

export const fetchAdminTransactionAnalytics = (period: string = '30D') =>
  apiRequest<AdminTransactionAnalyticsDTO>(`/api/v1/admin/analytics/transactions?period=${period}`);

export const fetchAdminDevices = (params: { page?: number; limit?: number; platform?: string; status?: string; search?: string } = {}) => {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  if (params.platform) searchParams.set('platform', params.platform);
  if (params.status) searchParams.set('status', params.status);
  if (params.search) searchParams.set('search', params.search);
  return apiRequest<PaginatedData<MobileDeviceDTO>>(`/api/v1/admin/devices?${searchParams.toString()}`);
};

export const revokeAdminDevice = (deviceId: string, reason?: string) =>
  apiRequest<{ status: string }>(`/api/v1/admin/devices/${deviceId}/revoke`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

export const fetchAdminAdConfig = () =>
  apiRequest<GoogleAdConfigDTO>('/api/v1/admin/ad-config');

export const updateAdminAdConfig = (payload: UpdateAdConfigPayload) =>
  apiRequest<GoogleAdConfigDTO>('/api/v1/admin/ad-config', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const fetchAdminAuditLogs = (params: { page?: number; limit?: number; action?: string } = {}) => {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  if (params.action) searchParams.set('action', params.action);
  return apiRequest<PaginatedData<AdminAuditLogDTO>>(`/api/v1/admin/audit-logs?${searchParams.toString()}`);
};

export const fetchAdminTransactions = (params: {
  page?: number;
  limit?: number;
  search?: string;
  type?: 'CREDIT' | 'DEBIT';
  status?: string;
  shopId?: string;
} = {}) => {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  if (params.search) searchParams.set('search', params.search);
  if (params.type) searchParams.set('type', params.type);
  if (params.status) searchParams.set('status', params.status);
  if (params.shopId) searchParams.set('shopId', params.shopId);
  return apiRequest<PaginatedData<AdminTransactionListItemDTO>>(`/api/v1/admin/transactions?${searchParams.toString()}`);
};

export const correctAdminTransaction = (params: {
  transactionId: string;
  type: 'CREDIT' | 'DEBIT';
  newAmountMinor: number;
  reason: string;
  description?: string;
}) =>
  apiRequest<{ original: any; adjustment: any }>(`/api/v1/admin/transactions/${params.transactionId}/correct`, {
    method: 'POST',
    body: JSON.stringify(params),
  });

export const fetchAdminDisputes = (params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  category?: string;
} = {}) => {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  if (params.search) searchParams.set('search', params.search);
  if (params.status) searchParams.set('status', params.status);
  if (params.category) searchParams.set('category', params.category);
  return apiRequest<PaginatedData<AdminDisputeDTO>>(`/api/v1/admin/disputes?${searchParams.toString()}`);
};

export const updateAdminDisputeStatus = (params: {
  disputeId: string;
  status: string;
  adminNotes?: string;
  resolutionSummary?: string;
}) =>
  apiRequest<AdminDisputeDTO>(`/api/v1/admin/disputes/${params.disputeId}/status`, {
    method: 'POST',
    body: JSON.stringify(params),
  });

export const fetchAdminNotifications = (params: { page?: number; limit?: number } = {}) => {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  return apiRequest<PaginatedData<AdminNotificationDTO>>(`/api/v1/admin/notifications?${searchParams.toString()}`);
};

export const broadcastAdminNotification = (payload: {
  title: string;
  body: string;
  targetAudience: string;
  channel?: string;
}) =>
  apiRequest<AdminNotificationDTO>('/api/v1/admin/notifications/broadcast', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const fetchAdminSystemHealth = () =>
  apiRequest<AdminSystemHealthDTO>('/api/v1/admin/system-health');

/**
 * Super Administrator Login Request
 */
export async function adminLogin(
  mobile?: string,
  passcode?: string,
  _name?: string
): Promise<ApiResponse<VerifyOtpResponse>> {
  const res = await apiRequest<VerifyOtpResponse>('/api/v1/auth/admin-login', {
    method: 'POST',
    body: JSON.stringify({
      mobile: mobile?.trim(),
      pin: passcode?.trim(),
    }),
  });

  if (res.success && res.data?.tokens) {
    await tokenStorage.setTokens(res.data.tokens.accessToken, res.data.tokens.refreshToken);
  }

  return res;
}

export async function adminForgotPinSend(mobile: string) {
  return apiRequest<{ expiresInSeconds: number; smsDelivered?: boolean; devOtp?: string }>('/api/v1/auth/admin-forgot-pin/send', {
    method: 'POST',
    body: JSON.stringify({ mobile: mobile.trim() }),
  });
}

export async function adminForgotPinReset(payload: {
  mobile: string;
  otp?: string;
  idToken?: string;
  newPin: string;
  confirmPin: string;
}) {
  return apiRequest<{ reset: boolean }>('/api/v1/auth/admin-forgot-pin/reset', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Super Admin Roles & RBAC Client APIs
 */
export const fetchAdminRbacOverview = () =>
  apiRequest<AdminRbacOverviewDTO>('/api/v1/admin/rbac/overview');

export const fetchAdminRbacUsers = (params: { search?: string; role?: string; status?: string } = {}) => {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.role) searchParams.set('role', params.role);
  if (params.status) searchParams.set('status', params.status);
  return apiRequest<AdminUserItemDTO[]>(`/api/v1/admin/admins?${searchParams.toString()}`);
};

export const fetchAdminUser = (userId: string) =>
  apiRequest<AdminUserItemDTO>(`/api/v1/admin/admins/${userId}`);

export const createAdminUser = (payload: CreateAdminUserPayload) =>
  apiRequest<AdminUserItemDTO>('/api/v1/admin/admins', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const issueAdminPin = (userId: string, reason: string) =>
  apiRequest<AdminUserItemDTO>(`/api/v1/admin/admins/${userId}/issue-pin`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

export const updateAdminUser = (userId: string, payload: UpdateAdminUserPayload) =>
  apiRequest<AdminUserItemDTO>(`/api/v1/admin/admins/${userId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

export const revokeAdminAccess = (userId: string, reason: string) =>
  apiRequest<{ message: string }>(`/api/v1/admin/admins/${userId}`, {
    method: 'DELETE',
    body: JSON.stringify({ reason }),
  });

// ==========================================
// Feedback & Support APIs
// ==========================================

export const submitFeedback = (payload: CreateFeedbackInput): Promise<ApiResponse<FeedbackItem>> =>
  apiRequest<FeedbackItem>('/api/v1/feedback', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const fetchMyFeedback = (): Promise<ApiResponse<FeedbackItem[]>> =>
  apiRequest<FeedbackItem[]>('/api/v1/feedback/my');

export const fetchFeedbackDetails = (feedbackId: string): Promise<ApiResponse<FeedbackItem>> =>
  apiRequest<FeedbackItem>(`/api/v1/feedback/${feedbackId}`);

export const fetchAdminFeedback = (params: {
  search?: string;
  category?: string;
  status?: string;
  priority?: string;
  accountType?: string;
  startDate?: string;
  endDate?: string;
  sort?: string;
  page?: number;
  limit?: number;
} = {}): Promise<ApiResponse<FeedbackItem[]>> => {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.category) searchParams.set('category', params.category);
  if (params.status) searchParams.set('status', params.status);
  if (params.priority) searchParams.set('priority', params.priority);
  if (params.accountType) searchParams.set('accountType', params.accountType);
  if (params.startDate) searchParams.set('startDate', params.startDate);
  if (params.endDate) searchParams.set('endDate', params.endDate);
  if (params.sort) searchParams.set('sort', params.sort);
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());
  const q = searchParams.toString();
  return apiRequest<FeedbackItem[]>(`/api/v1/admin/feedback${q ? `?${q}` : ''}`);
};

export const fetchAdminFeedbackOverview = (): Promise<ApiResponse<AdminFeedbackOverview>> =>
  apiRequest<AdminFeedbackOverview>('/api/v1/admin/feedback/overview');

export const fetchAdminFeedbackDetails = (feedbackId: string): Promise<ApiResponse<FeedbackItem>> =>
  apiRequest<FeedbackItem>(`/api/v1/admin/feedback/${feedbackId}`);

export const updateAdminFeedback = (
  feedbackId: string,
  payload: AdminUpdateFeedbackPayload
): Promise<ApiResponse<FeedbackItem>> =>
  apiRequest<FeedbackItem>(`/api/v1/admin/feedback/${feedbackId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const replyAdminFeedback = (
  feedbackId: string,
  payload: AdminReplyFeedbackPayload
): Promise<ApiResponse<FeedbackItem>> =>
  apiRequest<FeedbackItem>(`/api/v1/admin/feedback/${feedbackId}/reply`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export type UserNotificationCategory =
  | 'payment'
  | 'purchase'
  | 'reminder'
  | 'invitation'
  | 'security'
  | 'system';

export interface UserNotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: UserNotificationCategory;
  referenceType: string | null;
  referenceId: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface UserNotificationPage {
  items: UserNotificationItem[];
  page: number;
  limit: number;
  total: number;
}

export const fetchNotifications = (page = 1, limit = 20) =>
  apiRequest<UserNotificationPage>(`/api/v1/notifications?page=${page}&limit=${limit}`);

export const fetchUnreadNotificationCount = () =>
  apiRequest<{ count: number }>('/api/v1/notifications/unread-count');

export const markNotificationRead = (id: string) =>
  apiRequest<UserNotificationItem>(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });

export const markAllNotificationsRead = () =>
  apiRequest<{ updated: number }>('/api/v1/notifications/read-all', { method: 'PATCH' });

export const deleteNotification = (id: string) =>
  apiRequest<{ deleted: boolean }>(`/api/v1/notifications/${id}`, { method: 'DELETE' });

export const fetchSecurityDashboard = (hours = 24) =>
  apiRequest<Record<string, unknown>>(`/api/v1/admin/security/dashboard?hours=${hours}`);

export const fetchSecurityEvents = (page = 1, limit = 25) =>
  apiRequest<Record<string, unknown>>(`/api/v1/admin/security/events?page=${page}&limit=${limit}`);

export const unblockSecurityIp = (ip: string) =>
  apiRequest<{ ip: string; unblocked: boolean }>('/api/v1/admin/security/unblock-ip', {
    method: 'POST',
    body: JSON.stringify({ ip }),
  });

