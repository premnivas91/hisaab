import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ShopCustomer } from '../models/ShopCustomer';
import { Shop } from '../models/Shop';
import { User } from '../models/User';
import { authenticate, requireShopOwner } from '../middleware/auth';
import { searchRateLimiter } from '../middleware/rateLimit';
import { escapeRegExp, safeErrorMessage } from '../middleware/securityHardening';
import { securityMonitor } from '../services/securityMonitor.service';
import { normalizeIndianMobile, normalizePhoneNumber, formatDisplayPhone } from '../utils/security';
import { AuditLog } from '../models/AuditLog';
import { FinancialLedgerService } from '../services/financialLedger.service';

export function createCustomerRouter(): Router {
  const router = Router();
  const ledgerService = new FinancialLedgerService();
  router.use(authenticate);
  router.use(requireShopOwner());

  /**
   * Helper: Verifies that caller owns the shop
   */
  async function findOwnedShop(shopId: string, ownerId: string): Promise<any | null> {
    if (!mongoose.Types.ObjectId.isValid(shopId)) return null;
    const shop = await Shop.findById(shopId);
    if (!shop || shop.ownerId.toString() !== ownerId) return null;
    return shop;
  }

  /**
   * POST /api/v1/shops/:shopId/customers
   * Adds or links a customer to a shop
   */
  router.post('/:shopId/customers', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;
      const { phone, name, address, notes } = req.body;

      const shop = await findOwnedShop(shopId, ownerId);
      if (!shop) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'You are not authorized to manage customers for this shop.' },
        });
      }

      if (shop.status === 'ARCHIVED') {
        return res.status(400).json({
          success: false,
          error: { code: 'SHOP_ARCHIVED', message: 'Cannot add customers to an archived shop.' },
        });
      }

      const normalizedPhone = normalizePhoneNumber(phone) || normalizeIndianMobile(phone);
      const trimmedName = typeof name === 'string' ? name.trim() : '';
      if (!normalizedPhone || !trimmedName || trimmedName.length < 2 || trimmedName.length > 100) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_NAME', message: 'Valid mobile number and customer name (2-100 characters) are required.' },
        });
      }

      // Check if relationship already exists
      const existing = await ShopCustomer.findOne({ shopId, customerPhone: normalizedPhone });
      if (existing) {
        return res.status(409).json({
          success: false,
          error: { code: 'CUSTOMER_EXISTS', message: 'A customer with this phone number is already linked to this shop.' },
        });
      }

      // Lookup if phone belongs to an existing registered user
      const registeredUser = await User.findOne({ mobile: normalizedPhone });
      if (registeredUser && !registeredUser.roles?.includes('CUSTOMER')) {
        return res.status(409).json({
          success: false,
          error: {
            code: 'INCOMPATIBLE_ROLE',
            message: 'This mobile number is registered with a non-customer account and cannot be linked as a customer.',
          },
        });
      }
      const isLinked = !!registeredUser;

      const customerRel = await ShopCustomer.create({
        shopId: new mongoose.Types.ObjectId(shopId),
        customerId: registeredUser?._id,
        customerPhone: normalizedPhone,
        displayPhone: formatDisplayPhone(normalizedPhone),
        customerName: name.trim(),
        address: address?.trim(),
        notes: notes?.trim(),
        invitationStatus: isLinked ? 'REGISTERED' : 'NONE',
        linkingStatus: isLinked ? 'LINKED' : 'PROVISIONAL',
        linkedAt: isLinked ? new Date() : undefined,
        status: 'ACTIVE',
      });

      await AuditLog.create({
        actorId: new mongoose.Types.ObjectId(ownerId),
        action: 'CUSTOMER_LINKED',
        entityType: 'ShopCustomer',
        entityId: customerRel._id,
        shopId: new mongoose.Types.ObjectId(shopId),
        metadata: {
          customerPhone: normalizedPhone,
          customerName: name,
          linkingStatus: isLinked ? 'LINKED' : 'PROVISIONAL',
        },
      });

      return res.status(201).json({
        success: true,
        data: customerRel,
        message: isLinked ? 'Customer linked to store successfully.' : 'Provisional customer created successfully.',
      });
    } catch (err: any) {
      if (err.code === 11000) {
        return res.status(409).json({
          success: false,
          error: { code: 'CUSTOMER_EXISTS', message: 'A customer with this phone number is already linked to this shop.' },
        });
      }
      return res.status(500).json({
        success: false,
        error: { code: 'ADD_CUSTOMER_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/shops/:shopId/customers
   * Lists customers for a shop with pagination and balance attachment
   */
  router.get('/:shopId/customers', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
      const search = (req.query.search as string || '').trim();

      if (!await findOwnedShop(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized access to shop customers.' },
        });
      }

      const query: any = { shopId, status: { $ne: 'ARCHIVED' } };
      if (search) {
        const safeSearch = escapeRegExp(search);
        const cleanDigits = search.replace(/\D/g, '');
        const orConditions: any[] = [
          { customerName: { $regex: safeSearch, $options: 'i' } },
          { customerPhone: { $regex: safeSearch, $options: 'i' } },
          { displayPhone: { $regex: safeSearch, $options: 'i' } },
        ];
        if (cleanDigits.length >= 3) {
          orConditions.push({ customerPhone: { $regex: escapeRegExp(cleanDigits), $options: 'i' } });
        }
        query.$or = orConditions;
      }

      const total = await ShopCustomer.countDocuments(query);
      const rawCustomers = await ShopCustomer.find(query)
        .sort({ customerName: 1 })
        .skip((page - 1) * limit)
        .limit(limit);

      // Attach server-calculated running balances
      const items = await Promise.all(
        rawCustomers.map(async (c) => {
          const bal = await ledgerService.calculateCustomerBalance(c._id.toString());
          const json: any = c.toJSON();
          json.outstandingBalanceMinor = bal.outstandingBalanceMinor;
          json.outstandingBalanceRupees = bal.outstandingBalanceRupees;
          json.totalCreditMinor = bal.totalCreditMinor;
          json.totalCreditRupees = bal.totalCreditRupees ?? bal.totalCreditMinor / 100;
          json.totalPaidMinor = bal.totalPaidMinor;
          json.totalPaidRupees = bal.totalPaidRupees ?? bal.totalPaidMinor / 100;
          json.balance = bal;
          return json;
        })
      );

      return res.status(200).json({
        success: true,
        data: {
          items,
          pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            hasMore: page * limit < total,
          },
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_CUSTOMERS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/shops/:shopId/customers/lookup?phone=...
   * Looks up a mobile number across this shop's customers and global registered Hisaab users
   */
  router.get('/:shopId/customers/lookup', searchRateLimiter, async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;
      void securityMonitor.trackMobileSearch(req, ownerId);
      const rawPhone = ((req.query.phone || req.query.mobile) as string || '').trim();

      if (!await findOwnedShop(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized access to shop customers.' },
        });
      }

      const normalizedPhone = normalizePhoneNumber(rawPhone) || normalizeIndianMobile(rawPhone);
      if (!normalizedPhone) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_PHONE', message: 'Valid 10-digit mobile number is required.' },
        });
      }

      const displayPhone = formatDisplayPhone(normalizedPhone);

      // Case B: Already linked to this shop
      const existing = await ShopCustomer.findOne({
        shopId,
        customerPhone: normalizedPhone,
        status: { $ne: 'ARCHIVED' },
      });
      if (existing) {
        const bal = await ledgerService.calculateCustomerBalance(existing._id.toString());
        const json: any = existing.toJSON();
        json.outstandingBalanceMinor = bal.outstandingBalanceMinor;
        json.outstandingBalanceRupees = bal.outstandingBalanceRupees;
        json.balance = bal;
        return res.status(200).json({
          success: true,
          data: {
            status: 'ALREADY_LINKED',
            normalizedPhone,
            displayPhone,
            shopCustomer: json,
          },
        });
      }

      // Check global registered Hisaab users
      const registeredUser = await User.findOne({ mobile: normalizedPhone }).select('name roles status');
      if (!registeredUser) {
        // Case C: New mobile number not registered in Hisaab
        return res.status(200).json({
          success: true,
          data: {
            status: 'NOT_FOUND',
            normalizedPhone,
            displayPhone,
          },
        });
      }

      // Case D: Existing account with incompatible role
      if (!registeredUser.roles?.includes('CUSTOMER')) {
        return res.status(200).json({
          success: true,
          data: {
            status: 'INCOMPATIBLE_ROLE',
            normalizedPhone,
            displayPhone,
            message: 'This mobile number is registered with a non-customer account and cannot be linked as a customer.',
          },
        });
      }

      // Case A: Existing registered Hisaab customer not yet linked to this shop
      return res.status(200).json({
        success: true,
        data: {
          status: 'REGISTERED_UNLINKED',
          normalizedPhone,
          displayPhone,
          customer: {
            userId: registeredUser._id.toString(),
            name: registeredUser.name || 'Hisaab Customer',
            displayPhone,
          },
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'LOOKUP_CUSTOMER_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/shops/:shopId/customers/:shopCustomerId
   * Retrieves single shop-customer relationship with balance
   */
  router.get('/:shopId/customers/:shopCustomerId', async (req: Request, res: Response) => {
    try {
      const { shopId, shopCustomerId } = req.params;
      const ownerId = req.user!.userId;

      if (!await findOwnedShop(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized access.' },
        });
      }

      const customer = await ShopCustomer.findOne({ _id: shopCustomerId, shopId });
      if (!customer) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Customer relationship not found.' },
        });
      }

      const bal = await ledgerService.calculateCustomerBalance(customer._id.toString());
      const data: any = customer.toJSON();
      data.outstandingBalanceMinor = bal.outstandingBalanceMinor;
      data.outstandingBalanceRupees = bal.outstandingBalanceRupees;
      data.totalCreditMinor = bal.totalCreditMinor;
      data.totalCreditRupees = bal.totalCreditRupees ?? bal.totalCreditMinor / 100;
      data.totalPaidMinor = bal.totalPaidMinor;
      data.totalPaidRupees = bal.totalPaidRupees ?? bal.totalPaidMinor / 100;
      data.balance = bal;

      return res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_CUSTOMER_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/shops/:shopId/customers/search
   * Lookup if a normalized mobile number is registered
   */
  router.get('/:shopId/customers/search', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;
      const phone = req.query.phone as string;

      if (!await findOwnedShop(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized.' },
        });
      }

      const normalized = normalizeIndianMobile(phone);
      if (!normalized) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_MOBILE', message: 'Valid 10-digit mobile required.' },
        });
      }

      const user = await User.findOne({ mobile: normalized });
      return res.status(200).json({
        success: true,
        data: {
          isRegistered: !!user,
          mobile: normalized,
          name: user?.name,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'SEARCH_FAILED', message: err.message },
      });
    }
  });

  return router;
}
