import mongoose, { ClientSession } from 'mongoose';
import { CreditEntry } from '../models/CreditEntry';
import { Payment } from '../models/Payment';
import { ShopCustomer } from '../models/ShopCustomer';
import { Shop } from '../models/Shop';
import { AuditLog, AuditAction } from '../models/AuditLog';
import { User } from '../models/User';
import { deliverBusinessNotifications, planCreditNotifications, planPaymentNotifications } from './businessNotifications';

export interface CustomerBalance {
  shopCustomerId: string;
  shopId: string;
  currency: string;
  totalCreditMinor: number;
  totalCreditRupees?: number;
  totalPaidMinor: number;
  totalPaidRupees?: number;
  outstandingBalanceMinor: number; // Credit - Paid
  outstandingBalanceRupees: number;
}

export interface ShopTotalBalance {
  shopId: string;
  currency: string;
  totalReceivablesMinor: number;
  totalReceivedMinor: number;
  netOutstandingMinor: number;
  netOutstandingRupees: number;
  activeCustomerCount: number;
}

export class FinancialLedgerService {
  /**
   * Helper to execute in MongoDB ACID transaction where replica set is available
   */
  async runAtomic<T>(fn: (session: ClientSession | null) => Promise<T>): Promise<T> {
    const session = await mongoose.startSession();
    try {
      session.startTransaction();
      const result = await fn(session);
      await session.commitTransaction();
      return result;
    } catch (err: any) {
      await session.abortTransaction().catch(() => undefined);
      // Fallback for standalone mongo dev instances that don't support transactions
      if (
        err.message &&
        (err.message.includes('Transaction numbers are only allowed') ||
          err.message.includes('replica set') ||
          err.message.includes('Transactions are not supported') ||
          err.message.includes('Standalone mongod') ||
          err.name === 'MongoServerSelectionError')
      ) {
        return fn(null);
      }
      throw err;
    } finally {
      session.endSession();
    }
  }

  /**
   * Record a Credit Purchase (Increases outstanding balance)
   */
  async recordCreditEntry(params: {
    shopId: string;
    shopCustomerId: string;
    amountMinor: number;
    currency?: string;
    description?: string;
    effectiveDate?: Date;
    idempotencyKey?: string;
    actorId: string;
    correlationId?: string;
  }) {
    if (params.amountMinor <= 0 || !Number.isInteger(params.amountMinor)) {
      throw new Error('Credit amount must be a positive integer in minor units (paise).');
    }

    const currency = (params.currency || 'INR').toUpperCase();
    if (currency !== 'INR') {
      throw new Error(`Unsupported currency: ${currency}. Only INR is currently supported.`);
    }

    const result = await this.runAtomic(async (session) => {
      // 1. Idempotency Check
      if (params.idempotencyKey) {
        const query = CreditEntry.findOne({ shopId: params.shopId, idempotencyKey: params.idempotencyKey });
        if (session) query.session(session);
        const existing = await query;
        if (existing) {
          return { creditEntry: existing, isDuplicate: true };
        }
      }

      // 2. Validate Shop & Customer Relationship
      const shopCustomerQuery = ShopCustomer.findOne({
        _id: params.shopCustomerId,
        shopId: params.shopId,
        status: 'ACTIVE',
      });
      if (session) shopCustomerQuery.session(session);
      const relationship = await shopCustomerQuery;
      if (!relationship) {
        throw new Error('Active shop-customer relationship not found.');
      }

      // 3. Create Entry
      const entryData = {
        shopId: new mongoose.Types.ObjectId(params.shopId),
        shopCustomerId: new mongoose.Types.ObjectId(params.shopCustomerId),
        amountMinor: params.amountMinor,
        currency,
        description: params.description,
        effectiveDate: params.effectiveDate || new Date(),
        idempotencyKey: params.idempotencyKey,
        status: 'FINALIZED',
        createdBy: new mongoose.Types.ObjectId(params.actorId),
      };

      const created = session
        ? (await CreditEntry.create([entryData], { session }))[0]
        : await CreditEntry.create(entryData);

      // 4. Record Audit Log
      await this.recordAudit({
        actorId: params.actorId,
        action: 'CREDIT_CREATED',
        entityType: 'CreditEntry',
        entityId: created._id.toString(),
        shopId: params.shopId,
        correlationId: params.correlationId,
        metadata: { amountMinor: params.amountMinor, currency },
        session,
      });

      return { creditEntry: created, isDuplicate: false };
    });
    if (!result.isDuplicate) {
      await this.notifyCredit(params, result.creditEntry._id.toString());
    }
    return result;
  }

