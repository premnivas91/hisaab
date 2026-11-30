import mongoose from 'mongoose';
import { User } from '../src/models/User';
import { Shop } from '../src/models/Shop';
import { ShopCustomer } from '../src/models/ShopCustomer';
import { CreditEntry } from '../src/models/CreditEntry';
import { Payment } from '../src/models/Payment';
import { AuditLog } from '../src/models/AuditLog';
import { FinancialLedgerService } from '../src/services/financialLedger.service';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/hisaab_financial_test';

describe('Phase 04 — Financial Models & Ledger Business Rules', () => {
  const ledgerService = new FinancialLedgerService();

  let ownerUser: any;
  let otherOwnerUser: any;
  let customerUser: any;
  let shopA: any;
  let shopB: any;
  let shopCustomerA1: any; // Customer in Shop A
  let shopCustomerB1: any; // Same customer in Shop B

  beforeAll(async () => {
    await mongoose.connect(TEST_DB_URI);
    await Promise.all([
      User.deleteMany({}),
      Shop.deleteMany({}),
      ShopCustomer.deleteMany({}),
      CreditEntry.deleteMany({}),
      Payment.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);

    // Ensure indexes are built in test MongoDB instance
    await ShopCustomer.syncIndexes();
    await CreditEntry.syncIndexes();
    await Payment.syncIndexes();

    // Setup initial users
    ownerUser = await User.create({
      mobile: '+919840011111',
      name: 'Owner Senthil',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
    });

    otherOwnerUser = await User.create({
      mobile: '+919840022222',
      name: 'Owner Ramesh',
      roles: ['SHOP_OWNER'],
      status: 'ACTIVE',
    });

    customerUser = await User.create({
      mobile: '+919840033333',
      name: 'Customer Kumar',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
    });

    // Create Shop A (Owner Senthil) and Shop B (Owner Ramesh)
    shopA = await Shop.create({
      ownerId: ownerUser._id,
      name: 'Senthil Provisions',
      status: 'ACTIVE',
    });

    shopB = await Shop.create({
      ownerId: otherOwnerUser._id,
      name: 'Ramesh Supermarket',
      status: 'ACTIVE',
    });
  });

  afterAll(async () => {
    await Promise.all([
      User.deleteMany({}),
      Shop.deleteMany({}),
      ShopCustomer.deleteMany({}),
      CreditEntry.deleteMany({}),
      Payment.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  // 1. Model Validation
  it('Validates User & Shop models', async () => {
    expect(shopA.name).toBe('Senthil Provisions');
    expect(shopA.ownerId.toString()).toBe(ownerUser._id.toString());
    expect(shopA.status).toBe('ACTIVE');

    // Invalid shop creation (missing required ownerId)
    await expect(Shop.create({ name: 'Orphan Shop' } as any)).rejects.toThrow();
  });

  // 2. ShopCustomer Relationship & Uniqueness
  it('Enforces ShopCustomer relationship uniqueness per phone and shop', async () => {
    shopCustomerA1 = await ShopCustomer.create({
      shopId: shopA._id,
      customerId: customerUser._id,
      customerPhone: customerUser.mobile,
      customerName: 'Kumar Customer',
      status: 'ACTIVE',
    });

    expect(shopCustomerA1._id).toBeDefined();

    // Duplicate creation for same phone in same shop must fail via unique index
    await expect(
      ShopCustomer.create({
        shopId: shopA._id,
        customerPhone: customerUser.mobile,
        customerName: 'Duplicate Kumar',
      })
    ).rejects.toThrow();
  });

  // 3. Multi-Shop Association
  it('Allows the same customer to be associated with multiple different shops independently', async () => {
    shopCustomerB1 = await ShopCustomer.create({
      shopId: shopB._id,
      customerId: customerUser._id,
      customerPhone: customerUser.mobile,
      customerName: 'Kumar Customer B',
      status: 'ACTIVE',
    });

    expect(shopCustomerB1.shopId.toString()).toBe(shopB._id.toString());
    expect(shopCustomerA1.shopId.toString()).toBe(shopA._id.toString());

    // Query customer across all shops
    const customerShops = await ShopCustomer.find({ customerId: customerUser._id });
    expect(customerShops).toHaveLength(2);
  });

  // 4. Credit Entry & Balance Calculation (Paise minor units)
  it('Records credit entry and calculates outstanding balance accurately in minor units', async () => {
    // Record Credit of Rs. 250.50 (25050 paise)
    const result = await ledgerService.recordCreditEntry({
      shopId: shopA._id.toString(),
      shopCustomerId: shopCustomerA1._id.toString(),
      amountMinor: 25050,
      description: 'Monthly groceries',
      actorId: ownerUser._id.toString(),
      idempotencyKey: 'tx_credit_1',
    });

    expect(result.isDuplicate).toBe(false);
    expect(result.creditEntry.amountMinor).toBe(25050);

    // Verify balance
    const balance = await ledgerService.calculateCustomerBalance(shopCustomerA1._id.toString());
    expect(balance.totalCreditMinor).toBe(25050);
    expect(balance.totalPaidMinor).toBe(0);
    expect(balance.outstandingBalanceMinor).toBe(25050);
    expect(balance.outstandingBalanceRupees).toBe(250.5);
  });

  // 5. Separate Balances Across Shops
  it('Keeps customer balances completely isolated between shops', async () => {
    // Balance in Shop A is 25050 paise
    const balanceA = await ledgerService.calculateCustomerBalance(shopCustomerA1._id.toString());
    expect(balanceA.outstandingBalanceMinor).toBe(25050);

    // Balance in Shop B must remain 0 paise
    const balanceB = await ledgerService.calculateCustomerBalance(shopCustomerB1._id.toString());
    expect(balanceB.outstandingBalanceMinor).toBe(0);
  });

  // 6. Partial Payment & Multiple Payments
  it('Handles partial payments and reduces outstanding debt accordingly', async () => {
    // Make partial payment of Rs. 100.00 (10000 paise)
    const pay1 = await ledgerService.recordPayment({
      shopId: shopA._id.toString(),
      shopCustomerId: shopCustomerA1._id.toString(),
      amountMinor: 10000,
      paymentMethod: 'UPI',
      actorId: ownerUser._id.toString(),
      idempotencyKey: 'pay_1',
    });
    expect(pay1.isDuplicate).toBe(false);

    let balance = await ledgerService.calculateCustomerBalance(shopCustomerA1._id.toString());
    expect(balance.outstandingBalanceMinor).toBe(15050); // 25050 - 10000

    // Make second payment of Rs. 50.50 (5050 paise)
    await ledgerService.recordPayment({
      shopId: shopA._id.toString(),
      shopCustomerId: shopCustomerA1._id.toString(),
      amountMinor: 5050,
      paymentMethod: 'CASH',
      actorId: ownerUser._id.toString(),
      idempotencyKey: 'pay_2',
    });

    balance = await ledgerService.calculateCustomerBalance(shopCustomerA1._id.toString());
    expect(balance.outstandingBalanceMinor).toBe(10000); // Remaining 100.00
  });

  // 7. Overpayment Protection
  it('Prevents payments exceeding the current outstanding amount', async () => {
    // Outstanding is 10000 paise. Attempting to pay 10001 paise must be rejected.
    await expect(
      ledgerService.recordPayment({
        shopId: shopA._id.toString(),
        shopCustomerId: shopCustomerA1._id.toString(),
        amountMinor: 10001,
        actorId: ownerUser._id.toString(),
      })
    ).rejects.toThrow('cannot exceed outstanding balance');
  });

  // 8. Idempotency Protection
  it('Prevents duplicate submissions using idempotency keys for credits and payments', async () => {
    // Retry credit with same key
    const duplicateCredit = await ledgerService.recordCreditEntry({
      shopId: shopA._id.toString(),
      shopCustomerId: shopCustomerA1._id.toString(),
      amountMinor: 5000,
      idempotencyKey: 'tx_credit_1',
      actorId: ownerUser._id.toString(),
    });

    expect(duplicateCredit.isDuplicate).toBe(true);
    expect(duplicateCredit.creditEntry.amountMinor).toBe(25050); // Original value preserved

    // Retry payment with same key
    const duplicatePayment = await ledgerService.recordPayment({
      shopId: shopA._id.toString(),
      shopCustomerId: shopCustomerA1._id.toString(),
      amountMinor: 1000,
      idempotencyKey: 'pay_1',
      actorId: ownerUser._id.toString(),
    });

    expect(duplicatePayment.isDuplicate).toBe(true);
    expect(duplicatePayment.payment.amountMinor).toBe(10000);
  });

  // 9. Reversals (Immutability & Correction)
  it('Supports auditable reversals without physically deleting financial records', async () => {
    // Add temporary credit of 5000 paise
    const credit = await ledgerService.recordCreditEntry({
      shopId: shopA._id.toString(),
      shopCustomerId: shopCustomerA1._id.toString(),
      amountMinor: 5000,
      actorId: ownerUser._id.toString(),
    });

    let bal = await ledgerService.calculateCustomerBalance(shopCustomerA1._id.toString());
    expect(bal.outstandingBalanceMinor).toBe(15000); // 10000 + 5000

    // Reverse the credit
    const reversed = await ledgerService.reverseCreditEntry({
      creditEntryId: credit.creditEntry._id.toString(),
      shopId: shopA._id.toString(),
      reason: 'Billed wrong customer by mistake',
      actorId: ownerUser._id.toString(),
    });

    expect(reversed.status).toBe('REVERSED');
    expect(reversed.reversalReason).toBe('Billed wrong customer by mistake');

    // Re-check balance: Must revert back to 10000 paise
    bal = await ledgerService.calculateCustomerBalance(shopCustomerA1._id.toString());
    expect(bal.outstandingBalanceMinor).toBe(10000);
  });

  // 10. Audit Record Verification
  it('Verifies that financial actions generate append-only audit trail records', async () => {
    const logs = await AuditLog.find({ shopId: shopA._id }).sort({ createdAt: -1 });
    expect(logs.length).toBeGreaterThanOrEqual(4);

    const actions = logs.map((l) => l.action);
    expect(actions).toContain('CREDIT_CREATED');
    expect(actions).toContain('PAYMENT_RECORDED');
    expect(actions).toContain('CREDIT_REVERSED');
  });

  // 11. Currency and Precision Validation
  it('Rejects negative, non-integer or unsupported currency amounts', async () => {
    // Negative amount
    await expect(
      ledgerService.recordCreditEntry({
        shopId: shopA._id.toString(),
        shopCustomerId: shopCustomerA1._id.toString(),
        amountMinor: -500,
        actorId: ownerUser._id.toString(),
      })
    ).rejects.toThrow();

    // Floating-point decimal paise
    await expect(
      ledgerService.recordCreditEntry({
        shopId: shopA._id.toString(),
        shopCustomerId: shopCustomerA1._id.toString(),
        amountMinor: 50.25 as any,
        actorId: ownerUser._id.toString(),
      })
    ).rejects.toThrow();

    // Unsupported currency (e.g. USD)
    await expect(
      ledgerService.recordCreditEntry({
        shopId: shopA._id.toString(),
        shopCustomerId: shopCustomerA1._id.toString(),
        amountMinor: 1000,
        currency: 'USD',
        actorId: ownerUser._id.toString(),
      })
    ).rejects.toThrow('Unsupported currency');
  });

  // 12. Shop Total Aggregations
  it('Calculates a shop total receivables, received payments, and net outstanding accurately', async () => {
    const shopSummary = await ledgerService.calculateShopTotalBalance(shopA._id.toString());

    expect(shopSummary.shopId).toBe(shopA._id.toString());
    expect(shopSummary.currency).toBe('INR');
    expect(shopSummary.totalReceivablesMinor).toBe(25050); // Original finalized credit
    expect(shopSummary.totalReceivedMinor).toBe(15050); // 10000 + 5050
    expect(shopSummary.netOutstandingMinor).toBe(10000);
    expect(shopSummary.netOutstandingRupees).toBe(100.0);
    expect(shopSummary.activeCustomerCount).toBe(1);
  });
});
