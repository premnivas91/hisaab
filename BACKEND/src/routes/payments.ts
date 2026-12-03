import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { Payment } from '../models/Payment';
import { Shop } from '../models/Shop';
import { authenticate, requireShopOwner } from '../middleware/auth';
import { transactionRateLimiter } from '../middleware/rateLimit';
import { FinancialLedgerService } from '../services/financialLedger.service';
import { CustomerIdentityService } from '../services/customerIdentity.service';

export function createPaymentRouter(): Router {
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
   * POST /api/v1/shops/:shopId/payments
   * Records a payment against an outstanding balance
   */
  router.post('/:shopId/payments', transactionRateLimiter, async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;
      const {
        shopCustomerId,
        newCustomer,
        amountMinor,
        currency,
        paymentMethod,
        paymentReference,
        paymentDate,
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
        source: 'RECORD_PAYMENT',
      });

      const resolvedShopCustomerId = customer._id.toString();

      const result = await ledgerService.recordPayment({
        shopId,
        shopCustomerId: resolvedShopCustomerId,
        amountMinor,
        currency,
        paymentMethod,
        paymentReference,
        paymentDate: paymentDate ? new Date(paymentDate) : undefined,
        idempotencyKey,
        actorId: ownerId,
      });

      const balance = await ledgerService.calculateCustomerBalance(resolvedShopCustomerId);

      return res.status(result.isDuplicate ? 200 : 201).json({
        success: true,
        data: {
          payment: result.payment,
          customer,
          isDuplicate: result.isDuplicate,
          balance,
        },
        message: result.isDuplicate ? 'Duplicate payment identified. Existing record returned.' : 'Payment recorded successfully.',
      });
    } catch (err: any) {
      const status = err.statusCode || 400;
      return res.status(status).json({
        success: false,
        error: { code: err.code || 'PAYMENT_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/shops/:shopId/payments
   * Lists payments with pagination
   */
  router.get('/:shopId/payments', async (req: Request, res: Response) => {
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
        query.paymentDate = {};
        if (startDate) query.paymentDate.$gte = new Date(startDate as string);
        if (endDate) query.paymentDate.$lte = new Date(endDate as string);
      }

      const total = await Payment.countDocuments(query);
      const items = await Payment.find(query)
        .sort({ paymentDate: -1, createdAt: -1 })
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
        error: { code: 'FETCH_PAYMENTS_FAILED', message: err.message },
      });
    }
  });

  /**
   * PUT /api/v1/shops/:shopId/payments/:paymentId
   * Updates an existing finalized payment entry
   */
  const handleUpdatePayment = async (req: Request, res: Response) => {
    try {
      const { shopId, paymentId } = req.params;
      const ownerId = req.user!.userId;
      const { amountMinor, paymentMethod, paymentReference, paymentDate, reason, expectedVersion } = req.body;

      if (!await verifyShopOwnership(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized to edit payments for this shop.' },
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

      const result = await ledgerService.updatePayment({
        paymentId,
        shopId,
        actorId: ownerId,
        amountMinor,
        paymentMethod,
        paymentReference,
        paymentDate: paymentDate ? new Date(paymentDate) : undefined,
        reason,
        expectedVersion,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Payment updated successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_FAILED', message: err.message },
      });
    }
  };

  router.put('/:shopId/payments/:paymentId', transactionRateLimiter, handleUpdatePayment);
  router.patch('/:shopId/payments/:paymentId', transactionRateLimiter, handleUpdatePayment);

  /**
   * POST /api/v1/shops/:shopId/payments/:paymentId/reverse
   * Reverses a finalized payment
   */
  router.post('/:shopId/payments/:paymentId/reverse', transactionRateLimiter, async (req: Request, res: Response) => {
    try {
      const { shopId, paymentId } = req.params;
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

      const reversed = await ledgerService.reversePayment({
        paymentId,
        shopId,
        reason,
        actorId: ownerId,
      });

      const balance = await ledgerService.calculateCustomerBalance(reversed.shopCustomerId.toString());

      return res.status(200).json({
        success: true,
        data: {
          payment: reversed,
          balance,
        },
        message: 'Payment reversed successfully.',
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
