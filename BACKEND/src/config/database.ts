import mongoose from 'mongoose';
import { migrateUserRolesAndModes } from '../services/userMigration.service';

export type DatabaseConnectionStatus = 'connected' | 'disconnected' | 'connecting' | 'disconnecting';

/**
 * Returns safe connection status string
 */
export function getDatabaseStatus(): DatabaseConnectionStatus {
  switch (mongoose.connection.readyState) {
    case 1:
      return 'connected';
    case 2:
      return 'connecting';
    case 3:
      return 'disconnecting';
    default:
      return 'disconnected';
  }
}

/**
 * Returns whether the active MongoDB deployment supports multi-document transactions.
 * Transactions require a replica set or sharded cluster (mongos); standalone instances do not support them.
 */
let cachedSupportsTransactions: boolean | null = null;

export async function supportsTransactions(): Promise<boolean> {
  if (cachedSupportsTransactions !== null) {
    return cachedSupportsTransactions;
  }
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return false;
  }
  try {
    const hello = await mongoose.connection.db.command({ hello: 1 });
    const isSupported = Boolean(hello.setName || hello.msg === 'isdbgrid');
    cachedSupportsTransactions = isSupported;
    return isSupported;
  } catch {
    try {
      const isMaster = await mongoose.connection.db.command({ isMaster: 1 });
      const isSupported = Boolean(isMaster.setName || isMaster.msg === 'isdbgrid');
      cachedSupportsTransactions = isSupported;
      return isSupported;
    } catch {
      return false;
    }
  }
}

export function resetTransactionSupportCache(): void {
  cachedSupportsTransactions = null;
}

/**
 * Connect to MongoDB safely with strict timeouts and error isolation.
 * Secrets and credentials are never exposed in logs or errors.
 */
export async function connectDatabase(uri: string, dbName?: string): Promise<boolean> {
  if (mongoose.connection.readyState === 1 || mongoose.connection.readyState === 2) {
    return true;
  }
  try {
    mongoose.connection.on('connected', () => {
      console.log('[Database] MongoDB connection established successfully.');
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('[Database] MongoDB connection lost.');
    });

    mongoose.connection.on('reconnected', () => {
      console.log('[Database] MongoDB connection re-established.');
    });

    mongoose.connection.on('error', (err) => {
      // Log generic safe message without exposing connection strings or internal data
      console.error('[Database Error]', err.message || 'Unknown database driver error');
    });

    await mongoose.connect(uri, {
      dbName: dbName || 'hisaab',
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 20000,
      heartbeatFrequencyMS: 10000,
      maxIdleTimeMS: 20000,
      maxPoolSize: 10,
      minPoolSize: 1,
    });

    // Run safe, idempotent role & account architecture migration
    await migrateUserRolesAndModes();

    return true;
  } catch (error) {
    console.error('[Database] Initial connection attempt failed.');
    return false;
  }
}

/**
 * Graceful database disconnect handler
 */
export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    try {
      await mongoose.disconnect();
      console.log('[Database] MongoDB connection closed cleanly.');
    } catch (err) {
      console.error('[Database Error] Error during MongoDB disconnect.');
    }
  }
}
