import mongoose from 'mongoose';
import { User } from '../models/User';
import { Shop } from '../models/Shop';
import { ShopCustomer } from '../models/ShopCustomer';
import { MobileDevice } from '../models/MobileDevice';
import { GoogleAdConfig, IGoogleAdConfig } from '../models/GoogleAdConfig';
import { AuditLog } from '../models/AuditLog';
import { RefreshToken } from '../models/RefreshToken';
import { PinRecoveryChallenge } from '../models/PinRecoveryChallenge';
import { RegistrationChallenge } from '../models/RegistrationChallenge';
import { CreditEntry } from '../models/CreditEntry';
import { Payment } from '../models/Payment';
import { OtpChallenge } from '../models/OtpChallenge';
import { Dispute, DisputeStatus, DisputeCategory } from '../models/Dispute';
import { SupportTicket, TicketStatus, TicketPriority } from '../models/SupportTicket';
import { Notification, NotificationAudience, NotificationChannel } from '../models/Notification';
import { FinancialLedgerService } from './financialLedger.service';
import { ONLINE_THRESHOLD_MS } from './device.service';
import { getDatabaseStatus } from '../config/database';
import { escapeRegExp } from '../middleware/securityHardening';
import {
  normalizeIndianMobile,
  formatDisplayPhone,
  generateSecureOtp,
  hashString,
  constantTimeCompare,
} from '../utils/security';
import { getSmsProvider } from './sms.service';
import { PinAuthService } from './pinAuth.service';
import { envConfig } from '../config/env';
import { computeEffectiveAdminPermissions } from '../middleware/auth';
import {
  AdminUserDetailsDTO,
  AdminUserShopAssociationDTO,
  AdminUserCustomerAssociationDTO,
  AdminUserDeviceSessionDTO,
  AdminUserAuditLogItemDTO,
  AdminUpdateUserProfilePayload,
  AdminTransactionListItemDTO,
  AdminShopListItemDTO,
  AdminStoreDetailsDTO,
  AdminStoreCustomerItemDTO,
  AdminUpdateStorePayload,
  AdminUserAnalyticsDTO,
  AdminStoreAnalyticsDTO,
  AdminTransactionAnalyticsDTO,
  AdminRole,
  AdminPermission,
  AdminPermissionCategory,
  ALL_ADMIN_PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  ADMIN_ROLE_METADATA,
  AdminUserItemDTO,
  AdminRbacOverviewDTO,
  CreateAdminUserPayload,
  UpdateAdminUserPayload,
  PermissionDefinition,
  UserStatus,
  ShopStatus,
} from '@hisaab/contracts';

export class AdminService {
  private ledgerService = new FinancialLedgerService();