  /**
   * Record a Payment (Reduces outstanding balance)
   * Enforces that payment cannot exceed current outstanding debt.
   */
  async recordPayment(params: {
    shopId: string;
    shopCustomerId: string;
    amountMinor: number;
    currency?: string;
    paymentMethod?: string;
    paymentReference?: string;
    paymentDate?: Date;
    idempotencyKey?: string;
    actorId: string;
    correlationId?: string;
  }) {
    if (params.amountMinor <= 0 || !Number.isInteger(params.amountMinor)) {
      throw new Error('Payment amount must be a positive integer in minor units (paise).');
    }

    const currency = (params.currency || 'INR').toUpperCase();
    if (currency !== 'INR') {
      throw new Error(`Unsupported currency: ${currency}. Only INR is currently supported.`);
    }

    const result = await this.runAtomic(async (session) => {
      // 1. Idempotency Check
      if (params.idempotencyKey) {
        const query = Payment.findOne({ shopId: params.shopId, idempotencyKey: params.idempotencyKey });
        if (session) query.session(session);
        const existing = await query;
        if (existing) {
          return { payment: existing, isDuplicate: true };
        }
      }

      // 2. Validate Shop & Customer Relationship
      const shopCustomerQuery = ShopCustomer.findOne({
        _id: params.shopCustomerId,
        shopId: params.shopId,
        status: 'ACTIVE',
      });
      if (session) shopCustomerQuery.session(session);
      const relationship = await shopCustomerQuery;
      if (!relationship) {
        throw new Error('Active shop-customer relationship not found.');
      }

      // 3. Outstanding Balance Verification
      const balance = await this.calculateCustomerBalance(params.shopCustomerId, session);
      if (params.amountMinor > balance.outstandingBalanceMinor) {
        throw new Error(
          `Payment amount (${params.amountMinor} paise) cannot exceed outstanding balance (${balance.outstandingBalanceMinor} paise).`
        );
      }

      // 4. Create Payment
      const paymentData = {
        shopId: new mongoose.Types.ObjectId(params.shopId),
        shopCustomerId: new mongoose.Types.ObjectId(params.shopCustomerId),
        amountMinor: params.amountMinor,
        currency,
        paymentMethod: params.paymentMethod || 'CASH',
        paymentReference: params.paymentReference,
        paymentDate: params.paymentDate || new Date(),
        idempotencyKey: params.idempotencyKey,
        status: 'FINALIZED',
        receivedBy: new mongoose.Types.ObjectId(params.actorId),
      };

      const created = session
        ? (await Payment.create([paymentData], { session }))[0]
        : await Payment.create(paymentData);

      // 5. Record Audit Log
      await this.recordAudit({
        actorId: params.actorId,
        action: 'PAYMENT_RECORDED',
        entityType: 'Payment',
        entityId: created._id.toString(),
        shopId: params.shopId,
        correlationId: params.correlationId,
        metadata: { amountMinor: params.amountMinor, currency },
        session,
      });

      return { payment: created, isDuplicate: false };
    });
    if (!result.isDuplicate) {
      await this.notifyPayment(params, result.payment._id.toString());
    }
    return result;
  }

