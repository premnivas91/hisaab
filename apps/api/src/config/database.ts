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
 * Connect to MongoDB safely with strict timeouts and error isolation.
 * Secrets and credentials are never exposed in logs or errors.
 */
export async function connectDatabase(uri: string): Promise<boolean> {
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
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 10000,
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
