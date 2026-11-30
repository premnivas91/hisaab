export const queryKeys = {
  // Auth
  currentUser: ['auth', 'me'] as const,

  // Shops
  myShops: ['shops', 'list'] as const,
  shopDetails: (shopId: string) => ['shops', 'detail', shopId] as const,
  shopDashboard: (shopId: string) => ['shops', 'dashboard', shopId] as const,

  // Customers
  shopCustomers: (shopId: string, params?: { page?: number; limit?: number; search?: string }) =>
    ['shops', shopId, 'customers', params] as const,
  customerDetails: (shopId: string, shopCustomerId: string) =>
    ['shops', shopId, 'customers', shopCustomerId] as const,

  // Transactions
  credits: (shopId: string, shopCustomerId?: string) =>
    shopCustomerId
      ? (['shops', shopId, 'credits', shopCustomerId] as const)
      : (['shops', shopId, 'credits'] as const),
  payments: (shopId: string, shopCustomerId?: string) =>
    shopCustomerId
      ? (['shops', shopId, 'payments', shopCustomerId] as const)
      : (['shops', shopId, 'payments'] as const),

  // Customer Portal
  customerShops: ['customer', 'shops'] as const,
  customerStatement: (shopCustomerId: string) => ['customer', 'statement', shopCustomerId] as const,

  // Invitations
  shopInvitations: (shopId: string, shopCustomerId?: string) =>
    ['shops', shopId, 'invitations', { shopCustomerId }] as const,
  publicInvitation: (token: string) => ['invitations', 'public', token] as const,

  // Admin Keys
  adminDashboard: ['admin', 'dashboard'] as const,
  adminUsers: (params?: any) => ['admin', 'users', params] as const,
  adminShops: (params?: any) => ['admin', 'shops', params] as const,
  adminDevices: (params?: any) => ['admin', 'devices', params] as const,
  adminAdConfig: ['admin', 'adConfig'] as const,
  adminAuditLogs: (params?: any) => ['admin', 'auditLogs', params] as const,
  adminTransactions: (params?: any) => ['admin', 'transactions', params] as const,
  adminDisputes: (params?: any) => ['admin', 'disputes', params] as const,
  adminNotifications: (params?: any) => ['admin', 'notifications', params] as const,
  adminSystemHealth: ['admin', 'systemHealth'] as const,
};