  /**
   * Aggregates live system and business metrics for the admin dashboard.
   */
  async getDashboardMetrics(period: string = '30D') {
    const now = new Date();
    // Daily active range (start of day UTC)
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      totalUsers,
      shopOwnerCount,
      customerCount,
      adminCount,
      newUsersToday,
      newUsersThisMonth,
      suspendedUsers,
      totalShops,
      activeShops,
      suspendedShops,
      newShopsThisMonth,
      totalCustomers,
      registeredDevices,
      onlineThresholdDate,
    ] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ roles: 'SHOP_OWNER' }),
      User.countDocuments({ roles: { $in: ['CUSTOMER'], $nin: ['SHOP_OWNER', 'ADMIN'] } }),
      User.countDocuments({ roles: 'ADMIN' }),
      User.countDocuments({ createdAt: { $gte: startOfDay } }),
      User.countDocuments({ createdAt: { $gte: startOfMonth } }),
      User.countDocuments({ status: 'SUSPENDED' }),
      Shop.countDocuments({}),
      Shop.countDocuments({ status: 'ACTIVE' }),
      Shop.countDocuments({ status: 'SUSPENDED' }),
      Shop.countDocuments({ createdAt: { $gte: startOfMonth } }),
      ShopCustomer.countDocuments({ status: 'ACTIVE' }),
      MobileDevice.countDocuments({ status: { $ne: 'REVOKED' } }),
      new Date(Date.now() - ONLINE_THRESHOLD_MS),
    ]);

    // Online devices: heartbeat within 5 minutes and not revoked
    const onlineDevices = await MobileDevice.countDocuments({
      status: { $ne: 'REVOKED' },
      lastHeartbeatAt: { $gte: onlineThresholdDate },
    });

    // Daily active devices: heartbeat today and not revoked
    const dailyActiveDevices = await MobileDevice.countDocuments({
      status: { $ne: 'REVOKED' },
      lastHeartbeatAt: { $gte: startOfDay },
    });

    // Daily active users: distinct users active today on non-revoked devices
    const dailyActiveUsersList = await MobileDevice.distinct('userId', {
      status: { $ne: 'REVOKED' },
      lastHeartbeatAt: { $gte: startOfDay },
    });
    const dailyActiveUsers = dailyActiveUsersList.length;

    // Platform distribution
    const [androidCount, iosCount, webCount] = await Promise.all([
      MobileDevice.countDocuments({ platform: 'ANDROID', status: { $ne: 'REVOKED' } }),
      MobileDevice.countDocuments({ platform: 'IOS', status: { $ne: 'REVOKED' } }),
      MobileDevice.countDocuments({ platform: 'WEB', status: { $ne: 'REVOKED' } }),
    ]);

    // App Version distribution
    const versionAgg = await MobileDevice.aggregate([
      { $match: { status: { $ne: 'REVOKED' } } },
      { $group: { _id: '$appVersion', count: { $sum: 1 } } },
    ]);
    const appVersionDistribution: Record<string, number> = {};
    versionAgg.forEach((v) => {
      appVersionDistribution[v._id || 'unknown'] = v.count;
    });

    // Financial Ledger Statistics
    const [creditStats, paymentStats, reversedCredits, reversedPayments, openDisputesCount] =
      await Promise.all([
        CreditEntry.aggregate([
          { $match: { status: 'FINALIZED' } },
          { $group: { _id: null, totalMinor: { $sum: '$amountMinor' }, count: { $sum: 1 } } },
        ]),
        Payment.aggregate([
          { $match: { status: 'FINALIZED' } },
          { $group: { _id: null, totalMinor: { $sum: '$amountMinor' }, count: { $sum: 1 } } },
        ]),
        CreditEntry.countDocuments({ status: 'REVERSED' }),
        Payment.countDocuments({ status: 'REVERSED' }),
        Dispute.countDocuments({ status: { $in: ['OPEN', 'UNDER_REVIEW'] } }),
      ]);

    const totalCreditMinor = creditStats[0]?.totalMinor || 0;
    const totalCreditCount = creditStats[0]?.count || 0;
    const totalDebitMinor = paymentStats[0]?.totalMinor || 0;
    const totalDebitCount = paymentStats[0]?.count || 0;
    const netOutstandingMinor = Math.max(0, totalCreditMinor - totalDebitMinor);
    const reversedTransactionsCount = reversedCredits + reversedPayments;

    // Time-series Trend Data (Last 7 Days)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [userRegAgg, creditDailyAgg, debitDailyAgg] = await Promise.all([
      User.aggregate([
        { $match: { createdAt: { $gte: sevenDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      CreditEntry.aggregate([
        { $match: { createdAt: { $gte: sevenDaysAgo }, status: 'FINALIZED' } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            totalMinor: { $sum: '$amountMinor' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Payment.aggregate([
        { $match: { createdAt: { $gte: sevenDaysAgo }, status: 'FINALIZED' } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            totalMinor: { $sum: '$amountMinor' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const userRegistrationTrend = userRegAgg.map((u) => ({
      date: u._id,
      count: u.count,
    }));

    const dailyCreditMap = new Map(creditDailyAgg.map((c) => [c._id, c.totalMinor]));
    const dailyDebitMap = new Map(debitDailyAgg.map((d) => [d._id, d.totalMinor]));
    const allDates = Array.from(new Set([...dailyCreditMap.keys(), ...dailyDebitMap.keys()])).sort();

    const transactionVolumeTrend = allDates.map((date) => ({
      date,
      creditMinor: dailyCreditMap.get(date) || 0,
      debitMinor: dailyDebitMap.get(date) || 0,
    }));

    // Recent Activity Feed
    const [latestUsers, latestShops, latestDisputes, latestAudits] = await Promise.all([
      User.find({}).sort({ createdAt: -1 }).limit(3),
      Shop.find({}).sort({ createdAt: -1 }).limit(3),
      Dispute.find({}).sort({ createdAt: -1 }).limit(3),
      AuditLog.find({}).sort({ createdAt: -1 }).limit(5),
    ]);

    const recentActivity = [
      ...latestUsers.map((u) => ({
        id: u._id.toString(),
        type: 'REGISTRATION' as const,
        title: `New User Registered: ${u.name || u.mobile}`,
        description: `Roles: ${u.roles.join(', ')} • Phone: ${u.mobile}`,
        timestamp: u.createdAt.toISOString(),
      })),
      ...latestShops.map((s) => ({
        id: s._id.toString(),
        type: 'SHOP_CREATED' as const,
        title: `New Store Onboarded: ${s.name}`,
        description: `Category: ${s.category || 'Retail'} • Status: ${s.status}`,
        timestamp: s.createdAt.toISOString(),
      })),
      ...latestDisputes.map((d) => ({
        id: d._id.toString(),
        type: 'DISPUTE' as const,
        title: `Dispute Logged: Ref #${d.disputeId}`,
        description: `Category: ${d.category} • Status: ${d.status}`,
        timestamp: d.createdAt.toISOString(),
      })),
      ...latestAudits.map((a) => ({
        id: a._id.toString(),
        type: 'AUDIT' as const,
        title: `Admin Action: ${a.action}`,
        description: a.reason || `Target: ${a.entityType} (${a.entityId})`,
        timestamp: a.createdAt.toISOString(),
      })),
    ]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 10);

    return {
      totalUsers,
      shopOwnerCount,
      customerCount,
      adminCount,
      newUsersToday,
      newUsersThisMonth,
      suspendedUsers,
      totalShops,
      activeShops,
      suspendedShops,
      newShopsThisMonth,
      totalCustomers,
      registeredDevices,
      onlineDevices,
      dailyActiveDevices,
      dailyActiveUsers,
      totalCreditMinor,
      totalCreditRupees: totalCreditMinor / 100,
      totalDebitMinor,
      totalDebitRupees: totalDebitMinor / 100,
      totalCreditCount,
      totalDebitCount,
      netOutstandingMinor,
      netOutstandingRupees: netOutstandingMinor / 100,
      reversedTransactionsCount,
      openDisputesCount,
      userRegistrationTrend,
      transactionVolumeTrend,
      recentActivity,
      platformDistribution: {
        android: androidCount,
        ios: iosCount,
        web: webCount,
      },
      appVersionDistribution,
      databaseStatus: getDatabaseStatus(),
      systemTimezone: 'Asia/Kolkata (IST) / UTC Storage',
      reportingPeriodDate: now.toISOString(),
    };
  }

  /**
   * Searchable paginated user management list.
   */
  async listUsers(params: { page?: number; limit?: number; search?: string; role?: string; status?: string }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const query: any = {};

    if (params.search) {
      const safeSearch = escapeRegExp(String(params.search));
      query.$or = [
        { mobile: { $regex: safeSearch, $options: 'i' } },
        { name: { $regex: safeSearch, $options: 'i' } },
      ];
    }
    if (params.role === 'RETAILER' || params.role === 'SHOP_OWNER') {
      query.roles = 'SHOP_OWNER';
    } else if (params.role === 'CUSTOMER') {
      // Directory "Customers" is people who are not also a retailer or admin.
      query.roles = { $in: ['CUSTOMER'], $nin: ['SHOP_OWNER', 'ADMIN'] };
    } else if (params.role) {
      query.roles = params.role;
    }
    if (params.status) {
      query.status = params.status;
    }

    const total = await User.countDocuments(query);
    const users = await User.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const items = await Promise.all(
      users.map(async (u) => {
        const linkedShopCount = await Shop.countDocuments({ ownerId: u._id });
        const lastDevice = await MobileDevice.findOne({ userId: u._id }).sort({ lastHeartbeatAt: -1 });

        return {
          id: u._id.toString(),
          mobile: u.mobile,
          name: u.name,
          roles: u.roles,
          status: u.status,
          linkedShopCount,
          createdAt: u.createdAt.toISOString(),
          lastActiveAt: lastDevice ? lastDevice.lastHeartbeatAt.toISOString() : undefined,
        };
      })
    );

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasMore: page * limit < total,
      },
    };
  }

  /**
   * Retrieves comprehensive user details including profile, stores, customer links,
   * active devices, recent transactions, and change history.
   */
  async getUserDetails(userId: string): Promise<AdminUserDetailsDTO> {
    const user = await User.findById(userId);
    if (!user) throw new Error('User not found.');

    // 1. Owned stores
    const shops = await Shop.find({ ownerId: user._id }).sort({ createdAt: -1 });
    let totalReceivablesMinor = 0;
    const shopDtos: AdminUserShopAssociationDTO[] = await Promise.all(
      shops.map(async (s) => {
        const customerCount = await ShopCustomer.countDocuments({ shopId: s._id, status: 'ACTIVE' });
        const balance = await this.ledgerService.calculateShopTotalBalance(s._id.toString()).catch(() => ({
          totalReceivablesMinor: 0,
        }));
        totalReceivablesMinor += balance.totalReceivablesMinor || 0;
        return {
          id: s._id.toString(),
          name: s.name,
          category: s.category,
          contactPhone: s.phone,
          status: s.status,
          customerCount,
          totalReceivablesMinor: balance.totalReceivablesMinor || 0,
          isPrimary: user.primaryShopId ? user.primaryShopId.toString() === s._id.toString() : false,
          createdAt: s.createdAt.toISOString(),
        };
      })
    );

    // 2. Customer links (where customerId matches user._id or phone matches user.mobile)
    const customerLinksRaw = await ShopCustomer.find({
      $or: [{ customerId: user._id }, { customerPhone: user.mobile }],
    }).populate<{ shopId: any }>('shopId');

    let totalDueMinor = 0;
    const customerLinks: AdminUserCustomerAssociationDTO[] = await Promise.all(
      customerLinksRaw.map(async (sc) => {
        const balance = await this.ledgerService.calculateCustomerBalance(sc._id.toString()).catch(() => ({
          outstandingBalanceMinor: 0,
          outstandingBalanceRupees: 0,
        }));
        if (balance.outstandingBalanceMinor > 0) {
          totalDueMinor += balance.outstandingBalanceMinor;
        }
        return {
          shopId: sc.shopId?._id ? sc.shopId._id.toString() : sc.shopId?.toString() || '',
          shopName: sc.shopId?.name || 'Shop',
          customerName: sc.customerName,
          currentBalanceMinor: balance.outstandingBalanceMinor,
          currentBalanceRupees: balance.outstandingBalanceRupees,
          linkingStatus: sc.linkingStatus,
          invitationStatus: sc.invitationStatus,
          createdAt: sc.createdAt.toISOString(),
        };
      })
    );

    // 3. Registered Devices
    const devicesRaw = await MobileDevice.find({ userId: user._id }).sort({ lastHeartbeatAt: -1 });
    const now = Date.now();
    const devices: AdminUserDeviceSessionDTO[] = devicesRaw.map((d) => {
      const isOnline =
        d.status !== 'REVOKED' &&
        !!d.lastHeartbeatAt &&
        now - d.lastHeartbeatAt.getTime() < ONLINE_THRESHOLD_MS;
      return {
        id: d._id.toString(),
        installationId: d.installationId,
        platform: d.platform,
        appVersion: d.appVersion,
        buildNumber: d.buildNumber ? Number(d.buildNumber) || undefined : undefined,
        status: d.status === 'REVOKED' ? 'REVOKED' : 'ACTIVE',
        isOnline,
        lastHeartbeatAt: d.lastHeartbeatAt?.toISOString(),
        createdAt: d.createdAt.toISOString(),
      };
    });

    // 4. Recent Transactions (both from shops owned and customer relationships)
    const shopIds = shops.map((s) => s._id);
    const customerLinkIds = customerLinksRaw.map((c) => c._id);
    const transactionConditions: any[] = [];
    if (shopIds.length > 0) transactionConditions.push({ shopId: { $in: shopIds } });
    if (customerLinkIds.length > 0) transactionConditions.push({ shopCustomerId: { $in: customerLinkIds } });

    let recentTransactions: AdminTransactionListItemDTO[] = [];
    let totalTransactionsCount = 0;

    if (transactionConditions.length > 0) {
      const orQuery = { $or: transactionConditions };
      const [credits, payments, totalCredits, totalPayments] = await Promise.all([
        CreditEntry.find(orQuery)
          .populate<{ shopId: any }>('shopId')
          .populate<{ shopCustomerId: any }>('shopCustomerId')
          .sort({ effectiveDate: -1, createdAt: -1 })
          .limit(15),
        Payment.find(orQuery)
          .populate<{ shopId: any }>('shopId')
          .populate<{ shopCustomerId: any }>('shopCustomerId')
          .sort({ effectiveDate: -1, createdAt: -1 })
          .limit(15),
        CreditEntry.countDocuments(orQuery),
        Payment.countDocuments(orQuery),
      ]);

      totalTransactionsCount = totalCredits + totalPayments;

      const creditDtos: AdminTransactionListItemDTO[] = credits.map((c: any) => ({
        id: c._id.toString(),
        type: 'CREDIT',
        shopId: c.shopId?._id?.toString() || c.shopId?.toString() || '',
        shopName: c.shopId?.name,
        shopCustomerId: c.shopCustomerId?._id?.toString() || c.shopCustomerId?.toString() || '',
        customerName: c.shopCustomerId?.customerName || 'Customer',
        customerPhone: c.shopCustomerId?.displayPhone || c.shopCustomerId?.customerPhone || '',
        amountMinor: c.amountMinor,
        amountRupees: c.amountMinor / 100,
        currency: c.currency || 'INR',
        status: c.status,
        description: c.description,
        effectiveDate: c.effectiveDate?.toISOString() || c.createdAt.toISOString(),
        createdAt: c.createdAt.toISOString(),
        reversalReason: c.reversalReason,
        reversedAt: c.reversedAt?.toISOString(),
      }));

      const paymentDtos: AdminTransactionListItemDTO[] = payments.map((p: any) => ({
        id: p._id.toString(),
        type: 'DEBIT',
        shopId: p.shopId?._id?.toString() || p.shopId?.toString() || '',
        shopName: p.shopId?.name,
        shopCustomerId: p.shopCustomerId?._id?.toString() || p.shopCustomerId?.toString() || '',
        customerName: p.shopCustomerId?.customerName || 'Customer',
        customerPhone: p.shopCustomerId?.displayPhone || p.shopCustomerId?.customerPhone || '',
        amountMinor: p.amountMinor,
        amountRupees: p.amountMinor / 100,
        currency: p.currency || 'INR',
        status: p.status,
        description: p.description,
        paymentMethod: p.paymentMethod,
        effectiveDate: p.effectiveDate?.toISOString() || p.createdAt.toISOString(),
        createdAt: p.createdAt.toISOString(),
        reversalReason: p.reversalReason,
        reversedAt: p.reversedAt?.toISOString(),
      }));

      recentTransactions = [...creditDtos, ...paymentDtos]
        .sort((a, b) => new Date(b.effectiveDate).getTime() - new Date(a.effectiveDate).getTime())
        .slice(0, 20);
    }

    // 5. Change History & Audit Logs
    const auditLogsRaw = await AuditLog.find({
      $or: [
        { entityId: user._id },
        { 'metadata.targetUserId': user._id.toString() },
        { actorId: user._id },
      ],
    })
      .populate<{ actorId: any }>('actorId')
      .sort({ createdAt: -1 })
      .limit(50);

    const changeHistory: AdminUserAuditLogItemDTO[] = auditLogsRaw.map((a: any) => ({
      id: a._id.toString(),
      actorId: a.actorId?._id?.toString() || a.actorId?.toString() || 'SYSTEM',
      actorName: a.actorId?.name,
      actorMobile: a.actorId?.mobile,
      action: a.action,
      reason: a.reason,
      metadata: a.metadata,
      createdAt: a.createdAt.toISOString(),
    }));

    return {
      id: user._id.toString(),
      mobile: user.mobile,
      name: user.name,
      email: user.email,
      preferredLanguage: user.preferredLanguage,
      roles: user.roles,
      status: user.status as UserStatus,
      primaryShopId: user.primaryShopId?.toString(),
      tokenVersion: user.tokenVersion || 0,
      isMobileVerified: user.isMobileVerified ?? true,
      isEmailVerified: user.isEmailVerified ?? false,
      verifiedAt: user.verifiedAt?.toISOString(),
      avatarUrl: user.avatarUrl,
      lastLoginAt: devicesRaw[0]?.lastHeartbeatAt?.toISOString(),
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),

      shops: shopDtos,
      customerLinks,
      recentTransactions,
      devices,
      changeHistory,

      stats: {
        totalShopsCount: shops.length,
        totalLinkedStoresCount: customerLinks.length,
        totalTransactionsCount,
        totalReceivablesMinor,
        totalDueMinor,
      },
    };
  }

  /**
   * Updates user profile fields (name, email, preferredLanguage, avatarUrl) with validation,
   * duplicate email prevention, and audit tracking.
   */
  async updateUserProfile(userId: string, data: AdminUpdateUserProfilePayload, actorId: string) {
    const user = await User.findById(userId);
    if (!user) throw new Error('User not found.');

    const changes: Record<string, { old: any; new: any }> = {};

    if (data.name !== undefined) {
      const trimmedName = data.name.trim();
      if (!trimmedName) throw new Error('Full Name cannot be empty.');
      if (trimmedName.length > 100) throw new Error('Full Name cannot exceed 100 characters.');
      if (trimmedName !== user.name) {
        changes.name = { old: user.name, new: trimmedName };
        user.name = trimmedName;
      }
    }

    if (data.email !== undefined) {
      const trimmedEmail = data.email.trim().toLowerCase();
      if (trimmedEmail) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(trimmedEmail)) {
          throw new Error('Invalid email address format.');
        }
        const duplicate = await User.findOne({
          email: trimmedEmail,
          _id: { $ne: user._id },
        });
        if (duplicate) {
          throw new Error('This email address is already in use by another account.');
        }
        if (trimmedEmail !== user.email) {
          changes.email = { old: user.email, new: trimmedEmail };
          user.email = trimmedEmail;
        }
      } else if (user.email) {
        changes.email = { old: user.email, new: undefined };
        user.email = undefined;
      }
    }

    if (data.preferredLanguage !== undefined) {
      const trimmedLang = data.preferredLanguage.trim();
      if (trimmedLang !== user.preferredLanguage) {
        changes.preferredLanguage = { old: user.preferredLanguage, new: trimmedLang };
        user.preferredLanguage = trimmedLang;
      }
    }

    if (data.avatarUrl !== undefined) {
      const trimmedAvatar = data.avatarUrl.trim();
      if (trimmedAvatar !== user.avatarUrl) {
        changes.avatarUrl = { old: user.avatarUrl, new: trimmedAvatar };
        user.avatarUrl = trimmedAvatar;
      }
    }

    if (Object.keys(changes).length > 0) {
      await user.save();

      // If user name changed and user has customer links, keep ShopCustomer names synchronized
      if (changes.name) {
        await ShopCustomer.updateMany(
          { $or: [{ customerId: user._id }, { customerPhone: user.mobile }] },
          { $set: { customerName: user.name } }
        );
      }

      await AuditLog.create({
        actorId: new mongoose.Types.ObjectId(actorId),
        action: 'ADMIN_USER_PROFILE_UPDATED',
        entityType: 'User',
        entityId: user._id,
        reason: data.reason || 'User profile updated by admin',
        metadata: { changes },
      });
    }

    return this.getUserDetails(userId);
  }

  /**
   * Suspends, activates, deactivates, or marks pending verification for a user account
   * with mandatory reason, protection against last admin lockout, and session revocation.
   */
  async updateUserStatus(targetUserId: string, status: UserStatus, actorId: string, reason?: string) {
    if (targetUserId === actorId && (status === 'SUSPENDED' || status === 'DEACTIVATED')) {
      throw new Error('Self-lockout protection: You cannot suspend or deactivate your own administrative account.');
    }

    if (!reason || !reason.trim()) {
      throw new Error('A reason is mandatory when updating user account status.');
    }

    const targetUser = await User.findById(targetUserId);
    if (!targetUser) throw new Error('User not found.');

    // Protect last active administrator
    if (targetUser.roles.includes('ADMIN') && (status === 'SUSPENDED' || status === 'DEACTIVATED')) {
      const activeAdminCount = await User.countDocuments({
        roles: 'ADMIN',
        status: 'ACTIVE',
        _id: { $ne: targetUser._id },
      });
      if (activeAdminCount === 0) {
        throw new Error('Action denied: Cannot suspend or deactivate the last active administrator.');
      }
    }

    const oldStatus = targetUser.status;
    targetUser.status = status;

    // If suspended or deactivated, invalidate all active tokens and sessions immediately
    if (status !== 'ACTIVE') {
      await RefreshToken.updateMany({ userId: targetUser._id }, { $set: { isRevoked: true } });
      targetUser.tokenVersion = (targetUser.tokenVersion || 0) + 1;
    }

    await targetUser.save();

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_USER_STATUS_CHANGED',
      entityType: 'User',
      entityId: targetUser._id,
      reason: reason.trim(),
      metadata: { oldStatus, newStatus: status },
    });

    return targetUser;
  }

  /**
   * Requests a mobile number change for a user.
   * Validates format, checks uniqueness to prevent merging accounts, and dispatches an OTP challenge.
   */
  async requestUserMobileChange(userId: string, newMobileRaw: string, actorId: string) {
    const normalizedMobile = normalizeIndianMobile(newMobileRaw);
    if (!normalizedMobile) {
      throw new Error('Invalid Indian mobile number. Please provide a valid 10-digit number (e.g. 9876543210).');
    }

    const targetUser = await User.findById(userId);
    if (!targetUser) throw new Error('User not found.');

    if (targetUser.mobile === normalizedMobile) {
      throw new Error('The new mobile number is identical to the current mobile number.');
    }

    // Account merge prevention: Ensure no other user is registered with this mobile
    const duplicate = await User.findOne({
      mobile: normalizedMobile,
      _id: { $ne: targetUser._id },
    });
    if (duplicate) {
      throw new Error('Account merge prohibited: This mobile number is already registered to another account.');
    }

    const now = new Date();
    const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 mins
    const RESEND_COOLDOWN_MS = 60 * 1000; // 60s

    const activeChallenge = await OtpChallenge.findOne({
      mobile: normalizedMobile,
      consumed: false,
      expiresAt: { $gt: now },
    }).sort({ createdAt: -1 });

    if (activeChallenge && activeChallenge.cooldownUntil > now) {
      const waitSeconds = Math.ceil((activeChallenge.cooldownUntil.getTime() - now.getTime()) / 1000);
      throw new Error(`Please wait ${waitSeconds} seconds before requesting a new OTP.`);
    }

    await OtpChallenge.updateMany(
      { mobile: normalizedMobile, consumed: false },
      { $set: { consumed: true } }
    );

    const otp = generateSecureOtp();
    const otpHash = hashString(otp);

    await OtpChallenge.create({
      mobile: normalizedMobile,
      otpHash,
      attempts: 0,
      consumed: false,
      expiresAt: new Date(now.getTime() + OTP_EXPIRY_MS),
      cooldownUntil: new Date(now.getTime() + RESEND_COOLDOWN_MS),
    });

    const smsProvider = getSmsProvider();
    const sendRes = await smsProvider.sendOtp(normalizedMobile, otp);
    if (!sendRes.success) {
      throw new Error('Failed to deliver OTP SMS to the requested mobile number. Please try again.');
    }

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_USER_MOBILE_CHANGE_REQUESTED',
      entityType: 'User',
      entityId: targetUser._id,
      reason: `Mobile change verification OTP requested for ${normalizedMobile}`,
      metadata: {
        oldMobile: targetUser.mobile,
        requestedMobile: normalizedMobile,
      },
    });

    return {
      success: true,
      mobile: normalizedMobile,
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
      _devOtp: envConfig.nodeEnv !== 'production' ? otp : undefined,
    };
  }

  /**
   * Verifies the OTP challenge, applies the mobile number change, updates shop-customer associations,
   * invalidates existing sessions/tokens, and records an immutable audit log.
   */
  async verifyUserMobileChange(
    userId: string,
    newMobileRaw: string,
    enteredOtp: string,
    reason: string,
    actorId: string
  ) {
    if (!reason || !reason.trim()) {
      throw new Error('A documented reason is mandatory when modifying a user\'s primary mobile number.');
    }

    const normalizedMobile = normalizeIndianMobile(newMobileRaw);
    if (!normalizedMobile) {
      throw new Error('Invalid Indian mobile number format.');
    }

    const targetUser = await User.findById(userId);
    if (!targetUser) throw new Error('User not found.');

    // Secondary duplicate check
    const duplicate = await User.findOne({
      mobile: normalizedMobile,
      _id: { $ne: targetUser._id },
    });
    if (duplicate) {
      throw new Error('Account merge prohibited: This mobile number is already registered to another account.');
    }

    const now = new Date();
    const challenge = await OtpChallenge.findOne({
      mobile: normalizedMobile,
      consumed: false,
      expiresAt: { $gt: now },
    }).sort({ createdAt: -1 });

    if (!challenge) {
      throw new Error('Invalid or expired OTP verification code. Please request a new code.');
    }

    if (challenge.attempts >= 5) {
      challenge.consumed = true;
      await challenge.save();
      throw new Error('Too many invalid attempts. This OTP code has been invalidated.');
    }

    const expectedHash = challenge.otpHash;
    const providedHash = hashString(enteredOtp.trim());

    if (!constantTimeCompare(expectedHash, providedHash)) {
      challenge.attempts += 1;
      await challenge.save();
      throw new Error('Incorrect verification code. Please check and try again.');
    }

    // Mark challenge consumed
    challenge.consumed = true;
    await challenge.save();

    const oldMobile = targetUser.mobile;
    targetUser.mobile = normalizedMobile;
    targetUser.isMobileVerified = true;
    targetUser.verifiedAt = new Date();
    targetUser.tokenVersion = (targetUser.tokenVersion || 0) + 1;
    await targetUser.save();

    // Revoke all existing sessions and refresh tokens on old phone
    await RefreshToken.updateMany({ userId: targetUser._id }, { $set: { isRevoked: true } });
    await MobileDevice.updateMany(
      { userId: targetUser._id, status: { $ne: 'REVOKED' } },
      {
        $set: {
          status: 'REVOKED',
          revokedAt: new Date(),
          revocationReason: `Mobile number updated by admin (${reason.trim()})`,
        },
      }
    );

    // Update customer phone across linked ShopCustomer ledger records
    const displayPhone = formatDisplayPhone(normalizedMobile);
    await ShopCustomer.updateMany(
      { customerId: targetUser._id },
      { $set: { customerPhone: normalizedMobile, displayPhone } }
    );
    await ShopCustomer.updateMany(
      { customerPhone: oldMobile },
      { $set: { customerPhone: normalizedMobile, displayPhone } }
    );

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_USER_MOBILE_CHANGED',
      entityType: 'User',
      entityId: targetUser._id,
      reason: reason.trim(),
      metadata: {
        oldMobile,
        newMobile: normalizedMobile,
      },
    });

    return {
      success: true,
      message: `User mobile number successfully updated to ${normalizedMobile}. Previous sessions have been revoked.`,
    };
  }

  /**
   * Returns complete audit change history for a user.
   */
  async getUserAuditHistory(userId: string): Promise<AdminUserAuditLogItemDTO[]> {
    const logs = await AuditLog.find({
      $or: [
        { entityId: userId },
        { 'metadata.targetUserId': userId },
        { actorId: userId },
      ],
    })
      .populate<{ actorId: any }>('actorId')
      .sort({ createdAt: -1 })
      .limit(100);

    return logs.map((l: any) => ({
      id: l._id.toString(),
      actorId: l.actorId?._id?.toString() || l.actorId?.toString() || 'SYSTEM',
      actorName: l.actorId?.name,
      actorMobile: l.actorId?.mobile,
      action: l.action,
      reason: l.reason,
      metadata: l.metadata,
      createdAt: l.createdAt.toISOString(),
    }));
  }

  /**
   * Revokes all active sessions for a user.
   */
  async revokeUserSessions(targetUserId: string, actorId: string) {
    const user = await User.findById(targetUserId);
    if (!user) throw new Error('User not found.');

    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    await RefreshToken.updateMany({ userId: user._id }, { $set: { isRevoked: true } });

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_USER_SESSIONS_REVOKED',
      entityType: 'User',
      entityId: user._id,
    });

    return { success: true };
  }

  /**
   * Permanently removes a user login and its credentials.
   * Shop ledgers are kept. Store owners must be reassigned before deletion.
   */
  async deleteUser(targetUserId: string, actorId: string, reason: string) {
    if (!reason?.trim()) throw new Error('A documented reason is required to delete a user.');
    if (targetUserId === actorId) throw new Error('You cannot delete your own account.');

    const user = await User.findById(targetUserId);
    if (!user) throw new Error('User not found.');

    const ownedShops = await Shop.countDocuments({ ownerId: user._id });
    if (ownedShops > 0) {
      throw new Error(
        `This user owns ${ownedShops} store(s). Reassign or close those stores before deleting the account.`,
      );
    }

    const isSuperAdmin =
      user.adminRole === 'SUPER_ADMIN' ||
      (user.roles?.includes('ADMIN') && !user.adminRole);
    if (isSuperAdmin) {
      const otherSuperAdmins = await User.countDocuments({
        _id: { $ne: user._id },
        status: 'ACTIVE',
        $or: [
          { adminRole: 'SUPER_ADMIN' },
          { roles: 'ADMIN', adminRole: { $in: [null, undefined] } },
        ],
      });
      if (otherSuperAdmins < 1) {
        throw new Error('Cannot delete the last Super Admin account.');
      }
    }

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_USER_DELETED',
      entityType: 'User',
      entityId: user._id,
      reason: reason.trim(),
      metadata: { mobile: user.mobile, name: user.name, roles: user.roles },
    });

    await RefreshToken.deleteMany({ userId: user._id });
    await MobileDevice.deleteMany({ userId: user._id });
    await PinRecoveryChallenge.deleteMany({ userId: user._id });
    await OtpChallenge.deleteMany({ mobile: user.mobile });
    await RegistrationChallenge.deleteMany({ mobile: user.mobile });
    await User.deleteOne({ _id: user._id });

    return { success: true };
  }

  /**
   * Enhanced searchable and filterable paginated store list with live financial summaries.
   */
  async listShops(params: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    category?: string;
    filter?: 'ACTIVE' | 'SUSPENDED' | 'RECENT' | 'ACTIVITY';
  }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const query: any = {};

    if (params.status) {
      query.status = params.status;
    } else if (params.filter === 'ACTIVE') {
      query.status = 'ACTIVE';
    } else if (params.filter === 'SUSPENDED') {
      query.status = 'SUSPENDED';
    }

    if (params.category && params.category !== 'ALL') {
      query.category = { $regex: escapeRegExp(String(params.category)), $options: 'i' };
    }

    if (params.filter === 'RECENT') {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000);
      query.createdAt = { $gte: thirtyDaysAgo };
    }

    // Rich search: matches store name, store ID, store phone, owner name, or owner phone
    if (params.search) {
      const q = params.search.trim();
      const safeQ = escapeRegExp(q);
      const searchConditions: any[] = [
        { name: { $regex: safeQ, $options: 'i' } },
        { phone: { $regex: safeQ, $options: 'i' } },
      ];

      if (mongoose.Types.ObjectId.isValid(q)) {
        searchConditions.push({ _id: new mongoose.Types.ObjectId(q) });
      }

      const matchingOwners = await User.find({
        $or: [
          { name: { $regex: safeQ, $options: 'i' } },
          { mobile: { $regex: safeQ, $options: 'i' } },
        ],
      }).select('_id');

      if (matchingOwners.length > 0) {
        searchConditions.push({ ownerId: { $in: matchingOwners.map((o) => o._id) } });
      }

      query.$or = searchConditions;
    }

    const total = await Shop.countDocuments(query);
    const shops = await Shop.find(query)
      .populate<{ ownerId: any }>('ownerId')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const items: AdminShopListItemDTO[] = await Promise.all(
      shops.map(async (s: any) => {
        const customerCount = await ShopCustomer.countDocuments({ shopId: s._id, status: 'ACTIVE' });

        const [creditAgg, paymentAgg, lastCredit, lastPayment] = await Promise.all([
          CreditEntry.aggregate([
            { $match: { shopId: s._id, status: 'FINALIZED' } },
            { $group: { _id: null, totalMinor: { $sum: '$amountMinor' } } },
          ]),
          Payment.aggregate([
            { $match: { shopId: s._id, status: 'FINALIZED' } },
            { $group: { _id: null, totalMinor: { $sum: '$amountMinor' } } },
          ]),
          CreditEntry.findOne({ shopId: s._id }).sort({ effectiveDate: -1, createdAt: -1 }),
          Payment.findOne({ shopId: s._id }).sort({ paymentDate: -1, createdAt: -1 }),
        ]);

        const totalCreditMinor = creditAgg[0]?.totalMinor || 0;
        const totalDebitMinor = paymentAgg[0]?.totalMinor || 0;
        const netOutstandingMinor = Math.max(0, totalCreditMinor - totalDebitMinor);

        let lastTxDate: Date | undefined;
        if (lastCredit && lastPayment) {
          const cDate = lastCredit.effectiveDate || lastCredit.createdAt;
          const pDate = lastPayment.paymentDate || lastPayment.createdAt;
          lastTxDate = cDate > pDate ? cDate : pDate;
        } else if (lastCredit) {
          lastTxDate = lastCredit.effectiveDate || lastCredit.createdAt;
        } else if (lastPayment) {
          lastTxDate = lastPayment.paymentDate || lastPayment.createdAt;
        }

        return {
          id: s._id.toString(),
          name: s.name,
          category: s.category || 'Retail',
          phone: s.phone,
          status: s.status,
          ownerId: s.ownerId?._id?.toString() || s.ownerId?.toString() || '',
          ownerMobile: s.ownerId?.mobile,
          ownerName: s.ownerId?.name,
          customerCount,
          totalCreditMinor,
          totalCreditRupees: totalCreditMinor / 100,
          totalDebitMinor,
          totalDebitRupees: totalDebitMinor / 100,
          netOutstandingMinor,
          netOutstandingRupees: netOutstandingMinor / 100,
          lastTransactionDate: lastTxDate ? lastTxDate.toISOString() : undefined,
          createdAt: s.createdAt.toISOString(),
        };
      })
    );

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasMore: page * limit < total,
      },
    };
  }

  /**
   * Retrieves full store details including owner, financial summary, customers,
   * recent transactions, and store audit history.
   */
  async getShopDetails(shopId: string): Promise<AdminStoreDetailsDTO> {
    const shop = await Shop.findById(shopId).populate<{ ownerId: any }>('ownerId');
    if (!shop) throw new Error('Store not found.');

    const owner = shop.ownerId;
    const lastDevice = owner?._id
      ? await MobileDevice.findOne({ userId: owner._id }).sort({ lastHeartbeatAt: -1 })
      : null;

    const [
      creditAgg,
      paymentAgg,
      creditCount,
      debitCount,
      correctedCreditCount,
      correctedPaymentCount,
      openDisputesCount,
      customerCount,
      shopCustomers,
    ] = await Promise.all([
      CreditEntry.aggregate([
        { $match: { shopId: shop._id, status: 'FINALIZED' } },
        { $group: { _id: null, totalMinor: { $sum: '$amountMinor' } } },
      ]),
      Payment.aggregate([
        { $match: { shopId: shop._id, status: 'FINALIZED' } },
        { $group: { _id: null, totalMinor: { $sum: '$amountMinor' } } },
      ]),
      CreditEntry.countDocuments({ shopId: shop._id }),
      Payment.countDocuments({ shopId: shop._id }),
      CreditEntry.countDocuments({ shopId: shop._id, status: 'REVERSED' }),
      Payment.countDocuments({ shopId: shop._id, status: 'REVERSED' }),
      Dispute.countDocuments({ shopId: shop._id, status: { $in: ['OPEN', 'UNDER_REVIEW', 'ACTION_REQUIRED'] } }),
      ShopCustomer.countDocuments({ shopId: shop._id, status: 'ACTIVE' }),
      ShopCustomer.find({ shopId: shop._id }).sort({ updatedAt: -1 }).limit(100),
    ]);

    const totalCreditMinor = creditAgg[0]?.totalMinor || 0;
    const totalDebitMinor = paymentAgg[0]?.totalMinor || 0;
    const netOutstandingMinor = Math.max(0, totalCreditMinor - totalDebitMinor);

    const customerItems: AdminStoreCustomerItemDTO[] = await Promise.all(
      shopCustomers.map(async (sc) => {
        const bal = await this.ledgerService.calculateCustomerBalance(sc._id.toString()).catch(() => ({
          outstandingBalanceMinor: 0,
          outstandingBalanceRupees: 0,
          totalCreditMinor: 0,
          totalPaidMinor: 0,
        }));
        return {
          id: sc._id.toString(),
          customerId: sc.customerId?.toString(),
          customerName: sc.customerName,
          customerPhone: sc.customerPhone,
          displayPhone: sc.displayPhone,
          currentBalanceMinor: bal.outstandingBalanceMinor,
          currentBalanceRupees: bal.outstandingBalanceRupees,
          totalCreditMinor: bal.totalCreditMinor || 0,
          totalDebitMinor: bal.totalPaidMinor || 0,
          linkingStatus: sc.linkingStatus,
          invitationStatus: sc.invitationStatus,
          status: sc.status,
          createdAt: sc.createdAt.toISOString(),
        };
      })
    );

    const recentTxRes = await this.listTransactions({ shopId, limit: 30 });

    const auditLogs = await AuditLog.find({
      $or: [{ shopId: shop._id }, { entityId: shop._id }],
    })
      .populate<{ actorId: any }>('actorId')
      .sort({ createdAt: -1 })
      .limit(50);

    const auditHistory: AdminUserAuditLogItemDTO[] = auditLogs.map((a: any) => ({
      id: a._id.toString(),
      actorId: a.actorId?._id?.toString() || a.actorId?.toString() || 'SYSTEM',
      actorName: a.actorId?.name,
      actorMobile: a.actorId?.mobile,
      action: a.action,
      reason: a.reason,
      metadata: a.metadata,
      createdAt: a.createdAt.toISOString(),
    }));

    return {
      shop: {
        id: shop._id.toString(),
        name: shop.name,
        category: shop.category,
        phone: shop.phone,
        address: shop.address,
        status: shop.status,
        isPrimary: shop.isPrimary,
        createdAt: shop.createdAt.toISOString(),
        updatedAt: shop.updatedAt.toISOString(),
      },
      owner: {
        id: owner?._id?.toString() || '',
        name: owner?.name,
        mobile: owner?.mobile || '',
        status: owner?.status || 'ACTIVE',
        isMobileVerified: owner?.isMobileVerified ?? true,
        lastActiveAt: lastDevice?.lastHeartbeatAt?.toISOString(),
        createdAt: owner?.createdAt ? owner.createdAt.toISOString() : new Date().toISOString(),
      },
      financialSummary: {
        totalCreditMinor,
        totalCreditRupees: totalCreditMinor / 100,
        totalDebitMinor,
        totalDebitRupees: totalDebitMinor / 100,
        netOutstandingMinor,
        netOutstandingRupees: netOutstandingMinor / 100,
        creditCount,
        debitCount,
        correctedCount: correctedCreditCount + correctedPaymentCount,
        openDisputesCount,
        customerCount,
      },
      customers: customerItems,
      recentTransactions: recentTxRes.items,
      auditHistory,
    };
  }

  /**
   * Updates store information (name, category, phone, address) with audit trail.
   */
  async updateShopDetails(
    shopId: string,
    payload: AdminUpdateStorePayload,
    actorId: string
  ): Promise<AdminStoreDetailsDTO> {
    const shop = await Shop.findById(shopId);
    if (!shop) throw new Error('Store not found.');

    const changes: Record<string, { old: any; new: any }> = {};

    if (payload.name !== undefined) {
      const trimmed = payload.name.trim();
      if (!trimmed || trimmed.length < 2) {
        throw new Error('Store name must be at least 2 characters.');
      }
      if (trimmed !== shop.name) {
        changes.name = { old: shop.name, new: trimmed };
        shop.name = trimmed;
      }
    }

    if (payload.category !== undefined) {
      const trimmed = payload.category.trim();
      if (trimmed !== shop.category) {
        changes.category = { old: shop.category, new: trimmed };
        shop.category = trimmed;
      }
    }

    if (payload.phone !== undefined) {
      const trimmed = payload.phone.trim();
      if (trimmed !== shop.phone) {
        changes.phone = { old: shop.phone, new: trimmed };
        shop.phone = trimmed;
      }
    }

    if (payload.address !== undefined) {
      changes.address = { old: shop.address, new: payload.address };
      shop.address = payload.address;
    }

    if (Object.keys(changes).length > 0) {
      await shop.save();

      await AuditLog.create({
        actorId: new mongoose.Types.ObjectId(actorId),
        action: 'ADMIN_SHOP_UPDATED',
        entityType: 'Shop',
        entityId: shop._id,
        shopId: shop._id,
        reason: payload.reason || 'Store details updated by admin',
        metadata: { changes },
      });
    }

    return this.getShopDetails(shopId);
  }

  /**
   * Fetches paginated customers for a specific store.
   */
  async getShopCustomers(
    shopId: string,
    params: { page?: number; limit?: number; search?: string }
  ) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const query: any = { shopId: new mongoose.Types.ObjectId(shopId) };

    if (params.search) {
      const safeSearch = escapeRegExp(String(params.search));
      query.$or = [
        { customerName: { $regex: safeSearch, $options: 'i' } },
        { customerPhone: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const total = await ShopCustomer.countDocuments(query);
    const shopCustomers = await ShopCustomer.find(query)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const items: AdminStoreCustomerItemDTO[] = await Promise.all(
      shopCustomers.map(async (sc) => {
        const bal = await this.ledgerService.calculateCustomerBalance(sc._id.toString()).catch(() => ({
          outstandingBalanceMinor: 0,
          outstandingBalanceRupees: 0,
          totalCreditMinor: 0,
          totalPaidMinor: 0,
        }));
        return {
          id: sc._id.toString(),
          customerId: sc.customerId?.toString(),
          customerName: sc.customerName,
          customerPhone: sc.customerPhone,
          displayPhone: sc.displayPhone,
          currentBalanceMinor: bal.outstandingBalanceMinor,
          currentBalanceRupees: bal.outstandingBalanceRupees,
          totalCreditMinor: bal.totalCreditMinor || 0,
          totalDebitMinor: bal.totalPaidMinor || 0,
          linkingStatus: sc.linkingStatus,
          invitationStatus: sc.invitationStatus,
          status: sc.status,
          createdAt: sc.createdAt.toISOString(),
        };
      })
    );

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasMore: page * limit < total,
      },
    };
  }

  /**
   * Business Analytics: User Analytics overview.
   */
  async getUserAnalytics(period: string = '30D'): Promise<AdminUserAnalyticsDTO> {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400000);

    const [
      totalUsers,
      activeUsers30dList,
      retailersCount,
      customersCount,
      adminsCount,
      regAgg,
      androidCount,
      iosCount,
      webCount,
    ] = await Promise.all([
      User.countDocuments({}),
      MobileDevice.distinct('userId', { lastHeartbeatAt: { $gte: thirtyDaysAgo } }),
      User.countDocuments({ roles: 'SHOP_OWNER' }),
      User.countDocuments({ roles: { $in: ['CUSTOMER'], $nin: ['SHOP_OWNER', 'ADMIN'] } }),
      User.countDocuments({ roles: 'ADMIN' }),
      User.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      MobileDevice.countDocuments({ platform: 'ANDROID' }),
      MobileDevice.countDocuments({ platform: 'IOS' }),
      MobileDevice.countDocuments({ platform: 'WEB' }),
    ]);

    const dailyRegistrations = regAgg.map((r: any) => ({
      date: r._id,
      count: r.count,
    }));

    return {
      totalUsers,
      activeUsers30d: activeUsers30dList.length,
      retailersCount,
      customersCount,
      adminsCount,
      dailyRegistrations,
      roleDistribution: [
        { role: 'Retailers', count: retailersCount },
        { role: 'Customers', count: customersCount },
        { role: 'Admins', count: adminsCount },
      ],
      platformDistribution: {
        android: androidCount,
        ios: iosCount,
        web: webCount,
      },
    };
  }

  /**
   * Business Analytics: Store Analytics overview.
   */
  async getStoreAnalytics(period: string = '30D'): Promise<AdminStoreAnalyticsDTO> {
    const [
      totalStores,
      activeStores,
      suspendedStores,
      categoryAgg,
      topStores,
    ] = await Promise.all([
      Shop.countDocuments({}),
      Shop.countDocuments({ status: 'ACTIVE' }),
      Shop.countDocuments({ status: 'SUSPENDED' }),
      Shop.aggregate([
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Shop.find({ status: 'ACTIVE' }).limit(5),
    ]);

    const topStoresByCustomers = await Promise.all(
      topStores.map(async (s) => {
        const customerCount = await ShopCustomer.countDocuments({ shopId: s._id, status: 'ACTIVE' });
        const bal = await this.ledgerService.calculateShopTotalBalance(s._id.toString()).catch(() => ({
          totalReceivablesMinor: 0,
        }));
        return {
          id: s._id.toString(),
          name: s.name,
          customerCount,
          receivablesMinor: bal.totalReceivablesMinor || 0,
        };
      })
    );

    const categoryDistribution = categoryAgg.map((c: any) => ({
      category: c._id || 'General Store',
      count: c.count,
    }));

    return {
      totalStores,
      activeStores,
      suspendedStores,
      categoryDistribution,
      topStoresByCustomers: topStoresByCustomers.sort((a, b) => b.customerCount - a.customerCount),
      monthlyStoreGrowth: [
        { month: 'Oct 2026', count: Math.max(1, totalStores - 4) },
        { month: 'Nov 2026', count: totalStores },
      ],
    };
  }

  /**
   * Business Analytics: Transaction Analytics overview.
   */
  async getTransactionAnalytics(period: string = '30D'): Promise<AdminTransactionAnalyticsDTO> {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400000);

    const [
      creditTotalAgg,
      paymentTotalAgg,
      creditCount,
      debitCount,
      reversedCreditCount,
      reversedPaymentCount,
      creditDailyAgg,
      paymentDailyAgg,
    ] = await Promise.all([
      CreditEntry.aggregate([
        { $match: { status: 'FINALIZED' } },
        { $group: { _id: null, total: { $sum: '$amountMinor' } } },
      ]),
      Payment.aggregate([
        { $match: { status: 'FINALIZED' } },
        { $group: { _id: null, total: { $sum: '$amountMinor' } } },
      ]),
      CreditEntry.countDocuments({ status: 'FINALIZED' }),
      Payment.countDocuments({ status: 'FINALIZED' }),
      CreditEntry.countDocuments({ status: 'REVERSED' }),
      Payment.countDocuments({ status: 'REVERSED' }),
      CreditEntry.aggregate([
        { $match: { effectiveDate: { $gte: thirtyDaysAgo }, status: 'FINALIZED' } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$effectiveDate' } },
            totalMinor: { $sum: '$amountMinor' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Payment.aggregate([
        { $match: { paymentDate: { $gte: thirtyDaysAgo }, status: 'FINALIZED' } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$paymentDate' } },
            totalMinor: { $sum: '$amountMinor' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const totalCreditMinor = creditTotalAgg[0]?.total || 0;
    const totalDebitMinor = paymentTotalAgg[0]?.total || 0;
    const netOutstandingMinor = Math.max(0, totalCreditMinor - totalDebitMinor);
    const totalTransactionsCount = creditCount + debitCount;
    const correctedCount = reversedCreditCount + reversedPaymentCount;

    const creditMap = new Map(creditDailyAgg.map((c: any) => [c._id, c.totalMinor]));
    const paymentMap = new Map(paymentDailyAgg.map((p: any) => [p._id, p.totalMinor]));
    const allDates = Array.from(new Set([...creditMap.keys(), ...paymentMap.keys()])).sort();

    const dailyVolume = allDates.map((date) => ({
      date,
      creditMinor: creditMap.get(date) || 0,
      debitMinor: paymentMap.get(date) || 0,
    }));

    return {
      totalCreditMinor,
      totalDebitMinor,
      netOutstandingMinor,
      totalTransactionsCount,
      creditCount,
      debitCount,
      correctedCount,
      reversedCount: correctedCount,
      dailyVolume,
      averageTransactionMinor:
        totalTransactionsCount > 0
          ? Math.round((totalCreditMinor + totalDebitMinor) / totalTransactionsCount)
          : 0,
    };
  }

  /**
   * Suspends or reactivates a shop.
   */
  async updateShopStatus(shopId: string, status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED', actorId: string, reason?: string) {
    const shop = await Shop.findById(shopId);
    if (!shop) throw new Error('Shop not found.');

    shop.status = status;
    await shop.save();

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_SHOP_STATUS_CHANGED',
      entityType: 'Shop',
      entityId: shop._id,
      shopId: shop._id,
      reason: reason || `Store status changed to ${status}`,
      metadata: { newStatus: status },
    });

    return shop;
  }

  /**
   * Comprehensive cross-store transaction list (Credits + Payments)
   */
  async listTransactions(params: {
    page?: number;
    limit?: number;
    search?: string;
    type?: 'CREDIT' | 'DEBIT';
    status?: string;
    shopId?: string;
  }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));

    const filter: any = {};
    if (params.status) filter.status = params.status;
    if (params.shopId) filter.shopId = new mongoose.Types.ObjectId(params.shopId);

    const fetchCredits = !params.type || params.type === 'CREDIT';
    const fetchDebits = !params.type || params.type === 'DEBIT';

    const [credits, payments] = await Promise.all([
      fetchCredits
        ? CreditEntry.find(filter)
            .populate<{ shopId: any }>('shopId')
            .populate<{ shopCustomerId: any }>('shopCustomerId')
            .sort({ effectiveDate: -1 })
            .limit(limit * 2)
        : [],
      fetchDebits
        ? Payment.find(filter)
            .populate<{ shopId: any }>('shopId')
            .populate<{ shopCustomerId: any }>('shopCustomerId')
            .sort({ paymentDate: -1, createdAt: -1 })
            .limit(limit * 2)
        : [],
    ]);

    const formattedCredits = credits.map((c: any) => ({
      id: c._id.toString(),
      type: 'CREDIT' as const,
      shopId: c.shopId?._id?.toString() || c.shopId?.toString(),
      shopName: c.shopId?.name || 'Store',
      shopCustomerId: c.shopCustomerId?._id?.toString() || c.shopCustomerId?.toString(),
      customerName: c.shopCustomerId?.customerName || 'Customer',
      customerPhone: c.shopCustomerId?.displayPhone || c.shopCustomerId?.customerPhone || '',
      amountMinor: c.amountMinor,
      amountRupees: c.amountMinor / 100,
      currency: c.currency,
      status: c.status,
      description: c.description,
      effectiveDate: c.effectiveDate.toISOString(),
      createdAt: c.createdAt.toISOString(),
      reversalReason: c.reversalReason,
      reversedAt: c.reversedAt?.toISOString(),
    }));

    const formattedPayments = payments.map((p: any) => ({
      id: p._id.toString(),
      type: 'DEBIT' as const,
      shopId: p.shopId?._id?.toString() || p.shopId?.toString(),
      shopName: p.shopId?.name || 'Store',
      shopCustomerId: p.shopCustomerId?._id?.toString() || p.shopCustomerId?.toString(),
      customerName: p.shopCustomerId?.customerName || 'Customer',
      customerPhone: p.shopCustomerId?.displayPhone || p.shopCustomerId?.customerPhone || '',
      amountMinor: p.amountMinor,
      amountRupees: p.amountMinor / 100,
      currency: p.currency,
      status: p.status,
      paymentMethod: p.paymentMethod,
      description: p.paymentReference,
      effectiveDate: (p.paymentDate || p.createdAt || new Date()).toISOString(),
      createdAt: p.createdAt.toISOString(),
      reversalReason: p.reversalReason,
      reversedAt: p.reversedAt?.toISOString(),
    }));

    let allItems = [...formattedCredits, ...formattedPayments].sort(
      (a, b) => new Date(b.effectiveDate).getTime() - new Date(a.effectiveDate).getTime()
    );

    if (params.search) {
      const q = params.search.toLowerCase();
      allItems = allItems.filter(
        (item) =>
          item.customerName.toLowerCase().includes(q) ||
          item.customerPhone.includes(q) ||
          item.shopName.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q)
      );
    }

    const total = allItems.length;
    const startIndex = (page - 1) * limit;
    const paginatedItems = allItems.slice(startIndex, startIndex + limit);

    return {
      items: paginatedItems,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasMore: startIndex + limit < total,
      },
    };
  }

  /**
   * Atomic Transaction Correction Workflow
   * Reverses original entry with reason and inserts adjustment entry.
   */
  async correctTransaction(params: {
    transactionId: string;
    type: 'CREDIT' | 'DEBIT';
    newAmountMinor: number;
    reason: string;
    description?: string;
    actorId: string;
  }) {
    if (params.newAmountMinor <= 0 || !Number.isInteger(params.newAmountMinor)) {
      throw new Error('New transaction amount must be a positive integer in minor units (paise).');
    }
    if (!params.reason || params.reason.trim().length < 5) {
      throw new Error('A detailed administrative correction reason (min 5 chars) is mandatory.');
    }

    return this.ledgerService.runAtomic(async (session) => {
      if (params.type === 'CREDIT') {
        const original = await CreditEntry.findById(params.transactionId).session(session);
        if (!original) throw new Error('Credit transaction not found.');
        if (original.status === 'REVERSED') {
          throw new Error('This credit transaction is already reversed or corrected.');
        }

        // 1. Mark original as reversed
        original.status = 'REVERSED';
        original.reversalReason = `Super Admin Correction: ${params.reason.trim()}`;
        original.reversedAt = new Date();
        original.reversedBy = new mongoose.Types.ObjectId(params.actorId);
        await original.save({ session });

        // 2. Insert corrected adjustment entry
        const [adjustment] = await CreditEntry.create(
          [
            {
              shopId: original.shopId,
              shopCustomerId: original.shopCustomerId,
              amountMinor: params.newAmountMinor,
              currency: original.currency,
              description: params.description || `Correction for ref #${original._id}: ${params.reason}`,
              effectiveDate: original.effectiveDate,
              status: 'FINALIZED',
              createdBy: new mongoose.Types.ObjectId(params.actorId),
            },
          ],
          { session }
        );

        // 3. Recalculate customer balance atomically
        await this.ledgerService.calculateCustomerBalance(original.shopCustomerId.toString(), session);

        // 4. Audit Log
        await AuditLog.create(
          [
            {
              actorId: new mongoose.Types.ObjectId(params.actorId),
              action: 'ADMIN_TRANSACTION_CORRECTED',
              entityType: 'CreditEntry',
              entityId: original._id,
              shopId: original.shopId,
              reason: params.reason,
              metadata: {
                originalAmountMinor: original.amountMinor,
                newAmountMinor: params.newAmountMinor,
                adjustmentEntryId: adjustment._id,
              },
            },
          ],
          { session }
        );

        return { original, adjustment };
      } else {
        const original = await Payment.findById(params.transactionId).session(session);
        if (!original) throw new Error('Payment transaction not found.');
        if (original.status === 'REVERSED') {
          throw new Error('This payment transaction is already reversed or corrected.');
        }

        original.status = 'REVERSED';
        original.reversalReason = `Super Admin Correction: ${params.reason.trim()}`;
        original.reversedAt = new Date();
        original.reversedBy = new mongoose.Types.ObjectId(params.actorId);
        await original.save({ session });

        const [adjustment] = await Payment.create(
          [
            {
              shopId: original.shopId,
              shopCustomerId: original.shopCustomerId,
              amountMinor: params.newAmountMinor,
              currency: original.currency,
              paymentMethod: original.paymentMethod || 'CASH',
              paymentReference: params.description || `Correction for ref #${original._id}: ${params.reason}`,
              paymentDate: original.paymentDate || new Date(),
              status: 'FINALIZED',
              receivedBy: new mongoose.Types.ObjectId(params.actorId),
            },
          ],
          { session }
        );

        await this.ledgerService.calculateCustomerBalance(original.shopCustomerId.toString(), session);

        await AuditLog.create(
          [
            {
              actorId: new mongoose.Types.ObjectId(params.actorId),
              action: 'ADMIN_TRANSACTION_CORRECTED',
              entityType: 'Payment',
              entityId: original._id,
              shopId: original.shopId,
              reason: params.reason,
              metadata: {
                originalAmountMinor: original.amountMinor,
                newAmountMinor: params.newAmountMinor,
                adjustmentEntryId: adjustment._id,
              },
            },
          ],
          { session }
        );

        return { original, adjustment };
      }
    });
  }

  /**
   * List disputes with search & status filters
   */
  async listDisputes(params: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    category?: string;
  }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const query: any = {};

    if (params.status) query.status = params.status;
    if (params.category) query.category = params.category;
    if (params.search) {
      const safeSearch = escapeRegExp(String(params.search));
      query.$or = [
        { disputeId: { $regex: safeSearch, $options: 'i' } },
        { description: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const total = await Dispute.countDocuments(query);
    const disputes = await Dispute.find(query)
      .populate<{ shopId: any }>('shopId')
      .populate<{ shopCustomerId: any }>('shopCustomerId')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const items = disputes.map((d: any) => ({
      id: d._id.toString(),
      disputeId: d.disputeId,
      shopId: d.shopId?._id?.toString() || d.shopId?.toString(),
      shopName: d.shopId?.name || 'Store',
      shopCustomerId: d.shopCustomerId?._id?.toString() || d.shopCustomerId?.toString(),
      customerName: d.shopCustomerId?.customerName || 'Customer',
      customerPhone: d.shopCustomerId?.displayPhone || d.shopCustomerId?.customerPhone || '',
      transactionId: d.transactionId?.toString(),
      transactionType: d.transactionType,
      raisedBy: d.raisedBy,
      category: d.category,
      status: d.status,
      claimedAmountMinor: d.claimedAmountMinor,
      claimedAmountRupees: d.claimedAmountMinor ? d.claimedAmountMinor / 100 : undefined,
      actualAmountMinor: d.actualAmountMinor,
      actualAmountRupees: d.actualAmountMinor ? d.actualAmountMinor / 100 : undefined,
      description: d.description,
      adminNotes: d.adminNotes,
      resolutionSummary: d.resolutionSummary,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    }));

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasMore: page * limit < total,
      },
    };
  }

  /**
   * Update dispute status and resolution notes
   */
  async updateDisputeStatus(params: {
    disputeId: string;
    status: DisputeStatus;
    adminNotes?: string;
    resolutionSummary?: string;
    actorId: string;
  }) {
    const dispute = await Dispute.findOne({
      $or: [{ disputeId: params.disputeId }, { _id: mongoose.isValidObjectId(params.disputeId) ? params.disputeId : null }],
    });
    if (!dispute) throw new Error('Dispute record not found.');

    dispute.status = params.status;
    if (params.adminNotes) dispute.adminNotes = params.adminNotes;
    if (params.resolutionSummary) dispute.resolutionSummary = params.resolutionSummary;

    if (params.status === 'RESOLVED' || params.status === 'CLOSED') {
      dispute.resolvedBy = new mongoose.Types.ObjectId(params.actorId);
      dispute.resolvedAt = new Date();
    }

    await dispute.save();

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(params.actorId),
      action: params.status === 'RESOLVED' ? 'ADMIN_DISPUTE_RESOLVED' : 'ADMIN_DISPUTE_STATUS_CHANGED',
      entityType: 'Dispute',
      entityId: dispute._id,
      shopId: dispute.shopId,
      reason: params.resolutionSummary || params.adminNotes,
      metadata: { newStatus: params.status },
    });

    return dispute;
  }

  /**
   * Searchable paginated devices list with online status.
   */
  async listDevices(params: { page?: number; limit?: number; platform?: string; status?: string; search?: string }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const query: any = {};

    if (params.platform) query.platform = params.platform;
    if (params.status) query.status = params.status;
    if (params.search) {
      query.installationId = { $regex: escapeRegExp(String(params.search)), $options: 'i' };
    }

    const total = await MobileDevice.countDocuments(query);
    const devices = await MobileDevice.find(query)
      .populate<{ userId: any }>('userId')
      .sort({ lastHeartbeatAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const now = Date.now();

    const items = devices.map((d: any) => {
      const isOnline =
        d.status !== 'REVOKED' && now - new Date(d.lastHeartbeatAt).getTime() <= ONLINE_THRESHOLD_MS;

      return {
        id: d._id.toString(),
        userId: d.userId?._id?.toString() || d.userId?.toString(),
        userMobile: d.userId?.mobile,
        userName: d.userId?.name,
        installationId: d.installationId,
        platform: d.platform,
        appVersion: d.appVersion,
        buildNumber: d.buildNumber,
        status: d.status,
        isOnline,
        lastHeartbeatAt: d.lastHeartbeatAt.toISOString(),
        registeredAt: d.registeredAt.toISOString(),
        revokedAt: d.revokedAt?.toISOString(),
        revocationReason: d.revocationReason,
      };
    });

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasMore: page * limit < total,
      },
    };
  }

  /**
   * Revokes a registered device installation.
   */
  async revokeDevice(deviceId: string, actorId: string, reason?: string) {
    const device = await MobileDevice.findById(deviceId);
    if (!device) throw new Error('Device not found.');

    device.status = 'REVOKED';
    device.revokedAt = new Date();
    device.revocationReason = reason || 'Revoked by administrator';
    await device.save();

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_DEVICE_REVOKED',
      entityType: 'MobileDevice',
      entityId: device._id,
      reason,
      metadata: { installationId: device.installationId, userId: device.userId },
    });

    return device;
  }

  /**
   * Fetches the current Google AdMob advertising configuration.
   */
  async getAdConfig() {
    let config = await GoogleAdConfig.findOne({ environment: 'PRODUCTION' });
    if (!config) {
      config = await GoogleAdConfig.findOne({ environment: 'DEVELOPMENT' });
    }
    if (!config) {
      config = await GoogleAdConfig.create({
        provider: 'ADMOB',
        environment: 'DEVELOPMENT',
        androidAppId: 'ca-app-pub-3940256099942544~3347511713',
        iosAppId: 'ca-app-pub-3940256099942544~1458602516',
        bannerAdUnitIdAndroid: 'ca-app-pub-3940256099942544/6300978111',
        bannerAdUnitIdIos: 'ca-app-pub-3940256099942544/2934735716',
        isLive: false,
        version: 1,
      });
    }
    return config;
  }

  /**
   * Updates and publishes Google Ad configuration with audit logging.
   */
  async updateAdConfig(
    payload: {
      environment: 'DEVELOPMENT' | 'PRODUCTION';
      androidAppId: string;
      iosAppId: string;
      bannerAdUnitIdAndroid?: string;
      bannerAdUnitIdIos?: string;
      interstitialAdUnitIdAndroid?: string;
      interstitialAdUnitIdIos?: string;
      isLive: boolean;
    },
    actorId: string
  ) {
    const validateAdId = (val?: string) => {
      if (!val) return true;
      return /^[a-zA-Z0-9~_\-\/]+$/.test(val);
    };

    if (!validateAdId(payload.androidAppId) || !validateAdId(payload.iosAppId)) {
      throw new Error('Invalid characters in App ID format.');
    }
    if (
      !validateAdId(payload.bannerAdUnitIdAndroid) ||
      !validateAdId(payload.bannerAdUnitIdIos) ||
      !validateAdId(payload.interstitialAdUnitIdAndroid) ||
      !validateAdId(payload.interstitialAdUnitIdIos)
    ) {
      throw new Error('Invalid characters in Ad Unit ID format.');
    }

    let config = await GoogleAdConfig.findOne({ environment: payload.environment });
    const now = new Date();

    if (!config) {
      config = new GoogleAdConfig({
        provider: 'ADMOB',
        ...payload,
        version: 1,
        publishedBy: new mongoose.Types.ObjectId(actorId),
        publishedAt: now,
      });
    } else {
      config.androidAppId = payload.androidAppId;
      config.iosAppId = payload.iosAppId;
      config.bannerAdUnitIdAndroid = payload.bannerAdUnitIdAndroid;
      config.bannerAdUnitIdIos = payload.bannerAdUnitIdIos;
      config.interstitialAdUnitIdAndroid = payload.interstitialAdUnitIdAndroid;
      config.interstitialAdUnitIdIos = payload.interstitialAdUnitIdIos;
      config.isLive = payload.isLive;
      config.version = (config.version || 1) + 1;
      config.publishedBy = new mongoose.Types.ObjectId(actorId);
      config.publishedAt = now;
    }

    await config.save();

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_AD_CONFIG_UPDATED',
      entityType: 'GoogleAdConfig',
      entityId: config._id,
      metadata: {
        environment: config.environment,
        version: config.version,
        isLive: config.isLive,
      },
    });

    return config;
  }

  /**
   * Searchable paginated administrative audit logs.
   */
  async listAuditLogs(params: { page?: number; limit?: number; action?: string }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const query: any = {};

    if (params.action) {
      query.action = params.action;
    }

    const total = await AuditLog.countDocuments(query);
    const logs = await AuditLog.find(query)
      .populate<{ actorId: any }>('actorId')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const items = logs.map((l: any) => ({
      id: l._id.toString(),
      actorId: l.actorId?._id?.toString() || l.actorId?.toString(),
      actorMobile: l.actorId?.mobile,
      action: l.action,
      entityType: l.entityType,
      entityId: l.entityId.toString(),
      shopId: l.shopId?.toString(),
      reason: l.reason,
      metadata: l.metadata,
      createdAt: l.createdAt.toISOString(),
    }));

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasMore: page * limit < total,
      },
    };
  }

  /**
   * Broadcast / In-App Notification Center
   */
  async broadcastNotification(params: {
    title: string;
    body: string;
    targetAudience: NotificationAudience;
    channel?: NotificationChannel;
    actorId: string;
  }) {
    let sentCount = 0;
    if (params.targetAudience === 'ALL_USERS') {
      sentCount = await User.countDocuments({ status: 'ACTIVE' });
    } else if (params.targetAudience === 'RETAILERS') {
      sentCount = await User.countDocuments({ roles: 'SHOP_OWNER', status: 'ACTIVE' });
    } else if (params.targetAudience === 'CUSTOMERS') {
      sentCount = await User.countDocuments({
        $or: [{ accountType: 'CUSTOMER' }, { roles: { $ne: 'SHOP_OWNER' } }],
        status: 'ACTIVE',
      });
    }

    const notif = await Notification.create({
      title: params.title,
      body: params.body,
      targetAudience: params.targetAudience,
      channel: params.channel || 'IN_APP',
      status: 'SENT',
      sentAt: new Date(),
      sentCount,
      createdBy: new mongoose.Types.ObjectId(params.actorId),
    });

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(params.actorId),
      action: 'ADMIN_NOTIFICATION_SENT',
      entityType: 'Notification',
      entityId: notif._id,
      reason: `Broadcast to ${params.targetAudience}`,
      metadata: { title: params.title, sentCount },
    });

    return notif;
  }

  /**
   * List notifications
   */
  async listNotifications(params: { page?: number; limit?: number }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));

    const total = await Notification.countDocuments({});
    const items = await Notification.find({})
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    return {
      items: items.map((n) => ({
        id: n._id.toString(),
        title: n.title,
        body: n.body,
        targetAudience: n.targetAudience,
        channel: n.channel,
        status: n.status,
        sentAt: n.sentAt?.toISOString(),
        sentCount: n.sentCount,
        createdAt: n.createdAt.toISOString(),
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasMore: page * limit < total,
      },
    };
  }

  /**
   * Live System Health & Latency Metrics
   */
  async getSystemHealth() {
    const startPing = Date.now();
    let dbStatus: 'CONNECTED' | 'DISCONNECTED' = 'DISCONNECTED';
    let dbPingMs = 0;

    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
        await mongoose.connection.db.admin().ping();
        dbStatus = 'CONNECTED';
        dbPingMs = Date.now() - startPing;
      }
    } catch {
      dbStatus = 'DISCONNECTED';
    }

    const mem = process.memoryUsage();
    const usedMb = Math.round(mem.heapUsed / 1024 / 1024);
    const totalMb = Math.round(mem.heapTotal / 1024 / 1024);

    return {
      status: dbStatus === 'CONNECTED' ? ('OPERATIONAL' as const) : ('DEGRADED' as const),
      uptimeSeconds: Math.round(process.uptime()),
      apiLatencyMs: dbPingMs,
      database: {
        status: dbStatus,
        pingMs: dbPingMs,
        activeConnections: mongoose.connection.readyState === 1 ? 1 : 0,
      },
      memory: {
        usedMb,
        totalMb,
        usagePercentage: Math.round((usedMb / totalMb) * 100),
      },
      environment: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
    };
  }

  // ==========================================
  // Super Admin Roles & RBAC Management
  // ==========================================

  private mapAdminUserItem(user: any, assignedByName?: string): AdminUserItemDTO {
    const effective = computeEffectiveAdminPermissions(user);
    return {
      id: user._id.toString(),
      name: user.name,
      mobile: user.mobile,
      email: user.email,
      adminRole: effective.adminRole,
      permissions: effective.permissions,
      effectivePermissionsCount: effective.permissions.length,
      status: user.status as UserStatus,
      department: user.adminDepartment,
      title: user.adminTitle,
      mfaEnforced: user.mfaEnforced ?? false,
      assignedBy: user.assignedBy?._id?.toString() || user.assignedBy?.toString(),
      assignedByName: assignedByName || user.assignedBy?.name,
      assignedAt: user.assignedAt?.toISOString(),
      lastLoginAt: user.lastLoginAt?.toISOString(),
      createdAt: user.createdAt.toISOString(),
    };
  }

  /**
   * Retrieves RBAC dashboard overview, role distributions, and permissions taxonomy.
   */
  async getRbacOverview(): Promise<AdminRbacOverviewDTO> {
    const adminUsers = await User.find({
      $or: [{ roles: 'ADMIN' }, { adminRole: { $exists: true, $ne: null } }],
    });

    let superAdminsCount = 0;
    let adminsCount = 0;
    let supportAgentsCount = 0;
    let auditorsCount = 0;
    let activeAdminsCount = 0;

    for (const u of adminUsers) {
      if (u.status === 'ACTIVE') activeAdminsCount++;
      const effective = computeEffectiveAdminPermissions(u);
      switch (effective.adminRole) {
        case 'SUPER_ADMIN':
          superAdminsCount++;
          break;
        case 'ADMIN':
          adminsCount++;
          break;
        case 'SUPPORT_AGENT':
          supportAgentsCount++;
          break;
        case 'AUDITOR':
          auditorsCount++;
          break;
      }
    }

    const rolesMatrix = (['SUPER_ADMIN', 'ADMIN', 'SUPPORT_AGENT', 'AUDITOR'] as AdminRole[]).map((role) => {
      const meta = ADMIN_ROLE_METADATA[role];
      const count =
        role === 'SUPER_ADMIN'
          ? superAdminsCount
          : role === 'ADMIN'
          ? adminsCount
          : role === 'SUPPORT_AGENT'
          ? supportAgentsCount
          : auditorsCount;
      return {
        role,
        name: meta.name,
        description: meta.description,
        userCount: count,
        permissionsCount: ROLE_DEFAULT_PERMISSIONS[role].length,
      };
    });

    // Group permissions by category
    const categoryMap = new Map<AdminPermissionCategory, PermissionDefinition[]>();
    for (const perm of ALL_ADMIN_PERMISSIONS) {
      if (!categoryMap.has(perm.category)) {
        categoryMap.set(perm.category, []);
      }
      categoryMap.get(perm.category)!.push(perm);
    }

    const categoryNames: Record<AdminPermissionCategory, string> = {
      USER_MANAGEMENT: 'User & Identity Management',
      STORE_MANAGEMENT: 'Store & Merchant Management',
      TRANSACTION_MANAGEMENT: 'Financial Ledger & Corrections',
      DISPUTE_MANAGEMENT: 'Disputes & Claims Mediation',
      SUPPORT_TICKETS: 'Customer Support Tickets',
      DEVICE_MANAGEMENT: 'Hardware & Device Security',
      NOTIFICATIONS: 'Platform Broadcasts & Alerts',
      ANALYTICS_REPORTS: 'Analytics & Financial Reporting',
      AUDIT_LOGS: 'Tamper-Proof Audit History',
      ADMIN_MANAGEMENT: 'Admin Roster & Privilege Delegation',
      SYSTEM_SETTINGS: 'Platform Configuration & Settings',
    };

    const categories = Array.from(categoryMap.entries()).map(([cat, perms]) => ({
      category: cat,
      name: categoryNames[cat] || cat,
      permissions: perms,
    }));

    return {
      totalAdmins: adminUsers.length,
      superAdminsCount,
      adminsCount,
      supportAgentsCount,
      auditorsCount,
      activeAdminsCount,
      rolesMatrix,
      categories,
    };
  }

  /**
   * Lists administrative staff with filtering by search keyword, admin role, and status.
   */
  async listAdminUsers(params: {
    search?: string;
    role?: string;
    status?: string;
  }): Promise<AdminUserItemDTO[]> {
    const query: any = {
      $or: [{ roles: 'ADMIN' }, { adminRole: { $exists: true, $ne: null } }],
    };

    if (params.status && params.status !== 'ALL') {
      query.status = params.status;
    }

    if (params.role && params.role !== 'ALL') {
      if (params.role === 'SUPER_ADMIN') {
        query.$and = [
          {
            $or: [
              { adminRole: 'SUPER_ADMIN' },
              { roles: 'ADMIN', adminRole: { $in: [null, undefined, 'SUPER_ADMIN'] } },
            ],
          },
        ];
      } else {
        query.adminRole = params.role;
      }
    }

    if (params.search) {
      const safeQ = escapeRegExp(params.search.trim());
      const searchConditions: any[] = [
        { name: { $regex: safeQ, $options: 'i' } },
        { mobile: { $regex: safeQ, $options: 'i' } },
        { email: { $regex: safeQ, $options: 'i' } },
        { adminDepartment: { $regex: safeQ, $options: 'i' } },
        { adminTitle: { $regex: safeQ, $options: 'i' } },
      ];
      query.$or = searchConditions;
    }

    const admins = await User.find(query)
      .populate<{ assignedBy: any }>('assignedBy', 'name mobile')
      .sort({ createdAt: -1 });

    return admins.map((u) => this.mapAdminUserItem(u, u.assignedBy?.name));
  }

  /**
   * Retrieves single admin user by ID.
   */
  async getAdminUser(userId: string): Promise<AdminUserItemDTO> {
    const user = await User.findById(userId).populate<{ assignedBy: any }>('assignedBy', 'name mobile');
    if (!user || (!user.roles?.includes('ADMIN') && !user.adminRole)) {
      throw new Error('Administrator record not found.');
    }
    return this.mapAdminUserItem(user, user.assignedBy?.name);
  }

  /**
   * Provisions a new administrator or elevates an existing user account.
   */
  async createAdminUser(payload: CreateAdminUserPayload, actorId: string): Promise<AdminUserItemDTO> {
    if (!payload.name?.trim()) throw new Error('Administrator name is required.');
    if (!payload.mobile?.trim()) throw new Error('Mobile number is required.');
    if (!payload.adminRole) throw new Error('Admin role selection is required.');
    if (!payload.reason?.trim()) throw new Error('A documented reason is mandatory when provisioning an administrator.');

    const normalizedMobile = normalizeIndianMobile(payload.mobile);
    if (!normalizedMobile) {
      throw new Error('Invalid Indian mobile number format. Please provide a valid 10-digit number.');
    }

    const pinAuth = new PinAuthService();
    const temporaryPin = generateSecureOtp();
    const pinHash = await pinAuth.hashPin(temporaryPin);
    const now = new Date();

    let user = await User.findOne({ mobile: normalizedMobile });

    if (user) {
      if (user.roles?.includes('ADMIN') || user.adminRole) {
        throw new Error('This user is already provisioned as an administrator. Use Edit Admin to modify privileges.');
      }
      // Elevate existing user
      if (!user.roles.includes('ADMIN')) {
        user.roles.push('ADMIN');
      }
      user.adminRole = payload.adminRole;
      user.adminPermissions = (payload.customPermissions || []) as AdminPermission[];
      if (payload.department) user.adminDepartment = payload.department.trim();
      if (payload.title) user.adminTitle = payload.title.trim();
      if (payload.email && !user.email) user.email = payload.email.trim().toLowerCase();
      user.assignedBy = new mongoose.Types.ObjectId(actorId);
      user.assignedAt = new Date();
      user.mfaEnforced = payload.mfaEnforced ?? false;
      user.status = 'ACTIVE';
      user.pinHash = pinHash;
      user.pinSetAt = now;
      user.pinUpdatedAt = now;
      user.pinFailedAttempts = 0;
      user.pinLockedUntil = undefined;
      user.authMigrationStatus = 'PIN_ENABLED';
      user.isMobileVerified = true;
      await user.save();
    } else {
      user = await User.create({
        mobile: normalizedMobile,
        name: payload.name.trim(),
        email: payload.email?.trim().toLowerCase(),
        roles: ['ADMIN'],
        adminRole: payload.adminRole,
        adminPermissions: payload.customPermissions || [],
        adminDepartment: payload.department?.trim(),
        adminTitle: payload.title?.trim(),
        assignedBy: new mongoose.Types.ObjectId(actorId),
        assignedAt: new Date(),
        mfaEnforced: payload.mfaEnforced ?? false,
        status: 'ACTIVE',
        tokenVersion: 0,
        pinHash,
        pinSetAt: now,
        pinUpdatedAt: now,
        pinFailedAttempts: 0,
        authMigrationStatus: 'PIN_ENABLED',
        isMobileVerified: true,
      });
    }

    const smsProvider = getSmsProvider();
    const pinMessage = `Hisaab admin login PIN for ${normalizedMobile} is ${temporaryPin}. It expires when you set a new PIN. Do not share it.`;
    const sendRes = smsProvider.sendText
      ? await smsProvider.sendText(normalizedMobile, pinMessage)
      : await smsProvider.sendOtp(normalizedMobile, temporaryPin);
    if (!sendRes.success) {
      console.warn(`[Admin PIN] SMS not delivered to ${normalizedMobile}: ${sendRes.error || 'unknown error'}`);
    }

    // Log to AuditLog
    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_USER_PROVISIONED',
      entityType: 'User',
      entityId: user._id,
      reason: payload.reason.trim(),
      metadata: {
        adminRole: payload.adminRole,
        department: payload.department,
        title: payload.title,
        customPermissions: payload.customPermissions,
        mfaEnforced: payload.mfaEnforced,
        pinSmsDelivered: sendRes.success,
      },
    });

    const actor = await User.findById(actorId).select('name');
    return {
      ...this.mapAdminUserItem(user, actor?.name),
      temporaryPin,
      pinSmsDelivered: sendRes.success,
    };
  }

  /**
   * Issues a new temporary PIN for an existing administrator and attempts SMS delivery.
   * The plaintext PIN is returned once to the calling Super Admin.
   */
  async issueAdminTemporaryPin(targetUserId: string, actorId: string, reason: string): Promise<AdminUserItemDTO> {
    if (!reason?.trim()) throw new Error('A documented reason is required to issue a new admin PIN.');
    const user = await User.findById(targetUserId).select('+pinHash');
    if (!user || !user.roles?.includes('ADMIN')) {
      throw new Error('Administrator record not found.');
    }
    const pinAuth = new PinAuthService();
    const temporaryPin = generateSecureOtp();
    const now = new Date();
    user.pinHash = await pinAuth.hashPin(temporaryPin);
    user.pinSetAt = user.pinSetAt || now;
    user.pinUpdatedAt = now;
    user.pinFailedAttempts = 0;
    user.pinLockedUntil = undefined;
    user.authMigrationStatus = 'PIN_ENABLED';
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    const smsProvider = getSmsProvider();
    const pinMessage = `Hisaab admin login PIN for ${user.mobile} is ${temporaryPin}. It expires when you set a new PIN. Do not share it.`;
    const sendRes = smsProvider.sendText
      ? await smsProvider.sendText(user.mobile, pinMessage)
      : await smsProvider.sendOtp(user.mobile, temporaryPin);
    if (!sendRes.success) {
      console.warn(`[Admin PIN] SMS not delivered to ${user.mobile}: ${sendRes.error || 'unknown error'}`);
    }

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_PIN_ISSUED',
      entityType: 'User',
      entityId: user._id,
      reason: reason.trim(),
      metadata: { pinSmsDelivered: sendRes.success },
    });

    const actor = await User.findById(actorId).select('name');
    return {
      ...this.mapAdminUserItem(user, actor?.name),
      temporaryPin,
      pinSmsDelivered: sendRes.success,
    };
  }

  /**
   * Updates admin role, custom permissions, department, title, or status.
   */
  async updateAdminUser(
    targetUserId: string,
    payload: UpdateAdminUserPayload,
    actorId: string
  ): Promise<AdminUserItemDTO> {
    if (!payload.reason?.trim()) {
      throw new Error('A documented reason is mandatory when updating administrator privileges.');
    }

    const user = await User.findById(targetUserId);
    if (!user || (!user.roles?.includes('ADMIN') && !user.adminRole)) {
      throw new Error('Administrator record not found.');
    }

    // Guardrail: Prevent locking oneself out of Super Admin
    if (actorId === targetUserId && payload.adminRole && payload.adminRole !== 'SUPER_ADMIN') {
      throw new Error('Security policy violation: You cannot revoke your own Super Administrator authority.');
    }

    const changes: Record<string, { old: any; new: any }> = {};

    if (payload.name !== undefined && payload.name.trim() !== user.name) {
      changes.name = { old: user.name, new: payload.name.trim() };
      user.name = payload.name.trim();
    }

    if (payload.email !== undefined && payload.email.trim().toLowerCase() !== user.email) {
      changes.email = { old: user.email, new: payload.email.trim().toLowerCase() };
      user.email = payload.email.trim().toLowerCase();
    }

    if (payload.department !== undefined && payload.department.trim() !== user.adminDepartment) {
      changes.department = { old: user.adminDepartment, new: payload.department.trim() };
      user.adminDepartment = payload.department.trim();
    }

    if (payload.title !== undefined && payload.title.trim() !== user.adminTitle) {
      changes.title = { old: user.adminTitle, new: payload.title.trim() };
      user.adminTitle = payload.title.trim();
    }

    if (payload.status !== undefined && payload.status !== user.status) {
      if (actorId === targetUserId && payload.status !== 'ACTIVE') {
        throw new Error('Security policy violation: You cannot suspend your own administrative account.');
      }
      changes.status = { old: user.status, new: payload.status };
      user.status = payload.status;
    }

    if (payload.mfaEnforced !== undefined && payload.mfaEnforced !== user.mfaEnforced) {
      changes.mfaEnforced = { old: user.mfaEnforced, new: payload.mfaEnforced };
      user.mfaEnforced = payload.mfaEnforced;
    }

    let roleChanged = false;
    if (payload.adminRole !== undefined && payload.adminRole !== user.adminRole) {
      changes.adminRole = { old: user.adminRole, new: payload.adminRole };
      user.adminRole = payload.adminRole;
      user.assignedBy = new mongoose.Types.ObjectId(actorId);
      user.assignedAt = new Date();
      roleChanged = true;
    }

    let permissionsChanged = false;
    if (payload.customPermissions !== undefined) {
      changes.customPermissions = { old: user.adminPermissions, new: payload.customPermissions };
      user.adminPermissions = payload.customPermissions;
      permissionsChanged = true;
    }

    if (Object.keys(changes).length > 0) {
      // Invalidate existing sessions if role, permissions, or status changed
      if (roleChanged || permissionsChanged || payload.status !== undefined) {
        user.tokenVersion = (user.tokenVersion || 0) + 1;
      }

      await user.save();

      const action = roleChanged
        ? 'ADMIN_ROLE_ASSIGNED'
        : permissionsChanged
        ? 'ADMIN_PERMISSIONS_UPDATED'
        : 'ADMIN_USER_PROFILE_UPDATED';

      await AuditLog.create({
        actorId: new mongoose.Types.ObjectId(actorId),
        action,
        entityType: 'User',
        entityId: user._id,
        reason: payload.reason.trim(),
        metadata: { changes },
      });
    }

    const actor = await User.findById(actorId).select('name');
    return this.mapAdminUserItem(user, actor?.name);
  }

  /**
   * Revokes all administrative access for a user.
   */
  async revokeAdminAccess(targetUserId: string, reason: string, actorId: string): Promise<void> {
    if (actorId === targetUserId) {
      throw new Error('Security policy violation: You cannot revoke your own administrative access.');
    }

    const user = await User.findById(targetUserId);
    if (!user || (!user.roles?.includes('ADMIN') && !user.adminRole)) {
      throw new Error('Administrator record not found.');
    }

    user.roles = user.roles.filter((r) => r !== 'ADMIN');
    user.adminRole = undefined;
    user.adminPermissions = [];
    user.adminDepartment = undefined;
    user.adminTitle = undefined;
    user.tokenVersion = (user.tokenVersion || 0) + 1; // Invalidate all active sessions

    await user.save();

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_ACCESS_REVOKED',
      entityType: 'User',
      entityId: user._id,
      reason: reason || 'Administrative privileges revoked by Super Administrator',
    });
  }
}
