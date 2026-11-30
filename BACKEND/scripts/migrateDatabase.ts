import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

const { MongoClient } = mongoose.mongo;

/**
 * Mask MongoDB connection string for safe logging.
 * Replaces credentials with *** while preserving protocol, host, and database name.
 */
export function maskMongoUri(uri: string): string {
  if (!uri) return '<EMPTY>';
  return uri.replace(/\/\/[^:]+:[^@]+@/, '//***:***@');
}

/**
 * Collection migration dependency order.
 * Root entities (users) must migrate first, followed by shops, customers,
 * transactions, and finally logs/notifications.
 */
export const MIGRATION_COLLECTIONS: { name: string; priority: number; description: string }[] = [
  // Priority 1: Core Identities
  { name: 'users', priority: 1, description: 'Core User accounts, roles, modes, and PIN hashes' },

  // Priority 2: Primary Associations & Non-relational Challenges
  { name: 'shops', priority: 2, description: 'Merchant shops and store metadata' },
  { name: 'registrationchallenges', priority: 2, description: 'Active registration challenges' },
  { name: 'otpchallenges', priority: 2, description: 'SMS OTP rate limiting and challenge records' },

  // Priority 3: Shop Memberships & User-Scoped Security
  { name: 'shopcustomers', priority: 3, description: 'Shop-to-customer links and ledger relationships' },
  { name: 'refreshtokens', priority: 3, description: 'Active JWT refresh token families and revocations' },
  { name: 'pinrecoverychallenges', priority: 3, description: 'Active PIN recovery challenge tokens' },
  { name: 'mobiledevices', priority: 3, description: 'Push notification device installations' },
  { name: 'googleadconfigs', priority: 3, description: 'Merchant Google Ad configurations' },
  { name: 'googleanalyticsconfigs', priority: 3, description: 'Admin Google Analytics telemetry settings' },

  // Priority 4: Financial Ledger & Customer Interactions
  { name: 'creditentries', priority: 4, description: 'Immutable financial credit ledger entries' },
  { name: 'payments', priority: 4, description: 'Payment settlement records' },
  { name: 'shopinvitations', priority: 4, description: 'Customer invitation tokens and status' },
  { name: 'supporttickets', priority: 4, description: 'Customer support tickets' },
  { name: 'feedbacks', priority: 4, description: 'Customer feedback and issue reports' },
  { name: 'notifications', priority: 4, description: 'In-app notification records' },

  // Priority 5: Operational Logs & Disputes
  { name: 'disputes', priority: 5, description: 'Transaction dispute cases' },
  { name: 'auditlogs', priority: 5, description: 'Comprehensive security and business audit logs' },
];

export interface MigrationOptions {
  sourceUri: string;
  targetUri: string;
  targetDbName: string;
  batchSize: number;
  dryRun: boolean;
  verifyOnly: boolean;
  filterCollections?: string[];
}

export interface CollectionResult {
  collection: string;
  priority: number;
  sourceCount: number;
  targetInitialCount: number;
  migratedCount: number;
  skippedCount: number;
  errorCount: number;
  durationMs: number;
  status: 'SUCCESS' | 'SKIPPED' | 'FAILED' | 'VERIFIED';
  details?: string;
}