  private async notifyCredit(
    params: { shopId: string; shopCustomerId: string; amountMinor: number; description?: string; actorId: string },
    creditId: string,
  ) {
    try {
      const shop = await Shop.findById(params.shopId);
      const relation = await ShopCustomer.findById(params.shopCustomerId);
      const customer = relation?.customerId ? await User.findById(relation.customerId) : null;
      const owner = shop ? await User.findById(shop.ownerId) : null;
      await deliverBusinessNotifications(planCreditNotifications({
        committed: true,
        duplicate: false,
        creditId,
        amountMinor: params.amountMinor,
        shopName: shop?.name || 'Shop',
        description: params.description,
        actorId: params.actorId,
        customerUserId: customer?._id.toString(),
        customerStatus: customer?.status,
        ownerUserId: owner?._id.toString(),
        ownerStatus: owner?.status,
      }));
    } catch {
      // A notification failure must not change the saved credit entry.
    }
  }

  private async notifyPayment(
    params: { shopId: string; shopCustomerId: string; amountMinor: number; actorId: string },
    paymentId: string,
  ) {
    try {
      const shop = await Shop.findById(params.shopId);
      const relation = await ShopCustomer.findById(params.shopCustomerId);
      const customer = relation?.customerId ? await User.findById(relation.customerId) : null;
      const owner = shop ? await User.findById(shop.ownerId) : null;
      const balance = await this.calculateCustomerBalance(params.shopCustomerId);
      await deliverBusinessNotifications(planPaymentNotifications({
        committed: true,
        duplicate: false,
        paymentId,
        amountMinor: params.amountMinor,
        outstandingAfterMinor: balance.outstandingBalanceMinor,
        shopName: shop?.name || 'Shop',
        actorId: params.actorId,
        customerUserId: customer?._id.toString(),
        customerStatus: customer?.status,
        ownerUserId: owner?._id.toString(),
        ownerStatus: owner?.status,
      }));
    } catch {
      // A notification failure must not change the saved payment.
    }
  }

  /**
   * Reverse a finalized Credit Entry (Preserves record and logs audit)
   */
  async reverseCreditEntry(params: {
    creditEntryId: string;
    shopId: string;
    reason: string;
    actorId: string;
    correlationId?: string;
  }) {
    return this.runAtomic(async (session) => {
      const query = CreditEntry.findOne({ _id: params.creditEntryId, shopId: params.shopId });
      if (session) query.session(session);
      const entry = await query;

      if (!entry) throw new Error('Credit entry not found.');
      if (entry.status !== 'FINALIZED') throw new Error(`Cannot reverse entry with status ${entry.status}.`);

      // Balance safety: Reversing credit must not cause outstanding balance to drop below zero
      const balance = await this.calculateCustomerBalance(entry.shopCustomerId.toString(), session);
      if (balance.outstandingBalanceMinor - entry.amountMinor < 0) {
        throw new Error('Reversing this credit entry would cause a negative customer balance.');
      }

      entry.status = 'REVERSED';
      entry.reversalReason = params.reason;
      entry.reversedAt = new Date();
      entry.reversedBy = new mongoose.Types.ObjectId(params.actorId);
      await entry.save({ session: session || undefined });

      await this.recordAudit({
        actorId: params.actorId,
        action: 'CREDIT_REVERSED',
        entityType: 'CreditEntry',
        entityId: entry._id.toString(),
        shopId: params.shopId,
        reason: params.reason,
        correlationId: params.correlationId,
        session,
      });

      return entry;
    });
  }

  /**
   * Reverse a finalized Payment
   */
  async reversePayment(params: {
    paymentId: string;
    shopId: string;
    reason: string;
    actorId: string;
    correlationId?: string;
  }) {
    return this.runAtomic(async (session) => {
      const query = Payment.findOne({ _id: params.paymentId, shopId: params.shopId });
      if (session) query.session(session);
      const payment = await query;

      if (!payment) throw new Error('Payment record not found.');
      if (payment.status !== 'FINALIZED') throw new Error(`Cannot reverse payment with status ${payment.status}.`);

      payment.status = 'REVERSED';
      payment.reversalReason = params.reason;
      payment.reversedAt = new Date();
      payment.reversedBy = new mongoose.Types.ObjectId(params.actorId);
      await payment.save({ session: session || undefined });

      await this.recordAudit({
        actorId: params.actorId,
        action: 'PAYMENT_REVERSED',
        entityType: 'Payment',
        entityId: payment._id.toString(),
        shopId: params.shopId,
        reason: params.reason,
        correlationId: params.correlationId,
        session,
      });

      return payment;
    });
  }

