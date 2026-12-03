import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ShopCustomer } from '../models/ShopCustomer';
import { Shop } from '../models/Shop';
import { User } from '../models/User';
import { CreditEntry } from '../models/CreditEntry';
import { Payment } from '../models/Payment';
import { authenticate } from '../middleware/auth';
import { rateLimiter } from '../middleware/rateLimit';
import { envConfig } from '../config/env';
import { securityMonitor } from '../services/securityMonitor.service';
import { FinancialLedgerService } from '../services/financialLedger.service';
import { formatDisplayPhone, normalizePhoneNumber } from '../utils/security';

export function createCustomerPortalRouter(): Router {
  const router = Router();
  const ledgerService = new FinancialLedgerService();
  router.use(authenticate);

  const searchRateLimit = rateLimiter({
    windowMs: envConfig.rateLimit.searchWindowMs,
    max: envConfig.rateLimit.searchMax,
    message: 'Too many store searches. Please wait before trying again.',
    keyGenerator: (req) => `shop-search:${req.user?.userId || 'anon'}`,
  });

  function maskMobile(e164: string): string {
    if (e164.startsWith('+91') && e164.length === 13) {
      return `+91 ${e164.slice(3, 5)}*** **${e164.slice(-3)}`;
    }
    return formatDisplayPhone(e164);
  }

  function shopLocation(address?: { area?: string; city?: string; state?: string }): string | undefined {
    const parts = [address?.area, address?.city, address?.state].filter(Boolean);
    return parts.length ? parts.join(', ') : undefined;
  }

  /**
   * GET /api/v1/customer/shops/search?phone=
   * Finds an active shop by the registered owner's mobile number.
   */
  router.get('/shops/search', searchRateLimit, async (req: Request, res: Response) => {
    try {
      void securityMonitor.trackMobileSearch(req, req.user?.userId);
      const raw = typeof req.query.phone === 'string' ? req.query.phone : '';
      const phone = normalizePhoneNumber(raw);
      if (!phone) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_MOBILE', message: 'Enter a valid mobile number.' },
        });
      }

      const owner = await User.findOne({ mobile: phone, status: 'ACTIVE' });
      const shopQuery: Record<string, unknown> = { status: 'ACTIVE' };
      if (owner) {
        shopQuery.ownerId = owner._id;
      } else {
        shopQuery.phone = phone;
      }

      const shops = await Shop.find(shopQuery).sort({ isPrimary: -1, createdAt: 1 }).limit(5);
      if (!shops.length) {
        return res.status(200).json({ success: true, data: { status: 'NOT_FOUND' } });
      }

      const customerUserId = req.user!.userId;
      const customerMobile = req.user!.mobile;
      const results = await Promise.all(
        shops.map(async (shop) => {
          const seller = owner && shop.ownerId.equals(owner._id)
            ? owner
            : await User.findById(shop.ownerId);
          const existing = await ShopCustomer.findOne({
            shopId: shop._id,
            status: { $ne: 'ARCHIVED' },
            $or: [{ customerId: customerUserId }, { customerPhone: customerMobile }],
          });
          const alreadyLinked = Boolean(
            existing &&
            existing.status === 'ACTIVE' &&
            existing.customerId?.toString() === customerUserId
          );
          return {
            shopId: shop._id.toString(),
            shopName: shop.name,
            sellerName: seller?.name || undefined,
            mobileMasked: maskMobile(seller?.mobile || phone),
            location: shopLocation(shop.address),
            linkStatus: alreadyLinked ? 'ALREADY_LINKED' : existing?.status === 'BLOCKED' ? 'BLOCKED' : 'AVAILABLE',
          };
        })
      );

      return res.status(200).json({ success: true, data: { status: 'FOUND', shops: results } });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'SHOP_SEARCH_FAILED', message: 'Store search failed. Please try again.' },
      });
    }
  });

  /**
   * POST /api/v1/customer/shops/link
   * Links the authenticated customer to an active shop.
   */
  router.post('/shops/link', searchRateLimit, async (req: Request, res: Response) => {
    try {
      const shopId = typeof req.body?.shopId === 'string' ? req.body.shopId : '';
      if (!mongoose.Types.ObjectId.isValid(shopId)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_SHOP', message: 'Choose a store from the search results.' },
        });
      }

      const shop = await Shop.findOne({ _id: shopId, status: 'ACTIVE' });
      if (!shop) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'This store is not available for linking.' },
        });
      }

      const customerUserId = req.user!.userId;
      const customerMobile = req.user!.mobile;
      const existing = await ShopCustomer.findOne({
        shopId: shop._id,
        $or: [{ customerId: customerUserId }, { customerPhone: customerMobile }],
      });

      if (existing?.status === 'BLOCKED') {
        return res.status(403).json({
          success: false,
          error: { code: 'SHOP_BLOCKED', message: 'This store is not available for linking.' },
        });
      }

      if (existing?.status === 'ACTIVE' && existing.customerId?.toString() === customerUserId) {
        return res.status(200).json({
          success: true,
          data: {
            alreadyLinked: true,
            shopCustomerId: existing._id.toString(),
            shopId: shop._id.toString(),
            shopName: shop.name,
          },
        });
      }

      const now = new Date();
      if (existing) {
        existing.customerId = new mongoose.Types.ObjectId(customerUserId);
        existing.status = 'ACTIVE';
        existing.linkingStatus = 'LINKED';
        existing.invitationStatus = 'REGISTERED';
        existing.linkedAt = now;
        await existing.save();
        return res.status(200).json({
          success: true,
          data: {
            alreadyLinked: false,
            shopCustomerId: existing._id.toString(),
            shopId: shop._id.toString(),
            shopName: shop.name,
          },
        });
      }

      const customer = await User.findById(customerUserId);
      const created = await ShopCustomer.create({
        shopId: shop._id,
        customerId: customerUserId,
        customerPhone: customerMobile,
        displayPhone: formatDisplayPhone(customerMobile),
        customerName: customer?.name || 'Customer',
        invitationStatus: 'REGISTERED',
        linkingStatus: 'LINKED',
        linkedAt: now,
        status: 'ACTIVE',
      });

      return res.status(201).json({
        success: true,
        data: {
          alreadyLinked: false,
          shopCustomerId: created._id.toString(),
          shopId: shop._id.toString(),
          shopName: shop.name,
        },
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        return res.status(409).json({
          success: false,
          error: { code: 'ALREADY_LINKED', message: 'This store is already connected to your account.' },
        });
      }
      return res.status(500).json({
        success: false,
        error: { code: 'SHOP_LINK_FAILED', message: 'Could not link this store. Please try again.' },
      });
    }
  });

  /**
   * GET /api/v1/customer/shops
   * Lists all shops where the authenticated customer has an active account,
   * with running outstanding balances per shop and overall total.
   */
  router.get('/shops', async (req: Request, res: Response) => {
    try {
      const customerUserId = req.user!.userId;
      const customerMobile = req.user!.mobile;

      // Match relationships by customerId OR verified phone number
      const relationships = await ShopCustomer.find({
        $or: [{ customerId: customerUserId }, { customerPhone: customerMobile }],
        status: 'ACTIVE',
      }).populate('shopId');

      let totalOutstandingMinor = 0;

      const items = await Promise.all(
        relationships.map(async (rel: any) => {
          const shop = rel.shopId;
          const bal = await ledgerService.calculateCustomerBalance(rel._id.toString());
          totalOutstandingMinor += bal.outstandingBalanceMinor;

          return {
            shopCustomerId: rel._id.toString(),
            shopId: shop?._id?.toString() || rel.shopId.toString(),
            shopName: shop?.name || 'Store',
            shopPhone: shop?.phone,
            outstandingBalanceMinor: bal.outstandingBalanceMinor,
            outstandingBalanceRupees: bal.outstandingBalanceRupees,
            currency: 'INR',
          };
        })
      );

      return res.status(200).json({
        success: true,
        data: {
          relationships: items,
          totalOutstandingMinor,
          totalOutstandingRupees: totalOutstandingMinor / 100,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'CUSTOMER_PORTAL_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/customer/shops/:shopCustomerId/statement
   * Allows customer to view their itemized transaction ledger for a specific shop
   */
  router.get('/shops/:shopCustomerId/statement', async (req: Request, res: Response) => {
    try {
      const { shopCustomerId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(shopCustomerId)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid shop customer ID.' },
        });
      }
      const customerUserId = req.user!.userId;
      const customerMobile = req.user!.mobile;

      const rel = await ShopCustomer.findOne({
        _id: shopCustomerId,
        $or: [{ customerId: customerUserId }, { customerPhone: customerMobile }],
      });

      if (!rel) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Shop relationship not found for your account.' },
        });
      }

      const credits = await CreditEntry.find({ shopCustomerId, status: 'FINALIZED' })
        .sort({ effectiveDate: -1 });

      const payments = await Payment.find({ shopCustomerId, status: 'FINALIZED' })
        .sort({ paymentDate: -1 });

      const bal = await ledgerService.calculateCustomerBalance(shopCustomerId);
      const shop = await Shop.findById(rel.shopId);

      return res.status(200).json({
        success: true,
        data: {
          shop: {
            id: shop?._id?.toString() || rel.shopId.toString(),
            name: shop?.name || 'Local Store',
            phone: shop?.phone,
            category: shop?.category,
            address: shop?.address,
          },
          relationship: {
            id: rel._id.toString(),
            customerName: rel.customerName,
            customerPhone: rel.customerPhone,
            status: rel.status,
            createdAt: rel.createdAt,
          },
          balance: bal,
          credits,
          payments,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'STATEMENT_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/me/shop-accounts/:relationshipId
   * Alias matching proposed specification
   */
  router.get('/shop-accounts/:relationshipId', async (req: Request, res: Response) => {
    try {
      const { relationshipId } = req.params;
      const customerUserId = req.user!.userId;
      const customerMobile = req.user!.mobile;

      const rel = await ShopCustomer.findOne({
        _id: relationshipId,
        $or: [{ customerId: customerUserId }, { customerPhone: customerMobile }],
      }).populate('shopId');

      if (!rel) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Relationship not found.' },
        });
      }

      const bal = await ledgerService.calculateCustomerBalance(relationshipId);
      const shop: any = rel.shopId;

      return res.status(200).json({
        success: true,
        data: {
          relationship: rel,
          shop: {
            id: shop?._id?.toString(),
            name: shop?.name,
            phone: shop?.phone,
          },
          balance: bal,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_SHOP_ACCOUNT_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/me/shop-accounts/:relationshipId/transactions
   */
  router.get('/shop-accounts/:relationshipId/transactions', async (req: Request, res: Response) => {
    try {
      const { relationshipId } = req.params;
      const customerUserId = req.user!.userId;
      const customerMobile = req.user!.mobile;

      const rel = await ShopCustomer.findOne({
        _id: relationshipId,
        $or: [{ customerId: customerUserId }, { customerPhone: customerMobile }],
      });

      if (!rel) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Relationship not found.' },
        });
      }

      const credits = await CreditEntry.find({ shopCustomerId: relationshipId, status: 'FINALIZED' }).sort({ effectiveDate: -1 });
      const payments = await Payment.find({ shopCustomerId: relationshipId, status: 'FINALIZED' }).sort({ paymentDate: -1 });

      return res.status(200).json({
        success: true,
        data: { credits, payments },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_TRANSACTIONS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/me/shop-accounts/:relationshipId/balance
   */
  router.get('/shop-accounts/:relationshipId/balance', async (req: Request, res: Response) => {
    try {
      const { relationshipId } = req.params;
      const customerUserId = req.user!.userId;
      const customerMobile = req.user!.mobile;

      const rel = await ShopCustomer.findOne({
        _id: relationshipId,
        $or: [{ customerId: customerUserId }, { customerPhone: customerMobile }],
      });

      if (!rel) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Relationship not found.' },
        });
      }

      const bal = await ledgerService.calculateCustomerBalance(relationshipId);

      return res.status(200).json({
        success: true,
        data: bal,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_BALANCE_FAILED', message: err.message },
      });
    }
  });

  return router;
}