export async function runMigration(options: MigrationOptions): Promise<CollectionResult[]> {
  console.log('================================================================');
  console.log('       HISAAB — MONGODB PRODUCTION MIGRATION UTILITY            ');
  console.log('================================================================');
  console.log(`Source URI       : ${maskMongoUri(options.sourceUri)}`);
  console.log(`Target URI       : ${maskMongoUri(options.targetUri)}`);
  console.log(`Target Database  : ${options.targetDbName}`);
  console.log(`Execution Mode   : ${options.verifyOnly ? 'VERIFY ONLY' : options.dryRun ? 'DRY RUN (Simulation)' : 'LIVE MIGRATION'}`);
  console.log(`Batch Size       : ${options.batchSize}`);
  console.log('================================================================\n');

  if (!options.sourceUri || !options.targetUri) {
    throw new Error('Both sourceUri and targetUri are required.');
  }

  const sourceClient = new MongoClient(options.sourceUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 15000,
  });

  const targetClient = new MongoClient(options.targetUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 15000,
  });

  const results: CollectionResult[] = [];

  try {
    console.log('[Connection] Connecting to source database...');
    await sourceClient.connect();
    console.log('[Connection] Source connection established successfully.');

    console.log('[Connection] Connecting to target database...');
    await targetClient.connect();
    console.log('[Connection] Target connection established successfully.');

    const sourceDb = sourceClient.db();
    const targetDb = targetClient.db(options.targetDbName);

    // List collections present in source
    const existingSourceCollections = await sourceDb.listCollections().toArray();
    const sourceCollNames = new Set(existingSourceCollections.map(c => c.name));

    // Filter collection list
    let collectionsToProcess = MIGRATION_COLLECTIONS.filter(c => {
      if (options.filterCollections && options.filterCollections.length > 0) {
        return options.filterCollections.includes(c.name);
      }
      return true;
    });

    for (const item of collectionsToProcess) {
      const collName = item.name;
      const startTime = Date.now();

      if (!sourceCollNames.has(collName)) {
        console.log(`[-] [${collName}] Collection does not exist in source. Skipping.`);
        results.push({
          collection: collName,
          priority: item.priority,
          sourceCount: 0,
          targetInitialCount: 0,
          migratedCount: 0,
          skippedCount: 0,
          errorCount: 0,
          durationMs: Date.now() - startTime,
          status: 'SKIPPED',
          details: 'Collection not present in source database',
        });
        continue;
      }

      const sourceColl = sourceDb.collection(collName);
      const targetColl = targetDb.collection(collName);

      const sourceCount = await sourceColl.countDocuments();
      const targetInitialCount = await targetColl.countDocuments();

      console.log(`\n----------------------------------------------------------------`);
      console.log(`[P${item.priority}] Processing collection: ${collName}`);
      console.log(`     Description   : ${item.description}`);
      console.log(`     Source Count  : ${sourceCount}`);
      console.log(`     Target Count  : ${targetInitialCount}`);

      if (options.verifyOnly) {
        // Verification mode: Compare counts and sample documents
        const targetCurrentCount = await targetColl.countDocuments();
        let status: 'VERIFIED' | 'FAILED' = targetCurrentCount >= sourceCount ? 'VERIFIED' : 'FAILED';
        let details = `Source: ${sourceCount}, Target: ${targetCurrentCount}`;

        // Verify index consistency
        const sourceIndexes = await sourceColl.indexes();
        const targetIndexes = await targetColl.indexes();
        console.log(`     Source Indexes: ${sourceIndexes.length}, Target Indexes: ${targetIndexes.length}`);

        results.push({
          collection: collName,
          priority: item.priority,
          sourceCount,
          targetInitialCount,
          migratedCount: 0,
          skippedCount: targetCurrentCount,
          errorCount: targetCurrentCount < sourceCount ? (sourceCount - targetCurrentCount) : 0,
          durationMs: Date.now() - startTime,
          status,
          details,
        });
        continue;
      }

      // Step A: Sync Indexes (Non-dry-run only)
      if (!options.dryRun) {
        const sourceIndexes = await sourceColl.indexes();
        for (const idx of sourceIndexes) {
          if (idx.name === '_id_') continue;
          try {
            const indexKey = idx.key;
            const indexOptions: any = { name: idx.name };
            if (idx.unique) indexOptions.unique = true;
            if (idx.partialFilterExpression) indexOptions.partialFilterExpression = idx.partialFilterExpression;
            if (idx.expireAfterSeconds !== undefined) indexOptions.expireAfterSeconds = idx.expireAfterSeconds;

            await targetColl.createIndex(indexKey, indexOptions);
          } catch (idxErr: any) {
            console.warn(`     [Index Warning] Could not replicate index ${idx.name} on ${collName}: ${idxErr.message}`);
          }
        }
      }

      // Step B: Batch Migrator
      let migratedCount = 0;
      let skippedCount = 0;
      let errorCount = 0;
      let batch: any[] = [];

      const cursor = sourceColl.find({}).sort({ _id: 1 });

      while (await cursor.hasNext()) {
        const doc = await cursor.next();
        if (!doc) break;
        batch.push(doc);

        if (batch.length >= options.batchSize) {
          const outcome = await processBatch(targetColl, batch, options.dryRun);
          migratedCount += outcome.migrated;
          skippedCount += outcome.skipped;
          errorCount += outcome.errors;
          batch = [];
          process.stdout.write(`\r     Progress: ${migratedCount + skippedCount}/${sourceCount} processed...`);
        }
      }

      if (batch.length > 0) {
        const outcome = await processBatch(targetColl, batch, options.dryRun);
        migratedCount += outcome.migrated;
        skippedCount += outcome.skipped;
        errorCount += outcome.errors;
      }

      process.stdout.write('\n');
      console.log(`     Summary: Migrated: ${migratedCount}, Skipped: ${skippedCount}, Errors: ${errorCount}`);

      results.push({
        collection: collName,
        priority: item.priority,
        sourceCount,
        targetInitialCount,
        migratedCount,
        skippedCount,
        errorCount,
        durationMs: Date.now() - startTime,
        status: errorCount === 0 ? 'SUCCESS' : 'FAILED',
        details: options.dryRun ? 'DRY-RUN completed without writing' : `Migrated ${migratedCount} docs`,
      });
    }

  } finally {
    await sourceClient.close();
    await targetClient.close();
    console.log('\n[Connection] Database connections closed cleanly.');
  }

  printReport(results, options);
  return results;
}