  /**
   * Edit / Correct a finalized Credit Entry
   * Validates that new credit amount does not breach zero-balance floor (outstanding balance >= 0).
   * Supports optimistic concurrency check via expectedVersion.
   */
  async updateCreditEntry(params: {
    creditEntryId: string;
    shopId: string;
    actorId: string;
    amountMinor?: number;
    description?: string;
    effectiveDate?: Date;
    reason?: string;
    expectedVersion?: number;
    correlationId?: string;
  }) {
    if (params.amountMinor !== undefined && (params.amountMinor <= 0 || !Number.isInteger(params.amountMinor))) {
      throw new Error('Credit amount must be a positive integer in minor units (paise).');
    }

    return this.runAtomic(async (session) => {
      const query = CreditEntry.findOne({ _id: params.creditEntryId, shopId: params.shopId });
      if (session) query.session(session);
      const entry = await query;

      if (!entry) throw new Error('Credit entry not found.');
      if (entry.status !== 'FINALIZED') {
        throw new Error(`Cannot edit credit entry with status ${entry.status}. Only finalized entries can be edited.`);
      }

      // Optimistic concurrency check
      if (params.expectedVersion !== undefined && (entry as any).__v !== params.expectedVersion) {
        throw new Error('Transaction was modified by another process. Please reload and try again.');
      }

      const prevAmountMinor = entry.amountMinor;
      const prevDescription = entry.description;
      const prevEffectiveDate = entry.effectiveDate;

      // If amount is changing, verify outstanding balance safety
      if (params.amountMinor !== undefined && params.amountMinor !== prevAmountMinor) {
        const balance = await this.calculateCustomerBalance(entry.shopCustomerId.toString(), session);
        const diffMinor = params.amountMinor - prevAmountMinor;
        const projectedBalance = balance.outstandingBalanceMinor + diffMinor;

        if (projectedBalance < 0) {
          throw new Error(
            `Reducing credit amount by ₹${(Math.abs(diffMinor) / 100).toFixed(2)} would cause a negative customer balance (₹${(projectedBalance / 100).toFixed(2)}).`
          );
        }

        entry.amountMinor = params.amountMinor;
      }

      if (params.description !== undefined) {
        entry.description = params.description.trim();
      }

      if (params.effectiveDate !== undefined) {
        entry.effectiveDate = params.effectiveDate;
      }

      entry.updatedBy = new mongoose.Types.ObjectId(params.actorId);
      await entry.save({ session: session || undefined });

      // Audit Log for the update
      await this.recordAudit({
        actorId: params.actorId,
        action: 'CREDIT_UPDATED',
        entityType: 'CreditEntry',
        entityId: entry._id.toString(),
        shopId: params.shopId,
        reason: params.reason,
        correlationId: params.correlationId,
        metadata: {
          previousAmountMinor: prevAmountMinor,
          newAmountMinor: entry.amountMinor,
          previousDescription: prevDescription,
          newDescription: entry.description,
          previousDate: prevEffectiveDate.toISOString(),
          newDate: entry.effectiveDate.toISOString(),
        },
        session,
      });

      const updatedBalance = await this.calculateCustomerBalance(entry.shopCustomerId.toString(), session);

      return {
        creditEntry: entry,
        balance: updatedBalance,
      };
    });
  }

