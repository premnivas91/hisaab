import { ShopCustomer } from '../models/ShopCustomer';
import { CreditEntry } from '../models/CreditEntry';
import { Payment } from '../models/Payment';

export interface ReconciliationDiscrepancy {
  shopCustomerId: string;
  shopId: string;
  customerId: string;
  recordedBalance: number;
  calculatedBalance: number;
  discrepancy: number;
}

/**
 * Background Job: Periodic Ledger Reconciliation
 * Recalculates total credits and payments for all active customer ledgers
 * and detects discrepancies without altering balances destructively.
 */
export async function runLedgerReconciliationJob(): Promise<{
  scannedCount: number;
  discrepancyCount: number;
  discrepancies: ReconciliationDiscrepancy[];
}> {
  const shopCustomers = await ShopCustomer.find({ status: { $ne: 'ARCHIVED' } });
  const discrepancies: ReconciliationDiscrepancy[] = [];

  for (const sc of shopCustomers) {
    const credits = await CreditEntry.find({
      shopId: sc.shopId,
      shopCustomerId: sc._id,
      status: 'FINALIZED',
    });

    const payments = await Payment.find({
      shopId: sc.shopId,
      shopCustomerId: sc._id,
      status: 'FINALIZED',
    });

    const sumCreditsMinor = credits.reduce((sum, c) => sum + (c.amountMinor || 0), 0);
    const sumPaymentsMinor = payments.reduce((sum, p) => sum + (p.amountMinor || 0), 0);
    const netBalanceMinor = sumCreditsMinor - sumPaymentsMinor;

    const recordedBalance = (sc as any).currentBalance || 0;
    const diff = Math.abs(netBalanceMinor - recordedBalance);
    if (diff > 0.01) {
      discrepancies.push({
        shopCustomerId: sc._id.toString(),
        shopId: sc.shopId.toString(),
        customerId: sc.customerId ? sc.customerId.toString() : '',
        recordedBalance,
        calculatedBalance: netBalanceMinor,
        discrepancy: diff,
      });
    }
  }

  return {
    scannedCount: shopCustomers.length,
    discrepancyCount: discrepancies.length,
    discrepancies,
  };
}