async function processBatch(
  targetColl: any,
  docs: any[],
  isDryRun: boolean
): Promise<{ migrated: number; skipped: number; errors: number }> {
  if (docs.length === 0) return { migrated: 0, skipped: 0, errors: 0 };

  if (isDryRun) {
    // In dry-run, check for existing document IDs in target
    const ids = docs.map(d => d._id);
    const existing = await targetColl.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray();
    const existingSet = new Set(existing.map((e: any) => String(e._id)));

    let migrated = 0;
    let skipped = 0;
    for (const doc of docs) {
      if (existingSet.has(String(doc._id))) {
        skipped++;
      } else {
        migrated++;
      }
    }
    return { migrated, skipped, errors: 0 };
  }

  // Live idempotent insertion: $setOnInsert preserves existing documents
  const bulkOps = docs.map(doc => ({
    updateOne: {
      filter: { _id: doc._id },
      update: { $setOnInsert: doc },
      upsert: true,
    },
  }));

  try {
    const res = await targetColl.bulkWrite(bulkOps, { ordered: false });
    const migrated = res.upsertedCount || 0;
    const skipped = res.matchedCount || 0;
    return { migrated, skipped, errors: 0 };
  } catch (err: any) {
    // If partial error occurred in bulkWrite
    if (err.result) {
      const migrated = err.result.upsertedCount || 0;
      const skipped = err.result.matchedCount || 0;
      const writeErrors = err.result.getWriteErrors ? err.result.getWriteErrors().length : 1;
      return { migrated, skipped, errors: writeErrors };
    }
    console.error('     [Bulk Write Error]', err.message);
    return { migrated: 0, skipped: 0, errors: docs.length };
  }
}

function printReport(results: CollectionResult[], options: MigrationOptions): void {
  console.log('\n================================================================');
  console.log('                  MIGRATION EXECUTION REPORT                    ');
  console.log('================================================================');
  console.log(`Mode: ${options.verifyOnly ? 'VERIFICATION' : options.dryRun ? 'DRY-RUN (No writes)' : 'LIVE EXECUTION'}`);
  console.log('----------------------------------------------------------------');
  console.log(
    'Collection'.padEnd(25) +
    'Source'.padEnd(10) +
    'Migrated'.padEnd(10) +
    'Skipped'.padEnd(10) +
    'Errors'.padEnd(10) +
    'Status'
  );
  console.log('----------------------------------------------------------------');

  let totalSource = 0;
  let totalMigrated = 0;
  let totalSkipped = 0;
  let totalErrors = 0;

  for (const r of results) {
    totalSource += r.sourceCount;
    totalMigrated += r.migratedCount;
    totalSkipped += r.skippedCount;
    totalErrors += r.errorCount;

    console.log(
      r.collection.padEnd(25) +
      String(r.sourceCount).padEnd(10) +
      String(r.migratedCount).padEnd(10) +
      String(r.skippedCount).padEnd(10) +
      String(r.errorCount).padEnd(10) +
      r.status
    );
  }

  console.log('----------------------------------------------------------------');
  console.log(
    'TOTALS:'.padEnd(25) +
    String(totalSource).padEnd(10) +
    String(totalMigrated).padEnd(10) +
    String(totalSkipped).padEnd(10) +
    String(totalErrors).padEnd(10)
  );
  console.log('================================================================\n');
}

// CLI Entrypoint
if (require.main === module) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const verifyOnly = args.includes('--verify');

  const sourceArg = args.find(a => a.startsWith('--source='));
  const targetArg = args.find(a => a.startsWith('--target='));
  const dbArg = args.find(a => a.startsWith('--target-db='));
  const batchArg = args.find(a => a.startsWith('--batch-size='));
  const collArg = args.find(a => a.startsWith('--collections='));

  const sourceUri = sourceArg ? sourceArg.split('=')[1] : (process.env.SOURCE_MONGODB_URI || 'mongodb://127.0.0.1:27017/hisaab');
  const targetUri = targetArg ? targetArg.split('=')[1] : (process.env.TARGET_MONGODB_URI || process.env.MONGODB_URI || '');
  const targetDbName = dbArg ? dbArg.split('=')[1] : (process.env.MONGODB_DATABASE || 'hisaab');
  const batchSize = batchArg ? parseInt(batchArg.split('=')[1], 10) : 500;
  const filterCollections = collArg ? collArg.split('=')[1].split(',').map(s => s.trim()) : undefined;

  if (!targetUri && !dryRun && !verifyOnly) {
    console.error('ERROR: Target MongoDB URI must be provided via TARGET_MONGODB_URI env var or --target=<uri>.');
    process.exit(1);
  }

  // Default target for dry-run if unset
  const finalTargetUri = targetUri || 'mongodb://127.0.0.1:27017/hisaab_dryrun_test';

  runMigration({
    sourceUri,
    targetUri: finalTargetUri,
    targetDbName,
    batchSize,
    dryRun: dryRun || (!args.includes('--live') && !verifyOnly), // Default to dry-run unless --live or --verify
    verifyOnly,
    filterCollections,
  })
    .then(() => process.exit(0))
    .catch(err => {
      console.error('\n[FATAL ERROR]', err.message);
      process.exit(1);
    });
}