  /**
   * Edit / Correct a finalized Payment
   * Validates that new payment amount does not exceed total credit or produce a negative balance.
   * Supports optimistic concurrency check via expectedVersion.
   */
  async updatePayment(params: {
    paymentId: string;
    shopId: string;
    actorId: string;
    amountMinor?: number;
    paymentMethod?: string;
    paymentReference?: string;
    paymentDate?: Date;
    reason?: string;
    expectedVersion?: number;
    correlationId?: string;
  }) {
    if (params.amountMinor !== undefined && (params.amountMinor <= 0 || !Number.isInteger(params.amountMinor))) {
      throw new Error('Payment amount must be a positive integer in minor units (paise).');
    }

    return this.runAtomic(async (session) => {
      const query = Payment.findOne({ _id: params.paymentId, shopId: params.shopId });
      if (session) query.session(session);
      const payment = await query;

      if (!payment) throw new Error('Payment record not found.');
      if (payment.status !== 'FINALIZED') {
        throw new Error(`Cannot edit payment with status ${payment.status}. Only finalized payments can be edited.`);
      }

      // Optimistic concurrency check
      if (params.expectedVersion !== undefined && (payment as any).__v !== params.expectedVersion) {
        throw new Error('Transaction was modified by another process. Please reload and try again.');
      }

      const prevAmountMinor = payment.amountMinor;
      const prevPaymentMethod = payment.paymentMethod;
      const prevPaymentReference = payment.paymentReference;
      const prevPaymentDate = payment.paymentDate;

      // If amount is changing, verify outstanding balance safety
      if (params.amountMinor !== undefined && params.amountMinor !== prevAmountMinor) {
        const balance = await this.calculateCustomerBalance(payment.shopCustomerId.toString(), session);
        // Note: increasing payment reduces outstanding balance, so diff is negative on balance
        const diffMinor = params.amountMinor - prevAmountMinor;
        const projectedBalance = balance.outstandingBalanceMinor - diffMinor;

        if (projectedBalance < 0) {
          throw new Error(
            `Increasing payment amount by ₹${(diffMinor / 100).toFixed(2)} would exceed outstanding balance, resulting in negative balance (₹${(projectedBalance / 100).toFixed(2)}).`
          );
        }

        payment.amountMinor = params.amountMinor;
      }

      if (params.paymentMethod !== undefined) {
        payment.paymentMethod = params.paymentMethod.trim();
      }

      if (params.paymentReference !== undefined) {
        payment.paymentReference = params.paymentReference?.trim();
      }

      if (params.paymentDate !== undefined) {
        payment.paymentDate = params.paymentDate;
      }

      payment.updatedBy = new mongoose.Types.ObjectId(params.actorId);
      await payment.save({ session: session || undefined });

      // Audit Log for the update
      await this.recordAudit({
        actorId: params.actorId,
        action: 'PAYMENT_UPDATED',
        entityType: 'Payment',
        entityId: payment._id.toString(),
        shopId: params.shopId,
        reason: params.reason,
        correlationId: params.correlationId,
        metadata: {
          previousAmountMinor: prevAmountMinor,
          newAmountMinor: payment.amountMinor,
          previousPaymentMethod: prevPaymentMethod,
          newPaymentMethod: payment.paymentMethod,
          previousReference: prevPaymentReference,
          newReference: payment.paymentReference,
          previousDate: prevPaymentDate.toISOString(),
          newDate: payment.paymentDate.toISOString(),
        },
        session,
      });

      const updatedBalance = await this.calculateCustomerBalance(payment.shopCustomerId.toString(), session);

      return {
        payment,
        balance: updatedBalance,
      };
    });
  }

