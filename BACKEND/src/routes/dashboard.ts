import { Router, Request, Response } from 'express';
import { Shop } from '../models/Shop';
import { CreditEntry } from '../models/CreditEntry';
import { Payment } from '../models/Payment';
import { ShopCustomer } from '../models/ShopCustomer';
import { authenticate, requireShopOwner } from '../middleware/auth';
import { FinancialLedgerService } from '../services/financialLedger.service';

export function createDashboardRouter(): Router {
  const router = Router();
  const ledgerService = new FinancialLedgerService();
  router.use(authenticate);
  router.use(requireShopOwner());

  /**
   * GET /api/v1/shops/:shopId/dashboard
   * Returns comprehensive shop overview: metrics, total balance, recent transactions
   */
  router.get('/:shopId/dashboard', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;

      const shop = await Shop.findById(shopId);
      if (!shop || shop.ownerId.toString() !== ownerId) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized access to shop metrics.' },
        });
      }

      // 1. Calculate running balances
      const totals = await ledgerService.calculateShopTotalBalance(shopId);

      // 2. Fetch recent transactions (Credits + Payments)
      const recentCredits = await CreditEntry.find({ shopId })
        .sort({ effectiveDate: -1, createdAt: -1 })
        .limit(10)
        .populate('shopCustomerId', 'customerName');

      const recentPayments = await Payment.find({ shopId })
        .sort({ paymentDate: -1, createdAt: -1 })
        .limit(10)
        .populate('shopCustomerId', 'customerName');

      const combined = [
        ...recentCredits.map((c: any) => ({
          id: c._id.toString(),
          type: 'CREDIT' as const,
          amountMinor: c.amountMinor,
          customerName: c.shopCustomerId?.customerName || 'Customer',
          effectiveDate: c.effectiveDate.toISOString(),
          status: c.status,
          sortTime: new Date(c.effectiveDate).getTime(),
        })),
        ...recentPayments.map((p: any) => ({
          id: p._id.toString(),
          type: 'PAYMENT' as const,
          amountMinor: p.amountMinor,
          customerName: p.shopCustomerId?.customerName || 'Customer',
          effectiveDate: p.paymentDate.toISOString(),
          status: p.status,
          sortTime: new Date(p.paymentDate).getTime(),
        })),
      ]
        .sort((a, b) => b.sortTime - a.sortTime)
        .slice(0, 15);

      return res.status(200).json({
        success: true,
        data: {
          shop,
          currency: totals.currency,
          totalReceivablesMinor: totals.totalReceivablesMinor,
          totalReceivedMinor: totals.totalReceivedMinor,
          netOutstandingMinor: totals.netOutstandingMinor,
          netOutstandingRupees: totals.netOutstandingRupees,
          activeCustomerCount: totals.activeCustomerCount,
          recentTransactions: combined,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'DASHBOARD_FAILED', message: err.message },
      });
    }
  });

  return router;
}
