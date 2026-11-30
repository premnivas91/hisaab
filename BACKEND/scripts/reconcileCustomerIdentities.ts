import mongoose from 'mongoose';
import { ShopCustomer } from '../models/ShopCustomer';
import { User } from '../models/User';
import { AuditLog } from '../models/AuditLog';
import { normalizePhoneNumber, formatDisplayPhone } from '../utils/security';
import { envConfig } from '../config/env';

export interface ReconciliationReport {
  totalShopCustomers: number;
  provisionalCount: number;
  linkedCount: number;
  newlyLinkableCount: number;
  ambiguousConflictCount: number;
  missingDisplayPhoneCount: number;
  ambiguousDetails: Array<{
    shopCustomerId: string;
    shopId: string;
    customerPhone: string;
    claimedCustomerId?: string;
    expectedUserMobile?: string;
    reason: string;
  }>;
  isDryRun: boolean;
}

/**
 * Reconciles customer identity states across ShopCustomer records.
 * Default is dry-run mode (safe report only, 0 database writes).
 */
export async function runReconciliation(options: {
  dryRun?: boolean;
  systemActorId?: string;
} = {}): Promise<ReconciliationReport> {
  const isDryRun = options.dryRun !== false; // Default true (dry-run)
  const report: ReconciliationReport = {
    totalShopCustomers: 0,
    provisionalCount: 0,
    linkedCount: 0,
    newlyLinkableCount: 0,
    ambiguousConflictCount: 0,
    missingDisplayPhoneCount: 0,
    ambiguousDetails: [],
    isDryRun,
  };

  const records = await ShopCustomer.find({});
  report.totalShopCustomers = records.length;

  for (const record of records) {
    const normPhone = normalizePhoneNumber(record.customerPhone);
    const hasDisplayPhone = !!record.displayPhone;
    if (!hasDisplayPhone) {
      report.missingDisplayPhoneCount += 1;
    }

    // Check if customerId is currently present
    if (record.customerId) {
      const user = await User.findById(record.customerId);
      if (!user) {
        // CustomerId references non-existent user
        report.ambiguousConflictCount += 1;
        report.ambiguousDetails.push({
          shopCustomerId: record._id.toString(),
          shopId: record.shopId.toString(),
          customerPhone: record.customerPhone,
          claimedCustomerId: record.customerId.toString(),
          reason: 'Referenced user account does not exist in database',
        });
        continue;
      }

      if (user.mobile !== normPhone) {
        // CustomerId references user with a DIFFERENT mobile number! Conflicting identity!
        report.ambiguousConflictCount += 1;
        report.ambiguousDetails.push({
          shopCustomerId: record._id.toString(),
          shopId: record.shopId.toString(),
          customerPhone: record.customerPhone,
          claimedCustomerId: record.customerId.toString(),
          expectedUserMobile: user.mobile,
          reason: `Phone mismatch: ShopCustomer phone '${record.customerPhone}' does not match claimed User mobile '${user.mobile}'`,
        });
        continue;
      }

      // Consistent linked record
      report.linkedCount += 1;
      if (!isDryRun && (record.linkingStatus !== 'LINKED' || !record.displayPhone)) {
        record.linkingStatus = 'LINKED';
        if (!record.displayPhone && normPhone) {
          record.displayPhone = formatDisplayPhone(normPhone);
        }
        await record.save();
      }
    } else {
      // Record has no customerId yet
      const registeredUser = normPhone ? await User.findOne({ mobile: normPhone }) : null;

      if (registeredUser) {
        // There is a verified user matching this phone! Eligible for linking
        report.newlyLinkableCount += 1;
        if (!isDryRun) {
          record.customerId = registeredUser._id;
          record.linkingStatus = 'LINKED';
          record.invitationStatus = 'REGISTERED';
          record.linkedAt = new Date();
          if (!record.displayPhone && normPhone) {
            record.displayPhone = formatDisplayPhone(normPhone);
          }
          await record.save();

          // Audit log entry
          await AuditLog.create({
            actorId: options.systemActorId
              ? new mongoose.Types.ObjectId(options.systemActorId)
              : registeredUser._id,
            action: 'CUSTOMER_LINKED',
            entityType: 'ShopCustomer',
            entityId: record._id,
            shopId: record.shopId,
            metadata: {
              reconciliationMigration: true,
              customerPhone: normPhone,
              linkedAt: new Date().toISOString(),
            },
          });
        }
      } else {
        // Still provisional
        report.provisionalCount += 1;
        if (!isDryRun && (record.linkingStatus !== 'PROVISIONAL' || !record.displayPhone)) {
          record.linkingStatus = 'PROVISIONAL';
          if (!record.displayPhone && normPhone) {
            record.displayPhone = formatDisplayPhone(normPhone);
          }
          await record.save();
        }
      }
    }
  }

  return report;
}

/**
 * CLI runner for manual execution
 */
if (require.main === module) {
  const isApply = process.argv.includes('--apply');
  const dryRun = !isApply;

  (async () => {
    try {
      await mongoose.connect(envConfig.mongodbUri);
      console.log(`[Reconciliation] Connected to ${envConfig.mongodbUri}. Mode: ${dryRun ? 'DRY-RUN' : 'APPLY'}`);

      const report = await runReconciliation({ dryRun });
      console.log('--- RECONCILIATION REPORT ---');
      console.log(`Mode:                     ${report.isDryRun ? 'DRY RUN (no changes applied)' : 'APPLIED'}`);
      console.log(`Total Shop Customers:     ${report.totalShopCustomers}`);
      console.log(`Existing Linked:          ${report.linkedCount}`);
      console.log(`Newly Linkable:           ${report.newlyLinkableCount}`);
      console.log(`Provisional:              ${report.provisionalCount}`);
      console.log(`Missing Display Phones:   ${report.missingDisplayPhoneCount}`);
      console.log(`Ambiguous/Conflicts:      ${report.ambiguousConflictCount}`);

      if (report.ambiguousDetails.length > 0) {
        console.warn('\n[WARNING] Conflicting/Ambiguous Records (skipped from automated changes):');
        console.warn(JSON.stringify(report.ambiguousDetails, null, 2));
      }

      await mongoose.disconnect();
      process.exit(0);
    } catch (err) {
      console.error('[Reconciliation Error]', err);
      process.exit(1);
    }
  })();
}
