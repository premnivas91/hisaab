import mongoose, { ClientSession } from 'mongoose';
import { ShopCustomer, IShopCustomer } from '../models/ShopCustomer';
import { User, IUser } from '../models/User';
import { Shop } from '../models/Shop';
import { AuditLog } from '../models/AuditLog';
import { normalizePhoneNumber, formatDisplayPhone } from '../utils/security';

export interface CustomerLinkingResult {
  linkedCount: number;
  alreadyLinkedCount: number;
  ambiguousCount: number;
  shopCustomerIds: string[];
  ambiguousIds: string[];
}

export interface ResolveOrCreateShopCustomerParams {
  shopId: string;
  ownerId: string;
  shopCustomerId?: string;
  phone?: string;
  name?: string;
  address?: string;
  notes?: string;
  newCustomer?: {
    phone: string;
    name?: string;
    address?: string;
    notes?: string;
  };
  source: 'GIVE_CREDIT' | 'RECORD_PAYMENT' | 'CUSTOMER_MANAGEMENT';
}

export class CustomerIdentityService {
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
      // Fallback for standalone mongo dev/test instances that don't support multi-doc transactions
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
   * Atomically and idempotently links all eligible provisional ShopCustomer records
   * associated with a verified phone number to the authenticated User account.
   *
   * Critical financial preservation invariants:
   * 1. Never alters, copies, deletes, or recreates historical CreditEntry or Payment records.
   * 2. Preserves shop-tenant segregation (each shop maintains its distinct ShopCustomer ID).
   * 3. Prevents ambiguous or conflicting identity overwrites (never reassigns records claimed by another user).
   * 4. Idempotent across multiple signup retries or concurrent verify calls.
   * 5. Supports optional name update during signup, preserving original customer name by default.
   */
  async linkProvisionalCustomersToUser(
    userId: string,
    verifiedMobile: string,
    updatedName?: string
  ): Promise<CustomerLinkingResult> {
    const normalizedMobile = normalizePhoneNumber(verifiedMobile);
    if (!normalizedMobile) {
      throw new Error(`Cannot link customer identities: Invalid phone number format '${verifiedMobile}'.`);
    }

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error(`Cannot link customer identities: Invalid user ID '${userId}'.`);
    }

    const userObjId = new mongoose.Types.ObjectId(userId);

