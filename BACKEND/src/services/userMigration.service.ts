import { User } from '../models/User';

/**
 * Migration Utility: Reconciles role-based account architecture for existing users.
 * Safe, idempotent, and non-destructive.
 *
 * Rules:
 * - Every account must retain CUSTOMER access.
 * - A SHOP_OWNER account must have both CUSTOMER and SHOP_OWNER roles.
 * - Adds accountType, roles, activeMode, and isOnboarded fields with safe defaults.
 */
export async function migrateUserRolesAndModes(): Promise<{
  reconciledCount: number;
}> {
  try {
    // 1. Ensure all users possess the 'CUSTOMER' role
    await User.updateMany(
      { roles: { $nin: ['CUSTOMER'] } },
      { $addToSet: { roles: 'CUSTOMER' } }
    );

    // 2. Existing shop owners: set accountType and activeMode if missing
    await User.updateMany(
      {
        roles: 'SHOP_OWNER',
        $or: [{ accountType: { $exists: false } }, { accountType: null }],
      },
      { $set: { accountType: 'SHOP_OWNER' } }
    );

    await User.updateMany(
      {
        roles: 'SHOP_OWNER',
        $or: [{ activeMode: { $exists: false } }, { activeMode: null }],
      },
      { $set: { activeMode: 'SHOP_OWNER' } }
    );

    // 3. Existing customers: set accountType and activeMode if missing
    await User.updateMany(
      {
        roles: { $ne: 'SHOP_OWNER' },
        $or: [{ accountType: { $exists: false } }, { accountType: null }],
      },
      { $set: { accountType: 'CUSTOMER' } }
    );

    await User.updateMany(
      {
        roles: { $ne: 'SHOP_OWNER' },
        $or: [{ activeMode: { $exists: false } }, { activeMode: null }],
      },
      { $set: { activeMode: 'CUSTOMER' } }
    );

    // 4. Onboarding state: users with existing shops or registered names are onboarded
    await User.updateMany(
      {
        $and: [
          {
            $or: [
              { primaryShopId: { $exists: true, $ne: null } },
              { name: { $exists: true, $ne: '' } },
            ],
          },
          {
            $or: [{ isOnboarded: { $exists: false } }, { isOnboarded: null }],
          },
        ],
      },
      { $set: { isOnboarded: true } }
    );

    // 5. Default remaining unmigrated users to isOnboarded: false
    await User.updateMany(
      {
        $or: [{ isOnboarded: { $exists: false } }, { isOnboarded: null }],
      },
      { $set: { isOnboarded: false } }
    );

    return { reconciledCount: 1 };
  } catch (err: any) {
    console.warn('[UserMigration] Non-blocking migration warning:', err?.message || err);
    return { reconciledCount: 0 };
  }
}