  /**
   * Calculate Balance for one shop-customer relationship
   * Formula: Outstanding = Sum(Finalized Credit Entries) - Sum(Finalized Payments)
   */
  async calculateCustomerBalance(shopCustomerId: string, session?: ClientSession | null): Promise<CustomerBalance> {
    const scQuery = ShopCustomer.findById(shopCustomerId);
    if (session) scQuery.session(session);
    const relationship = await scQuery;
    if (!relationship) {
      throw new Error('Shop customer relationship not found.');
    }

    const creditQuery = CreditEntry.aggregate([
      {
        $match: {
          shopCustomerId: new mongoose.Types.ObjectId(shopCustomerId),
          status: 'FINALIZED',
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amountMinor' },
        },
      },
    ]);
    if (session) creditQuery.session(session);
    const creditRes = await creditQuery;
    const totalCreditMinor = creditRes[0]?.total || 0;

    const paymentQuery = Payment.aggregate([
      {
        $match: {
          shopCustomerId: new mongoose.Types.ObjectId(shopCustomerId),
          status: 'FINALIZED',
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amountMinor' },
        },
      },
    ]);
    if (session) paymentQuery.session(session);
    const paymentRes = await paymentQuery;
    const totalPaidMinor = paymentRes[0]?.total || 0;

    const outstandingBalanceMinor = totalCreditMinor - totalPaidMinor;

    return {
      shopCustomerId,
      shopId: relationship.shopId.toString(),
      currency: 'INR',
      totalCreditMinor,
      totalCreditRupees: totalCreditMinor / 100,
      totalPaidMinor,
      totalPaidRupees: totalPaidMinor / 100,
      outstandingBalanceMinor,
      outstandingBalanceRupees: outstandingBalanceMinor / 100,
    };
  }

  /**
   * Calculate Shop Total Balance
   */
  async calculateShopTotalBalance(shopId: string, session?: ClientSession | null): Promise<ShopTotalBalance> {
    const shopQuery = Shop.findById(shopId);
    if (session) shopQuery.session(session);
    const shop = await shopQuery;
    if (!shop) throw new Error('Shop not found.');

    const creditQuery = CreditEntry.aggregate([
      {
        $match: {
          shopId: new mongoose.Types.ObjectId(shopId),
          status: 'FINALIZED',
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amountMinor' },
        },
      },
    ]);
    if (session) creditQuery.session(session);
    const creditRes = await creditQuery;
    const totalReceivablesMinor = creditRes[0]?.total || 0;

    const paymentQuery = Payment.aggregate([
      {
        $match: {
          shopId: new mongoose.Types.ObjectId(shopId),
          status: 'FINALIZED',
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amountMinor' },
        },
      },
    ]);
    if (session) paymentQuery.session(session);
    const paymentRes = await paymentQuery;
    const totalReceivedMinor = paymentRes[0]?.total || 0;

    const customerCountQuery = ShopCustomer.countDocuments({
      shopId: new mongoose.Types.ObjectId(shopId),
      status: 'ACTIVE',
    });
    if (session) customerCountQuery.session(session);
    const activeCustomerCount = await customerCountQuery;

    const netOutstandingMinor = totalReceivablesMinor - totalReceivedMinor;

    return {
      shopId,
      currency: 'INR',
      totalReceivablesMinor,
      totalReceivedMinor,
      netOutstandingMinor,
      netOutstandingRupees: netOutstandingMinor / 100,
      activeCustomerCount,
    };
  }

  /**
   * Internal audit log helper
   */
  private async recordAudit(params: {
    actorId: string;
    action: AuditAction;
    entityType: 'CreditEntry' | 'Payment' | 'ShopCustomer' | 'Shop' | 'User';
    entityId: string;
    shopId?: string;
    reason?: string;
    metadata?: Record<string, any>;
    correlationId?: string;
    session?: ClientSession | null;
  }) {
    const logData = {
      actorId: new mongoose.Types.ObjectId(params.actorId),
      action: params.action,
      entityType: params.entityType,
      entityId: new mongoose.Types.ObjectId(params.entityId),
      shopId: params.shopId ? new mongoose.Types.ObjectId(params.shopId) : undefined,
      reason: params.reason,
      metadata: params.metadata,
      correlationId: params.correlationId,
    };

    if (params.session) {
      await AuditLog.create([logData], { session: params.session });
    } else {
      await AuditLog.create(logData);
    }
  }
}
