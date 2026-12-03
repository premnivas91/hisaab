import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { CreditEntry } from '../models/CreditEntry';
import { Shop } from '../models/Shop';
import { ShopCustomer } from '../models/ShopCustomer';
import { User } from '../models/User';
import { AuditLog } from '../models/AuditLog';
import { authenticate, requireShopOwner } from '../middleware/auth';
import { transactionRateLimiter } from '../middleware/rateLimit';
import { safeErrorMessage } from '../middleware/securityHardening';
import { normalizePhoneNumber, formatDisplayPhone } from '../utils/security';
import { FinancialLedgerService } from '../services/financialLedger.service';
import { CustomerIdentityService } from '../services/customerIdentity.service';

export function createCreditRouter(): Router {
  const router = Router();
  const ledgerService = new FinancialLedgerService();
  const identityService = new CustomerIdentityService();
  router.use(authenticate);
  router.use(requireShopOwner());

  async function verifyShopOwnership(shopId: string, ownerId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(shopId)) return false;
    const shop = await Shop.findById(shopId);
    return !!(shop && shop.ownerId.toString() === ownerId);
  }

  /**
   * POST /api/v1/shops/:shopId/credits
   * Records a credit entry
   */
  router.post('/:shopId/credits', transactionRateLimiter, async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;
      const {
        shopCustomerId,
        newCustomer,
        amountMinor,
        currency,
        description,
        effectiveDate,
        idempotencyKey,
      } = req.body;

      const { customer, isNew } = await identityService.resolveOrCreateShopCustomer({
        shopId,
        ownerId,
        shopCustomerId,
        phone: req.body.phone || req.body.customerPhone,
        name: req.body.name || req.body.customerName,
        address: req.body.address,
        notes: req.body.notes,
        newCustomer,
        source: 'GIVE_CREDIT',
      });

      const resolvedShopCustomerId = customer._id.toString();

      const result = await ledgerService.recordCreditEntry({
        shopId,
        shopCustomerId: resolvedShopCustomerId,
        amountMinor,
        currency,
        description,
        effectiveDate: effectiveDate ? new Date(effectiveDate) : undefined,
        idempotencyKey,
        actorId: ownerId,
      });

      // Fetch fresh balance after creation
      const balance = await ledgerService.calculateCustomerBalance(resolvedShopCustomerId);

      return res.status(result.isDuplicate ? 200 : 201).json({
        success: true,
        data: {
          creditEntry: result.creditEntry,
          customer,
          isDuplicate: result.isDuplicate,
          balance,
        },
        message: result.isDuplicate ? 'Duplicate request identified. Existing entry returned.' : 'Credit entry recorded successfully.',
      });
    } catch (err: any) {
      const status = err.statusCode || 400;
      return res.status(status).json({
        success: false,
        error: { code: err.code || 'CREDIT_ENTRY_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/shops/:shopId/credits
   * Lists credit history with pagination and date filter
   */
  router.get('/:shopId/credits', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;
      const { shopCustomerId, startDate, endDate } = req.query;
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));

      if (!await verifyShopOwnership(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized access.' },
        });
      }

      const query: any = { shopId };
      if (shopCustomerId !== undefined) {
        if (typeof shopCustomerId !== 'string' || !mongoose.Types.ObjectId.isValid(shopCustomerId)) {
          return res.status(400).json({
            success: false,
            error: { code: 'INVALID_ID', message: 'Invalid shopCustomerId.' },
          });
        }
        query.shopCustomerId = shopCustomerId;
      }
      if (startDate || endDate) {
        query.effectiveDate = {};
        if (startDate) query.effectiveDate.$gte = new Date(startDate as string);
        if (endDate) query.effectiveDate.$lte = new Date(endDate as string);
      }

      const total = await CreditEntry.countDocuments(query);
      const items = await CreditEntry.find(query)
        .sort({ effectiveDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit);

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
        error: { code: 'FETCH_CREDITS_FAILED', message: err.message },
      });
    }
  });

  /**
   * PUT /api/v1/shops/:shopId/credits/:creditId
   * Updates an existing finalized credit entry
   */
  const handleUpdateCredit = async (req: Request, res: Response) => {
    try {
      const { shopId, creditId } = req.params;
      const ownerId = req.user!.userId;
      const { amountMinor, description, effectiveDate, reason, expectedVersion } = req.body;

      if (!await verifyShopOwnership(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized to edit credits for this shop.' },
        });
      }

      if (amountMinor !== undefined) {
        if (typeof amountMinor !== 'number' || amountMinor <= 0 || !Number.isInteger(amountMinor)) {
          return res.status(400).json({
            success: false,
            error: { code: 'INVALID_INPUT', message: 'Amount must be a positive integer in minor units (paise).' },
          });
        }
      }

      const result = await ledgerService.updateCreditEntry({
        creditEntryId: creditId,
        shopId,
        actorId: ownerId,
        amountMinor,
        description,
        effectiveDate: effectiveDate ? new Date(effectiveDate) : undefined,
        reason,
        expectedVersion,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Credit entry updated successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_FAILED', message: err.message },
      });
    }
  };

  router.put('/:shopId/credits/:creditId', transactionRateLimiter, handleUpdateCredit);
  router.patch('/:shopId/credits/:creditId', transactionRateLimiter, handleUpdateCredit);

  /**
   * POST /api/v1/shops/:shopId/credits/:creditId/reverse
   * Reverses a finalized credit entry
   */
  router.post('/:shopId/credits/:creditId/reverse', transactionRateLimiter, async (req: Request, res: Response) => {
    try {
      const { shopId, creditId } = req.params;
      const ownerId = req.user!.userId;
      const { reason } = req.body;

      if (!await verifyShopOwnership(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized.' },
        });
      }

      if (!reason || typeof reason !== 'string') {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'Reversal reason is required.' },
        });
      }

      const reversed = await ledgerService.reverseCreditEntry({
        creditEntryId: creditId,
        shopId,
        reason,
        actorId: ownerId,
      });

      const balance = await ledgerService.calculateCustomerBalance(reversed.shopCustomerId.toString());

      return res.status(200).json({
        success: true,
        data: {
          creditEntry: reversed,
          balance,
        },
        message: 'Credit entry reversed successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'REVERSAL_FAILED', message: err.message },
      });
    }
  });

  return router;
}
