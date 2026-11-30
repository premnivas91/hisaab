/**
 * @hisaab/contracts
 * Core API response interfaces, pagination schemas, authentication contracts,
 * business data transfer objects (DTOs), and financial ledger contracts.
 */

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface PaginationParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface PaginationMetadata {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export interface PaginatedData<T> {
  items: T[];
  pagination: PaginationMetadata;
}

export interface HealthResponse {
  service: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  environment: string;
  timestamp: string;
  version: string;
}

export interface ReadinessResponse {
  service: string;
  ready: boolean;
  database: 'connected' | 'disconnected' | 'connecting' | 'disconnecting';
  environment: string;
  timestamp: string;
}

// ==========================================
// Authentication & User Contracts
// ==========================================

export type UserRole = 'SHOP_OWNER' | 'CUSTOMER' | 'ADMIN';
export type AccountType = 'CUSTOMER' | 'SHOP_OWNER';
export type ActiveMode = 'CUSTOMER' | 'SHOP_OWNER';
export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION' | 'DEACTIVATED' | 'INACTIVE';

export type AuthMigrationStatus = 'UNMIGRATED' | 'PIN_ENABLED' | 'FIREBASE_ONLY';

export interface UserProfile {
  id: string;
  mobile: string;
  name?: string;
  roles: UserRole[];
  accountType: AccountType;
  activeMode: ActiveMode;
  isOnboarded: boolean;
  status: UserStatus;
  primaryShopId?: string;
  authMigrationStatus?: AuthMigrationStatus;
  createdAt: string;
  updatedAt: string;
}

/** Response from POST /api/v1/auth/firebase when the account has no PIN set yet. */
export interface FirebaseAuthUnmigratedResponse {
  user: UserProfile;
  authMigrationStatus: 'UNMIGRATED';
  migrationRequired: true;
}

/** Response from POST /api/v1/auth/pin/migrate on success. */
export interface PinMigrateResponse {
  authMigrationStatus: 'PIN_ENABLED';
}

/** Payload for canonical POST /api/v1/auth/pin/login and legacy POST /api/v1/auth/login. */
export interface PinLoginRequest {
  mobileNumber?: string;
  mobile?: string;
  pin: string;
}

/** Response from successful PIN login. */
export interface PinLoginResponse {
  user: UserProfile;
  tokens: AuthTokens;
}

export interface SelectAccountTypePayload {
  accountType: AccountType;
  name?: string;
  shopName?: string;
}

export interface SelectAccountTypeResponse {
  user: UserProfile;
  tokens: AuthTokens;
  shop?: any;
}

export interface UpgradeToShopOwnerPayload {
  shopName?: string;
  storeName?: string;
  name?: string;
}

export interface UpgradeToShopOwnerResponse {
  user: UserProfile;
  tokens: AuthTokens;
  shop?: any;
}

export interface SwitchModePayload {
  mode: ActiveMode;
}

export interface SwitchModeResponse {
  user: UserProfile;
  tokens: AuthTokens;
}

export interface CompleteOnboardingPayload {
  name?: string;
  activeMode?: ActiveMode;
}

export interface CompleteOnboardingResponse {
  user: UserProfile;
}

export interface RequestOtpPayload {
  mobile: string;
}

export interface RequestOtpResponse {
  mobile: string;
  cooldownSeconds: number;
  expiresInSeconds: number;
  _devOtp?: string;
}

export interface VerifyOtpPayload {
  mobile: string;
  otp: string;
  name?: string;
  deviceInfo?: {
    platform?: string;
    deviceId?: string;
  };
}

export interface UpdateProfilePayload {
  name?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface VerifyOtpResponse {
  user: UserProfile;
  tokens: AuthTokens;
  isNewUser: boolean;
}

export interface RefreshTokenPayload {
  refreshToken: string;
}

export interface RefreshTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

// ==========================================
// Phase 03: Firebase Phone Auth & Challenge Contracts
// ==========================================

export type ChallengePurpose = 'REGISTRATION' | 'PIN_RECOVERY';

export interface RegisterVerifyOtpPayload {
  mobileNumber: string;
  idToken: string;
}

export interface RegisterVerifyOtpResponse {
  registrationChallenge: string;
  expiresInSeconds: number;
}

export interface ForgotPinVerifyOtpPayload {
  mobileNumber: string;
  idToken: string;
}

export interface ForgotPinVerifyOtpResponse {
  recoveryChallenge: string;
  expiresInSeconds: number;
}

export interface ChallengeMetadata {
  tokenHash: string;
  mobile: string;
  firebaseUid: string;
  purpose: ChallengePurpose;
  expiresAt: string;
  consumedAt?: string;
  operationId?: string;
  reservedAt?: string;
  reservedUntil?: string;
}

// ==========================================
// Phase 04: PIN Registration Completion & Session Contracts
// ==========================================

export type ChallengeLifecycleState = 'ISSUED' | 'RESERVED' | 'CONSUMED' | 'EXPIRED';

export const STANDARD_SHOP_CATEGORIES = [
  'Grocery / Kirana Store',
  'Supermarket',
  'Medical Shop / Pharmacy',
  'Textile / Clothing',
  'Mobile & Electronics',
  'Hardware & Electrical',
  'Hotel / Restaurant',
  'Bakery / Sweets',
  'Stationery / Book Shop',
  'Wholesale / Distribution',
  'General Store',
  'Other',
] as const;

export type StandardShopCategory = (typeof STANDARD_SHOP_CATEGORIES)[number];

export interface RegisterShopAddressPayload {
  line1: string;
  line2?: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
}

export interface RegisterCompletePayload {
  challengeToken?: string;
  registrationChallenge?: string;
  pin: string;
  confirmPin: string;
  accountType: AccountType;
  fullName?: string;
  name?: string;
  shopName?: string;
  shopCategory?: string;
  categoryDescription?: string;
  shopAddress?: RegisterShopAddressPayload;
}

export interface RegisterCompleteResponse {
  user: UserProfile;
  tokens: AuthTokens;
  message?: string;
}

// ==========================================
// Phase 05: Forgot PIN, Secure Reset & Revocation Contracts
// ==========================================

export interface ForgotPinResetPayload {
  challengeToken?: string;
  recoveryChallenge?: string;
  newPin: string;
  confirmPin: string;
}

export interface ForgotPinResetResponse {
  loginRequired: boolean;
  message?: string;
}

// ==========================================
// Phase 05: Business APIs & Live Data Contracts
// ==========================================

export type ShopStatus = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';

export interface ShopAddressDTO {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface ShopDTO {
  id: string;
  ownerId: string;
  name: string;
  category?: string;
  phone?: string;
  address?: ShopAddressDTO;
  status: ShopStatus;
  isPrimary?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeleteShopResponse {
  archived: boolean;
  deleted: boolean;
  shopId?: string;
  primaryShopId?: string | null;
  message: string;
}

export interface CreateShopPayload {
  name: string;
  category?: string;
  phone?: string;
  address?: ShopAddressDTO;
}

export interface UpdateShopPayload {
  name?: string;
  category?: string;
  phone?: string;
  address?: ShopAddressDTO;
}

export type ShopCustomerStatus = 'ACTIVE' | 'ARCHIVED' | 'BLOCKED';
export type CustomerInvitationStatus = 'NONE' | 'INVITED' | 'REGISTERED';
export type CustomerLinkingStatus = 'PROVISIONAL' | 'LINKED';

export interface ShopCustomerDTO {
  id: string;
  shopId: string;
  customerId?: string;
  customerPhone: string;
  displayPhone?: string;
  customerName: string;
  address?: string;
  notes?: string;
  invitationStatus: CustomerInvitationStatus;
  linkingStatus?: CustomerLinkingStatus;
  linkedAt?: string;
  status: ShopCustomerStatus;
  outstandingBalanceMinor?: number;
  outstandingBalanceRupees?: number;
  totalCreditMinor?: number;
  totalCreditRupees?: number;
  totalPaidMinor?: number;
  totalPaidRupees?: number;
  balance?: CustomerBalanceDTO;
  createdAt: string;
  updatedAt: string;
}

export interface AddCustomerPayload {
  phone: string;
  name: string;
  address?: string;
  notes?: string;
}

export type FinancialRecordStatus = 'FINALIZED' | 'REVERSED' | 'CANCELLED';

export interface CreditEntryDTO {
  id: string;
  shopId: string;
  shopCustomerId: string;
  amountMinor: number;
  currency: string;
  description?: string;
  effectiveDate: string;
  idempotencyKey?: string;
  status: FinancialRecordStatus;
  reversalReason?: string;
  reversedAt?: string;
  createdBy: string;
  createdAt: string;
}

export interface CreateCreditPayload {
  shopCustomerId?: string;
  amountMinor: number;
  currency?: string;
  description?: string;
  effectiveDate?: string;
  idempotencyKey?: string;
  newCustomer?: {
    phone: string;
    name?: string;
    address?: string;
    notes?: string;
  };
}

export interface UpdateCreditPayload {
  amountMinor?: number;
  description?: string;
  effectiveDate?: string;
  reason?: string;
  expectedVersion?: number;
}

export interface PaymentDTO {
  id: string;
  shopId: string;
  shopCustomerId: string;
  amountMinor: number;
  currency: string;
  paymentMethod?: string;
  paymentReference?: string;
  paymentDate: string;
  idempotencyKey?: string;
  status: FinancialRecordStatus;
  reversalReason?: string;
  reversedAt?: string;
  receivedBy: string;
  createdAt: string;
}

export interface RecordPaymentPayload {
  shopCustomerId?: string;
  amountMinor: number;
  currency?: string;
  paymentMethod?: string;
  paymentReference?: string;
  paymentDate?: string;
  idempotencyKey?: string;
  newCustomer?: {
    phone: string;
    name?: string;
    address?: string;
    notes?: string;
  };
  phone?: string;
  customerPhone?: string;
  name?: string;
  customerName?: string;
}

export interface UpdatePaymentPayload {
  amountMinor?: number;
  paymentMethod?: string;
  paymentReference?: string;
  paymentDate?: string;
  reason?: string;
  expectedVersion?: number;
}

export interface ReversalPayload {
  reason: string;
}

export interface CustomerBalanceDTO {
  shopCustomerId: string;
  shopId: string;
  currency: string;
  totalCreditMinor: number;
  totalCreditRupees?: number;
  totalPaidMinor: number;
  totalPaidRupees?: number;
  outstandingBalanceMinor: number;
  outstandingBalanceRupees: number;
}

export interface ShopDashboardDTO {
  shop: ShopDTO;
  currency: string;
  totalReceivablesMinor: number;
  totalReceivedMinor: number;
  netOutstandingMinor: number;
  netOutstandingRupees: number;
  activeCustomerCount: number;
  recentTransactions: Array<{
    id: string;
    type: 'CREDIT' | 'PAYMENT';
    amountMinor: number;
    customerName: string;
    effectiveDate: string;
    status: FinancialRecordStatus;
  }>;
}

export interface CustomerMultiShopLedgerDTO {
  relationships: Array<{
    shopCustomerId: string;
    shopId: string;
    shopName: string;
    shopPhone?: string;
    outstandingBalanceMinor: number;
    outstandingBalanceRupees: number;
    currency: string;
    lastTransactionDate?: string;
  }>;
  totalOutstandingMinor: number;
  totalOutstandingRupees: number;
}

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';

export interface ShopInvitationDTO {
  id: string;
  shopId: string;
  shopCustomerId: string;
  invitedBy: string;
  recipientMobile: string;
  recipientName: string;
  status: InvitationStatus;
  expiresAt: string;
  acceptedAt?: string;
  revokedAt?: string;
  createdAt: string;
  invitationUrl?: string;
}

export interface CreateInvitationPayload {
  shopCustomerId: string;
  expiresInDays?: number;
}

export interface PublicInvitationDetailsDTO {
  isValid: boolean;
  shopName: string;
  recipientMobileMasked: string; // e.g. "+91 ******3210"
  status: InvitationStatus;
  expiresAt: string;
}

export interface AcceptInvitationResponse {
  accepted: boolean;
  shopCustomerId: string;
  shopId: string;
  shopName: string;
}

// ==========================================
// Phase 09: Admin, Device & Ad Management
// ==========================================

export type DevicePlatform = 'ANDROID' | 'IOS' | 'WEB';
export type DeviceStatus = 'ONLINE' | 'OFFLINE' | 'REVOKED';

export interface MobileDeviceDTO {
  id: string;
  userId: string;
  userMobile?: string;
  userName?: string;
  installationId: string;
  platform: DevicePlatform;
  appVersion: string;
  buildNumber?: string;
  status: DeviceStatus;
  isOnline: boolean;
  lastHeartbeatAt: string;
  registeredAt: string;
  revokedAt?: string;
  revocationReason?: string;
}

export interface RegisterDevicePayload {
  installationId: string;
  platform: DevicePlatform;
  appVersion: string;
  buildNumber?: string;
}

export interface DeviceHeartbeatPayload {
  installationId: string;
}

export interface AdUnitConfig {
  unitId: string;
  enabled: boolean;
  format: 'BANNER' | 'INTERSTITIAL' | 'REWARDED';
}

export interface GoogleAdConfigDTO {
  id: string;
  provider: 'ADMOB';
  environment: 'DEVELOPMENT' | 'PRODUCTION';
  androidAppId: string;
  iosAppId: string;
  bannerAdUnitIdAndroid?: string;
  bannerAdUnitIdIos?: string;
  interstitialAdUnitIdAndroid?: string;
  interstitialAdUnitIdIos?: string;
  isLive: boolean;
  version: number;
  publishedBy?: string;
  publishedAt?: string;
  updatedAt: string;
}

export interface UpdateAdConfigPayload {
  environment: 'DEVELOPMENT' | 'PRODUCTION';
  androidAppId: string;
  iosAppId: string;
  bannerAdUnitIdAndroid?: string;
  bannerAdUnitIdIos?: string;
  interstitialAdUnitIdAndroid?: string;
  interstitialAdUnitIdIos?: string;
  isLive: boolean;
}

export interface AdminDashboardMetricsDTO {
  totalUsers: number;
  shopOwnerCount: number;
  customerCount: number;
  adminCount: number;
  totalShops: number;
  activeShops: number;
  suspendedShops: number;
  newShopsThisMonth?: number;
  totalCustomers?: number;
  registeredDevices: number;
  onlineDevices: number;
  dailyActiveDevices: number;
  dailyActiveUsers: number;
  newUsersToday?: number;
  newUsersThisMonth?: number;
  suspendedUsers?: number;
  // Financial Ledger Totals
  totalCreditMinor?: number;
  totalCreditRupees?: number;
  totalDebitMinor?: number;
  totalDebitRupees?: number;
  totalCreditCount?: number;
  totalDebitCount?: number;
  netOutstandingMinor?: number;
  netOutstandingRupees?: number;
  reversedTransactionsCount?: number;
  openDisputesCount?: number;
  // Charts & Trends
  userRegistrationTrend?: { date: string; count: number }[];
  transactionVolumeTrend?: { date: string; creditMinor: number; debitMinor: number }[];
  recentActivity?: {
    id: string;
    type: 'REGISTRATION' | 'SHOP_CREATED' | 'TRANSACTION' | 'DISPUTE' | 'AUDIT';
    title: string;
    description: string;
    timestamp: string;
  }[];
  platformDistribution: {
    android: number;
    ios: number;
    web: number;
  };
  appVersionDistribution: Record<string, number>;
  databaseStatus: string;
  systemTimezone: string;
  reportingPeriodDate: string;
}

export interface AdminTransactionListItemDTO {
  id: string;
  type: 'CREDIT' | 'DEBIT';
  shopId: string;
  shopName: string;
  shopCustomerId: string;
  customerName: string;
  customerPhone: string;
  amountMinor: number;
  amountRupees: number;
  currency: string;
  status: string;
  description?: string;
  paymentMethod?: string;
  effectiveDate: string;
  createdAt: string;
  reversalReason?: string;
  reversedAt?: string;
}

export interface AdminDisputeDTO {
  id: string;
  disputeId: string;
  shopId: string;
  shopName?: string;
  shopCustomerId: string;
  customerName?: string;
  customerPhone?: string;
  transactionId?: string;
  transactionType?: 'CREDIT' | 'PAYMENT';
  raisedBy: string;
  category: string;
  status: string;
  claimedAmountMinor?: number;
  claimedAmountRupees?: number;
  actualAmountMinor?: number;
  actualAmountRupees?: number;
  description: string;
  adminNotes?: string;
  resolutionSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSupportTicketDTO {
  id: string;
  ticketId: string;
  userId: string;
  userName?: string;
  userMobile?: string;
  userRole: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  messagesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminNotificationDTO {
  id: string;
  title: string;
  body: string;
  targetAudience: string;
  channel: string;
  status: string;
  sentAt?: string;
  sentCount: number;
  createdAt: string;
}

export interface AdminSystemHealthDTO {
  status: 'OPERATIONAL' | 'DEGRADED' | 'DOWN';
  uptimeSeconds: number;
  apiLatencyMs: number;
  database: {
    status: 'CONNECTED' | 'DISCONNECTED';
    pingMs: number;
    activeConnections: number;
  };
  memory: {
    usedMb: number;
    totalMb: number;
    usagePercentage: number;
  };
  environment: string;
  timestamp: string;
}

export interface AdminUserListItemDTO {
  id: string;
  mobile: string;
  name?: string;
  roles: UserRole[];
  status: UserStatus;
  linkedShopCount: number;
  createdAt: string;
  lastActiveAt?: string;
}

export interface AdminShopListItemDTO {
  id: string;
  name: string;
  category?: string;
  phone?: string;
  status: ShopStatus;
  ownerId: string;
  ownerMobile?: string;
  ownerName?: string;
  customerCount: number;
  totalCreditMinor?: number;
  totalCreditRupees?: number;
  totalDebitMinor?: number;
  totalDebitRupees?: number;
  netOutstandingMinor?: number;
  netOutstandingRupees?: number;
  lastTransactionDate?: string;
  createdAt: string;
}

export interface AdminStoreCustomerItemDTO {
  id: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  displayPhone?: string;
  currentBalanceMinor: number;
  currentBalanceRupees: number;
  totalCreditMinor: number;
  totalDebitMinor: number;
  linkingStatus: string;
  invitationStatus: string;
  status: string;
  createdAt: string;
}

export interface AdminStoreDetailsDTO {
  shop: {
    id: string;
    name: string;
    category?: string;
    phone?: string;
    address?: {
      line1?: string;
      line2?: string;
      city?: string;
      state?: string;
      pincode?: string;
    };
    status: ShopStatus;
    isPrimary: boolean;
    createdAt: string;
    updatedAt: string;
  };
  owner: {
    id: string;
    name?: string;
    mobile: string;
    status: UserStatus;
    isMobileVerified: boolean;
    lastActiveAt?: string;
    createdAt: string;
  };
  financialSummary: {
    totalCreditMinor: number;
    totalCreditRupees: number;
    totalDebitMinor: number;
    totalDebitRupees: number;
    netOutstandingMinor: number;
    netOutstandingRupees: number;
    creditCount: number;
    debitCount: number;
    correctedCount: number;
    openDisputesCount: number;
    customerCount: number;
  };
  customers: AdminStoreCustomerItemDTO[];
  recentTransactions: AdminTransactionListItemDTO[];
  auditHistory: AdminUserAuditLogItemDTO[];
}

export interface AdminUpdateStorePayload {
  name?: string;
  category?: string;
  phone?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    pincode?: string;
  };
  reason?: string;
}

// ==========================================
// Google Analytics 4 (GA4) DTOs
// ==========================================

export interface GoogleAnalyticsConfigDTO {
  propertyId?: string;
  measurementId?: string;
  connectedAccountEmail?: string;
  streamName?: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'PENDING';
  lastSyncAt?: string;
  configuredAt?: string;
}

export interface UpdateGoogleAnalyticsPayload {
  propertyId: string;
  measurementId?: string;
  serviceAccountCredentials?: string;
  reason?: string;
}

export interface GoogleAnalyticsOverviewDTO {
  propertyId: string;
  dateRange: string;
  traffic: {
    totalUsers: number;
    activeUsers: number;
    newUsers: number;
    sessions: number;
    screenPageViews: number;
    viewsPerSession: number;
    averageEngagementTimeSeconds: number;
    engagementRate: number;
  };
  trafficSources: { source: string; users: number; sessions: number; percentage: number }[];
  pages: { path: string; title: string; views: number; activeUsers: number }[];
  devices: { category: 'mobile' | 'desktop' | 'tablet'; users: number; percentage: number }[];
  geo: { country: string; users: number; percentage: number }[];
  userTrend: { date: string; users: number; sessions: number }[];
  lastSyncAt: string;
  isCached: boolean;
}

// ==========================================
// Internal Business Analytics DTOs
// ==========================================

export interface AdminUserAnalyticsDTO {
  totalUsers: number;
  activeUsers30d: number;
  retailersCount: number;
  customersCount: number;
  adminsCount: number;
  dailyRegistrations: { date: string; count: number }[];
  roleDistribution: { role: string; count: number }[];
  platformDistribution: { android: number; ios: number; web: number };
}

export interface AdminStoreAnalyticsDTO {
  totalStores: number;
  activeStores: number;
  suspendedStores: number;
  categoryDistribution: { category: string; count: number }[];
  topStoresByCustomers: { id: string; name: string; customerCount: number; receivablesMinor: number }[];
  monthlyStoreGrowth: { month: string; count: number }[];
}

export interface AdminTransactionAnalyticsDTO {
  totalCreditMinor: number;
  totalDebitMinor: number;
  netOutstandingMinor: number;
  totalTransactionsCount: number;
  creditCount: number;
  debitCount: number;
  correctedCount: number;
  reversedCount: number;
  dailyVolume: { date: string; creditMinor: number; debitMinor: number }[];
  averageTransactionMinor: number;
}

export interface AdminAuditLogDTO {
  id: string;
  actorId: string;
  actorMobile?: string;
  action: string;
  entityType: string;
  entityId: string;
  shopId?: string;
  reason?: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface AdminUserShopAssociationDTO {
  id: string;
  name: string;
  category?: string;
  contactPhone?: string;
  status: ShopStatus;
  customerCount: number;
  totalReceivablesMinor: number;
  isPrimary: boolean;
  createdAt: string;
}

export interface AdminUserCustomerAssociationDTO {
  shopId: string;
  shopName: string;
  customerName: string;
  currentBalanceMinor: number;
  currentBalanceRupees: number;
  linkingStatus: string;
  invitationStatus: string;
  createdAt: string;
}

export interface AdminUserDeviceSessionDTO {
  id: string;
  installationId: string;
  platform: 'ANDROID' | 'IOS' | 'WEB';
  appVersion: string;
  buildNumber?: number;
  status: 'ACTIVE' | 'REVOKED';
  isOnline: boolean;
  lastHeartbeatAt?: string;
  createdAt: string;
}

export interface AdminUserAuditLogItemDTO {
  id: string;
  actorId: string;
  actorName?: string;
  actorMobile?: string;
  action: string;
  reason?: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface AdminUserDetailsDTO {
  id: string;
  mobile: string;
  name?: string;
  email?: string;
  preferredLanguage?: string;
  roles: UserRole[];
  status: UserStatus;
  primaryShopId?: string;
  tokenVersion: number;
  isMobileVerified: boolean;
  isEmailVerified: boolean;
  verifiedAt?: string;
  avatarUrl?: string;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;

  // Retailer associations
  shops: AdminUserShopAssociationDTO[];

  // Customer associations
  customerLinks: AdminUserCustomerAssociationDTO[];

  // Transactions preview (credits & debits)
  recentTransactions: AdminTransactionListItemDTO[];

  // Devices & Active sessions
  devices: AdminUserDeviceSessionDTO[];

  // User Audit & Change History
  changeHistory: AdminUserAuditLogItemDTO[];

  stats: {
    totalShopsCount: number;
    totalLinkedStoresCount: number;
    totalTransactionsCount: number;
    totalReceivablesMinor: number;
    totalDueMinor: number;
  };
}

export interface AdminUpdateUserProfilePayload {
  name?: string;
  email?: string;
  preferredLanguage?: string;
  avatarUrl?: string;
  reason?: string;
}

export interface AdminRequestMobileChangePayload {
  newMobile: string;
}

export interface AdminVerifyMobileChangePayload {
  newMobile: string;
  otp: string;
  reason: string;
}

export interface AdminUpdateUserStatusPayload {
  status: UserStatus;
  reason: string;
}

// ==========================================
// Phone Number Utilities (Shared)
// ==========================================

export function normalizePhoneNumber(raw: string, defaultCountryCode = '+91'): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();

  let candidate = trimmed;
  if (candidate.startsWith('00')) {
    candidate = `+${candidate.slice(2)}`;
  }

  const hasLeadingPlus = candidate.startsWith('+');
  const digits = candidate.replace(/\D/g, '');
  if (!digits) return null;

  if (hasLeadingPlus) {
    const formatted = `+${digits}`;
    if (!/^\+[1-9]\d{6,14}$/.test(formatted)) {
      return null;
    }
    if (formatted.startsWith('+91')) {
      const national = formatted.slice(3);
      if (national.length === 10 && /^[6-9]\d{9}$/.test(national)) {
        return formatted;
      }
      return null;
    }
    return formatted;
  }

  if (defaultCountryCode === '+91') {
    if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
      return `+91${digits}`;
    }
    if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) {
      return `+91${digits.slice(1)}`;
    }
    if (digits.length === 12 && digits.startsWith('91') && /^91[6-9]\d{9}$/.test(digits)) {
      return `+${digits}`;
    }
  }

  return null;
}

export function formatDisplayPhone(normalized: string): string {
  if (!normalized || typeof normalized !== 'string') return '';
  if (normalized.startsWith('+91') && normalized.length === 13) {
    return `+91 ${normalized.slice(3, 8)} ${normalized.slice(8)}`;
  }
  return normalized;
}

export function isValidMobileNumber(raw: string, defaultCountryCode = '+91'): boolean {
  return normalizePhoneNumber(raw, defaultCountryCode) !== null;
}

export function getCleanDigits(raw: string): string {
  return (raw || '').replace(/\D/g, '');
}

// ==========================================
// Super Admin Roles & RBAC Contracts
// ==========================================

export type AdminRole = 'SUPER_ADMIN' | 'ADMIN' | 'SUPPORT_AGENT' | 'AUDITOR';

export type AdminPermissionCategory =
  | 'USER_MANAGEMENT'
  | 'STORE_MANAGEMENT'
  | 'TRANSACTION_MANAGEMENT'
  | 'DISPUTE_MANAGEMENT'
  | 'SUPPORT_TICKETS'
  | 'DEVICE_MANAGEMENT'
  | 'NOTIFICATIONS'
  | 'ANALYTICS_REPORTS'
  | 'AUDIT_LOGS'
  | 'ADMIN_MANAGEMENT'
  | 'SYSTEM_SETTINGS';

export type AdminPermission =
  // User Management
  | 'users:read'
  | 'users:write'
  | 'users:suspend'
  | 'users:revoke_sessions'
  // Store Management
  | 'stores:read'
  | 'stores:write'
  | 'stores:suspend'
  // Transaction Management
  | 'transactions:read'
  | 'transactions:correct'
  // Dispute Management
  | 'disputes:read'
  | 'disputes:write'
  // Support Tickets
  | 'tickets:read'
  | 'tickets:write'
  // Device & Security
  | 'devices:read'
  | 'devices:revoke'
  // Communications
  | 'notifications:read'
  | 'notifications:send'
  // Analytics & Reports
  | 'analytics:read'
  | 'reports:export'
  // Audit Logs
  | 'audit:read'
  // Admin & RBAC Management
  | 'admins:read'
  | 'admins:write'
  | 'roles:assign'
  // System Configuration
  | 'settings:read'
  | 'settings:write';

export interface PermissionDefinition {
  key: AdminPermission;
  category: AdminPermissionCategory;
  name: string;
  description: string;
  isDangerous?: boolean;
}

export const ALL_ADMIN_PERMISSIONS: PermissionDefinition[] = [
  // User Management
  { key: 'users:read', category: 'USER_MANAGEMENT', name: 'View Users & Customers', description: 'Browse user listings, view profiles, store affiliations, and active devices.' },
  { key: 'users:write', category: 'USER_MANAGEMENT', name: 'Edit User Profile', description: 'Modify user names, emails, languages, and request phone number migrations.', isDangerous: true },
  { key: 'users:suspend', category: 'USER_MANAGEMENT', name: 'Suspend / Activate Users', description: 'Toggle user account state between Active and Suspended.', isDangerous: true },
  { key: 'users:revoke_sessions', category: 'USER_MANAGEMENT', name: 'Revoke User Sessions', description: 'Terminate all active device sessions and invalidate JWT refresh families.', isDangerous: true },

  // Store Management
  { key: 'stores:read', category: 'STORE_MANAGEMENT', name: 'View Stores & Outlets', description: 'View stores, store balances, customer rosters, and metadata.' },
  { key: 'stores:write', category: 'STORE_MANAGEMENT', name: 'Edit Store Details', description: 'Modify store name, business category, contact phone, and operating address.' },
  { key: 'stores:suspend', category: 'STORE_MANAGEMENT', name: 'Suspend / Activate Stores', description: 'Halt merchant operations or reactivate suspended store licenses.', isDangerous: true },

  // Transaction Management
  { key: 'transactions:read', category: 'TRANSACTION_MANAGEMENT', name: 'View Ledger Transactions', description: 'Inspect credit entries, payment receipts, and customer ledger records.' },
  { key: 'transactions:correct', category: 'TRANSACTION_MANAGEMENT', name: 'Atomic Ledger Correction', description: 'Execute immutable compensating ledger adjustments on disputed billing errors.', isDangerous: true },

  // Dispute Management
  { key: 'disputes:read', category: 'DISPUTE_MANAGEMENT', name: 'View Disputes', description: 'Inspect reported customer and retailer transaction disputes.' },
  { key: 'disputes:write', category: 'DISPUTE_MANAGEMENT', name: 'Resolve Disputes', description: 'Update dispute statuses, submit mediation decisions, and close cases.' },

  // Support Tickets
  { key: 'tickets:read', category: 'SUPPORT_TICKETS', name: 'View Support Tickets', description: 'Browse and inspect inbound customer & retailer support tickets.' },
  { key: 'tickets:write', category: 'SUPPORT_TICKETS', name: 'Manage Support Tickets', description: 'Assign tickets, add internal support notes, reply to users, and close tickets.' },

  // Device & Security
  { key: 'devices:read', category: 'DEVICE_MANAGEMENT', name: 'View Devices & Sessions', description: 'View registered hardware, installations, platforms, and heartbeat metrics.' },
  { key: 'devices:revoke', category: 'DEVICE_MANAGEMENT', name: 'Revoke Device Hardware', description: 'De-register compromised devices and ban suspect installation IDs.', isDangerous: true },

  // Communications
  { key: 'notifications:read', category: 'NOTIFICATIONS', name: 'View Broadcast History', description: 'Inspect previously sent broadcast notices and push delivery logs.' },
  { key: 'notifications:send', category: 'NOTIFICATIONS', name: 'Dispatch Broadcasts', description: 'Send platform-wide broadcast announcements to Retailers and Customers.' },

  // Analytics & Reports
  { key: 'analytics:read', category: 'ANALYTICS_REPORTS', name: 'View Analytics Dashboards', description: 'View Google Analytics 4 performance, user trends, store KPIs, and transaction volumes.' },
  { key: 'reports:export', category: 'ANALYTICS_REPORTS', name: 'Export Ledger Reports', description: 'Download CSV and PDF audit ledger summaries.' },

  // Audit Logs
  { key: 'audit:read', category: 'AUDIT_LOGS', name: 'Inspect Audit Logs', description: 'Review immutable append-only administrative security and action history.' },

  // Admin & RBAC Management
  { key: 'admins:read', category: 'ADMIN_MANAGEMENT', name: 'View Admin Roster', description: 'Inspect internal administrator directory, roles, and assigned permissions.' },
  { key: 'admins:write', category: 'ADMIN_MANAGEMENT', name: 'Manage Administrators', description: 'Provision new admin accounts and update contact details.', isDangerous: true },
  { key: 'roles:assign', category: 'ADMIN_MANAGEMENT', name: 'Assign Roles & Permissions', description: 'Elevate admin privileges, grant Super Admin status, or customize permission overrides.', isDangerous: true },

  // System Settings
  { key: 'settings:read', category: 'SYSTEM_SETTINGS', name: 'View System Settings', description: 'Inspect platform currency rules, rate limit parameters, and system health status.' },
  { key: 'settings:write', category: 'SYSTEM_SETTINGS', name: 'Modify System Settings', description: 'Update platform-wide settings, connect GA4 credentials, and configure infrastructure.', isDangerous: true },
];

export const ROLE_DEFAULT_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  SUPER_ADMIN: ALL_ADMIN_PERMISSIONS.map((p) => p.key),
  ADMIN: [
    'users:read', 'users:write', 'users:suspend', 'users:revoke_sessions',
    'stores:read', 'stores:write', 'stores:suspend',
    'transactions:read', 'transactions:correct',
    'disputes:read', 'disputes:write',
    'tickets:read', 'tickets:write',
    'devices:read', 'devices:revoke',
    'notifications:read', 'notifications:send',
    'analytics:read', 'reports:export',
    'audit:read',
    'admins:read',
    'settings:read',
  ],
  SUPPORT_AGENT: [
    'users:read',
    'stores:read',
    'transactions:read',
    'disputes:read', 'disputes:write',
    'tickets:read', 'tickets:write',
    'devices:read',
    'notifications:read',
    'analytics:read',
    'settings:read',
  ],
  AUDITOR: [
    'users:read',
    'stores:read',
    'transactions:read',
    'disputes:read',
    'tickets:read',
    'devices:read',
    'notifications:read',
    'analytics:read', 'reports:export',
    'audit:read',
    'settings:read',
    'admins:read',
  ],
};

export const ADMIN_ROLE_METADATA: Record<AdminRole, { name: string; description: string; badgeColor: string }> = {
  SUPER_ADMIN: {
    name: 'Super Admin',
    description: 'Unrestricted master platform authority. Manages administrator accounts, roles, security, and financial policies.',
    badgeColor: '#AA001A',
  },
  ADMIN: {
    name: 'Operations Admin',
    description: 'Manages user accounts, store records, dispute resolutions, and authorized financial ledger corrections.',
    badgeColor: '#0284C7',
  },
  SUPPORT_AGENT: {
    name: 'Support Agent',
    description: 'Read-only store and customer inspection, ticket handling, dispute mediation. Financial edits strictly prohibited.',
    badgeColor: '#EAB308',
  },
  AUDITOR: {
    name: 'Compliance Auditor',
    description: 'Read-only access to tamper-proof audit trails, ledger records, financial reports, and system telemetry.',
    badgeColor: '#10B981',
  },
};

export interface AdminUserItemDTO {
  id: string;
  name?: string;
  mobile: string;
  email?: string;
  adminRole: AdminRole;
  permissions: AdminPermission[];
  effectivePermissionsCount: number;
  status: UserStatus;
  department?: string;
  title?: string;
  mfaEnforced?: boolean;
  assignedBy?: string;
  assignedByName?: string;
  assignedAt?: string;
  lastLoginAt?: string;
  createdAt: string;
  /** Present only in the provision/reset response. Never stored on the list. */
  temporaryPin?: string;
  pinSmsDelivered?: boolean;
}

export interface AdminRbacOverviewDTO {
  totalAdmins: number;
  superAdminsCount: number;
  adminsCount: number;
  supportAgentsCount: number;
  auditorsCount: number;
  activeAdminsCount: number;
  rolesMatrix: {
    role: AdminRole;
    name: string;
    description: string;
    userCount: number;
    permissionsCount: number;
  }[];
  categories: {
    category: AdminPermissionCategory;
    name: string;
    permissions: PermissionDefinition[];
  }[];
}

export interface CreateAdminUserPayload {
  name: string;
  mobile: string;
  email?: string;
  adminRole: AdminRole;
  customPermissions?: AdminPermission[];
  department?: string;
  title?: string;
  mfaEnforced?: boolean;
  reason: string;
}

export interface UpdateAdminUserPayload {
  name?: string;
  email?: string;
  adminRole?: AdminRole;
  customPermissions?: AdminPermission[];
  department?: string;
  title?: string;
  status?: UserStatus;
  mfaEnforced?: boolean;
  reason: string;
}

// ==========================================
// Feedback & Support Contracts
// ==========================================

export type FeedbackCategory =
  | 'GENERAL'
  | 'BUG_REPORT'
  | 'FEATURE_REQUEST'
  | 'UI_UX'
  | 'TRANSACTION_ISSUE'
  | 'ACCOUNT_ISSUE'
  | 'OTHER';

export type FeedbackStatus =
  | 'NEW'
  | 'UNDER_REVIEW'
  | 'IN_PROGRESS'
  | 'WAITING_FOR_USER'
  | 'RESOLVED'
  | 'CLOSED';

export type FeedbackPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface FeedbackAttachment {
  id?: string;
  name: string;
  size: number;
  mimeType: string;
  dataUrl?: string;
  url?: string;
}

export interface FeedbackAdminReply {
  id: string;
  message: string;
  respondedBy?: string;
  responderRole?: string;
  senderName?: string;
  senderRole?: string;
  createdAt: string;
}

export interface FeedbackItem {
  id: string;
  ticketId?: string;
  userId: string;
  userName?: string;
  userMobile?: string;
  accountType: AccountType;
  activeMode: ActiveMode;
  platform: 'ANDROID' | 'WEB' | 'IOS';
  appVersion: string;
  category: FeedbackCategory;
  rating?: number;
  subject: string;
  description: string;
  attachments?: FeedbackAttachment[];
  status: FeedbackStatus;
  priority: FeedbackPriority;
  adminResponse?: string;
  adminReplies?: FeedbackAdminReply[];
  adminNotes?: string;
  respondedBy?: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export interface CreateFeedbackInput {
  category: FeedbackCategory;
  rating?: number;
  subject: string;
  description: string;
  attachments?: FeedbackAttachment[];
  platform?: 'ANDROID' | 'WEB' | 'IOS';
  appVersion?: string;
  activeMode?: ActiveMode;
}

export interface AdminFeedbackOverview {
  totalCount: number;
  newCount: number;
  underReviewCount: number;
  inProgressCount: number;
  waitingForUserCount: number;
  resolvedCount: number;
  closedCount: number;
}

export interface AdminUpdateFeedbackPayload {
  status?: FeedbackStatus;
  priority?: FeedbackPriority;
  adminNotes?: string;
}

export interface AdminReplyFeedbackPayload {
  message: string;
  status?: FeedbackStatus;
}


