import { Router, Request, Response } from 'express';
import { ShopCustomer } from '../models/ShopCustomer';
import { Shop } from '../models/Shop';
import { CreditEntry } from '../models/CreditEntry';
import { Payment } from '../models/Payment';
import { authenticate } from '../middleware/auth';
import { FinancialLedgerService } from '../services/financialLedger.service';

export function createCustomerPortalRouter(): Router {
  const router = Router();
  const ledgerService = new FinancialLedgerService();
  router.use(authenticate);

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