    return this.runAtomic(async (session) => {
      // 1. Verify User exists and is active
      const userQuery = User.findById(userObjId);
      if (session) userQuery.session(session);
      const user = await userQuery;

      if (!user) {
        throw new Error(`User '${userId}' not found.`);
      }

      if (user.mobile !== normalizedMobile) {
        throw new Error(
          `Security violation: User mobile '${user.mobile}' does not match verified number '${normalizedMobile}'.`
        );
      }

      // 2. Query all customer records matching the normalized mobile
      const customerQuery = ShopCustomer.find({ customerPhone: normalizedMobile });
      if (session) customerQuery.session(session);
      const customerRecords = await customerQuery;

      const result: CustomerLinkingResult = {
        linkedCount: 0,
        alreadyLinkedCount: 0,
        ambiguousCount: 0,
        shopCustomerIds: [],
        ambiguousIds: [],
      };

      // Handle optional name update or retain original customer name by default
      const trimmedUpdatedName = typeof updatedName === 'string' ? updatedName.trim() : '';
      if (trimmedUpdatedName) {
        if (trimmedUpdatedName.length < 2 || trimmedUpdatedName.length > 100) {
          throw new Error('Updated name must be between 2 and 100 characters.');
        }
        user.name = trimmedUpdatedName;
        await user.save({ session: session || undefined });
      } else if (!user.name && customerRecords.length > 0) {
        // Retain original name from existing provisional record if user profile has none
        const firstNamed = customerRecords.find(
          (c) => c.customerName && c.customerName.trim().length > 0 && !c.customerName.startsWith('Customer ')
        );
        if (firstNamed) {
          user.name = firstNamed.customerName.trim();
          await user.save({ session: session || undefined });
        }
      }

      if (customerRecords.length === 0) {
        return result;
      }

      const now = new Date();

      for (const record of customerRecords) {
        const recordIdStr = record._id.toString();

        // Scenario A: Already linked to this exact user
        if (record.customerId && record.customerId.equals(userObjId)) {
          let needsSave = false;
          if (record.linkingStatus !== 'LINKED' || record.invitationStatus !== 'REGISTERED') {
            record.linkingStatus = 'LINKED';
            record.invitationStatus = 'REGISTERED';
            record.linkedAt = record.linkedAt || now;
            needsSave = true;
          }
          if (trimmedUpdatedName && record.customerName !== trimmedUpdatedName) {
            record.customerName = trimmedUpdatedName;
            needsSave = true;
          }
          if (needsSave) {
            await record.save({ session: session || undefined });
          }
          result.alreadyLinkedCount += 1;
          result.shopCustomerIds.push(recordIdStr);
          continue;
        }

        // Scenario B: Conflicting identity - record already claimed by a DIFFERENT registered user
        if (record.customerId && !record.customerId.equals(userObjId)) {
          console.warn(
            `[Identity Alert] Ambiguous customer record '${recordIdStr}' for phone ${normalizedMobile} is claimed by user '${record.customerId}', not '${userId}'. Flagging for manual reconciliation.`
          );
          result.ambiguousCount += 1;
          result.ambiguousIds.push(recordIdStr);
          continue;
        }

        // Scenario C: Provisional record - safely link to verified user
        record.customerId = userObjId;
        record.linkingStatus = 'LINKED';
        record.invitationStatus = 'REGISTERED';
        record.linkedAt = now;
        if (trimmedUpdatedName) {
          record.customerName = trimmedUpdatedName;
        }

        await record.save({ session: session || undefined });

        // Immutable Audit Log for account linking
        const auditData = {
          actorId: userObjId,
          action: 'CUSTOMER_LINKED' as const,
          entityType: 'ShopCustomer' as const,
          entityId: record._id,
          shopId: record.shopId,
          metadata: {
            customerPhone: normalizedMobile,
            previousLinkingStatus: 'PROVISIONAL',
            linkedAt: now.toISOString(),
            updatedName: trimmedUpdatedName || undefined,
          },
        };

        if (session) {
          await AuditLog.create([auditData], { session });
        } else {
          await AuditLog.create(auditData);
        }

        result.linkedCount += 1;
        result.shopCustomerIds.push(recordIdStr);
      }

      return result;
    });
  }

  /**
   * Updates the authoritative user profile name and synchronizes linked ShopCustomer records.
   */
  async updateUserProfileName(
    userId: string,
    newName: string
  ): Promise<{ user: IUser; updatedCustomerCount: number }> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error(`Invalid user ID '${userId}'.`);
    }

    const trimmed = typeof newName === 'string' ? newName.trim() : '';
    if (!trimmed || trimmed.length < 2 || trimmed.length > 100) {
      throw new Error('Customer name must be between 2 and 100 characters.');
    }

    const user = await User.findById(userId);
    if (!user) {
      throw new Error(`User '${userId}' not found.`);
    }

    user.name = trimmed;
    await user.save();

    // Synchronize customer name across linked shop relationships
    const updateResult = await ShopCustomer.updateMany(
      { customerId: user._id },
      { $set: { customerName: trimmed } }
    );

    await AuditLog.create({
      actorId: user._id,
      action: 'CUSTOMER_NAME_UPDATED' as any,
      entityType: 'User',
      entityId: user._id,
      metadata: {
        newName: trimmed,
        updatedShopCustomers: updateResult.modifiedCount,
      },
    });

    return { user, updatedCustomerCount: updateResult.modifiedCount };
  }

  /**
   * Unified customer resolution and creation for Give Credit and Accept Payment workflows.
   * Enforces that a customer name is strictly required when introducing a new customer identity,
   * rechecks backend existence to reuse existing identities, protects against concurrency race conditions,
   * and preserves existing financial transactions.
   */
  async resolveOrCreateShopCustomer(
    params: ResolveOrCreateShopCustomerParams
  ): Promise<{ customer: IShopCustomer; isNew: boolean }> {
    // 1. Verify shop authorization
    const shop = await Shop.findById(params.shopId);
    if (!shop || shop.ownerId.toString() !== params.ownerId) {
      const err: any = new Error('Unauthorized to manage customers for this shop.');
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }

    if (shop.status === 'ARCHIVED') {
      const err: any = new Error('Cannot add transactions or manage customers for an archived store.');
      err.code = 'SHOP_ARCHIVED';
      err.statusCode = 400;
      throw err;
    }

    // 2. If shopCustomerId explicitly supplied, lookup and return
    if (params.shopCustomerId) {
      const customer = await ShopCustomer.findOne({
        _id: params.shopCustomerId,
        shopId: params.shopId,
        status: 'ACTIVE',
      });
      if (!customer) {
        const err: any = new Error('Active shop-customer relationship not found.');
        err.code = 'CUSTOMER_NOT_FOUND';
        err.statusCode = 404;
        throw err;
      }
      return { customer, isNew: false };
    }

    // 3. Resolve phone number
    const rawPhone = params.newCustomer?.phone || params.phone;
    if (!rawPhone) {
      const err: any = new Error('Either shopCustomerId or a valid customer mobile number is required.');
      err.code = 'INVALID_INPUT';
      err.statusCode = 400;
      throw err;
    }

    const normalizedPhone = normalizePhoneNumber(rawPhone);
    if (!normalizedPhone) {
      const err: any = new Error('Please provide a valid 10-digit mobile number.');
      err.code = 'INVALID_MOBILE';
      err.statusCode = 400;
      throw err;
    }

    // 4. Recheck backend if customer already exists for this shop
    let existingCustomer = await ShopCustomer.findOne({
      shopId: params.shopId,
      customerPhone: normalizedPhone,
      status: { $ne: 'ARCHIVED' },
    });

    if (existingCustomer) {
      // Existing customer relationship found: reuse identity without requiring name
      return { customer: existingCustomer, isNew: false };
    }

    // 5. Customer is genuinely NEW to this shop: Customer Name is strictly required
    const rawName = params.newCustomer?.name || params.name;
    const trimmedName = typeof rawName === 'string' ? rawName.trim() : '';

    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 100) {
      const err: any = new Error('Customer name is required and must be between 2 and 100 characters.');
      err.code = 'INVALID_NAME';
      err.statusCode = 400;
      throw err;
    }

    // Check if phone belongs to an existing registered user
    const registeredUser = await User.findOne({ mobile: normalizedPhone });
    const isLinked = !!registeredUser;

    try {
      const customer = await ShopCustomer.create({
        shopId: new mongoose.Types.ObjectId(params.shopId),
        customerId: registeredUser?._id,
        customerPhone: normalizedPhone,
        displayPhone: formatDisplayPhone(normalizedPhone),
        customerName: trimmedName,
        address: (params.newCustomer?.address || params.address)?.trim(),
        notes: (params.newCustomer?.notes || params.notes)?.trim(),
        invitationStatus: isLinked ? 'REGISTERED' : 'NONE',
        linkingStatus: isLinked ? 'LINKED' : 'PROVISIONAL',
        linkedAt: isLinked ? new Date() : undefined,
        status: 'ACTIVE',
      });

      await AuditLog.create({
        actorId: new mongoose.Types.ObjectId(params.ownerId),
        action: 'CUSTOMER_LINKED',
        entityType: 'ShopCustomer',
        entityId: customer._id,
        shopId: new mongoose.Types.ObjectId(params.shopId),
        metadata: {
          customerPhone: normalizedPhone,
          customerName: trimmedName,
          linkingStatus: isLinked ? 'LINKED' : 'PROVISIONAL',
          source: params.source,
        },
      });

      return { customer, isNew: true };
    } catch (createErr: any) {
      // Concurrency race: Another request created this shop customer simultaneously
      if (createErr.code === 11000) {
        const raceCustomer = await ShopCustomer.findOne({
          shopId: params.shopId,
          customerPhone: normalizedPhone,
        });
        if (raceCustomer) {
          return { customer: raceCustomer, isNew: false };
        }
      }
      throw createErr;
    }
  }
}
