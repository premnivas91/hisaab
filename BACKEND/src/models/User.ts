import mongoose, { Schema, Document } from 'mongoose';
import {
  UserRole,
  UserStatus,
  AdminRole,
  AdminPermission,
  AccountType,
  ActiveMode,
} from '@hisaab/contracts';

export interface IUser extends Document {
  mobile: string; // E.164 normalized, e.g. +919876543210
  firebaseUid?: string;
  pinHash?: string;
  pinSetAt?: Date;
  pinUpdatedAt?: Date;
  pinFailedAttempts: number;
  pinLockedUntil?: Date;
  authMigrationStatus?: 'UNMIGRATED' | 'PIN_ENABLED' | 'FIREBASE_ONLY';
  name?: string;
  email?: string;
  preferredLanguage?: string;
  roles: UserRole[];
  accountType: AccountType;
  activeMode: ActiveMode;
  isOnboarded: boolean;
  status: UserStatus;
  primaryShopId?: mongoose.Types.ObjectId;
  lastLoginAt?: Date;
  tokenVersion: number; // Incrementing on logout-all to invalidate all active JWTs immediately
  isMobileVerified?: boolean;
  isEmailVerified?: boolean;
  verifiedAt?: Date;
  avatarUrl?: string;
  registrationOperationId?: string; // Idempotency link for standalone registration crash recovery
  pinResetOperationId?: string; // Idempotency link for standalone recovery crash recovery

  // Granular RBAC & Admin Privilege Fields
  adminRole?: AdminRole;
  adminPermissions?: AdminPermission[];
  adminDepartment?: string;
  adminTitle?: string;
  assignedBy?: mongoose.Types.ObjectId;
  assignedAt?: Date;
  mfaEnforced?: boolean;

  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    mobile: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    firebaseUid: {
      type: String,
      trim: true,
      sparse: true,
      unique: true,
      index: true,
    },
    pinHash: { type: String, select: false },
    pinSetAt: { type: Date },
    pinUpdatedAt: { type: Date },
    pinFailedAttempts: { type: Number, default: 0, min: 0, select: false },
    pinLockedUntil: { type: Date, select: false },
    authMigrationStatus: {
      type: String,
      enum: ['UNMIGRATED', 'PIN_ENABLED', 'FIREBASE_ONLY'],
      default: 'UNMIGRATED',
      index: true,
    },
    name: {
      type: String,
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
    },
    preferredLanguage: {
      type: String,
      trim: true,
      default: 'en',
    },
    roles: {
      type: [String],
      enum: ['SHOP_OWNER', 'CUSTOMER', 'ADMIN'],
      default: ['CUSTOMER'],
    },
    accountType: {
      type: String,
      enum: ['CUSTOMER', 'SHOP_OWNER'],
      default: 'CUSTOMER',
      index: true,
    },
    activeMode: {
      type: String,
      enum: ['CUSTOMER', 'SHOP_OWNER'],
      default: 'CUSTOMER',
      index: true,
    },
    isOnboarded: {
      type: Boolean,
      default: false,
      index: true,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION', 'DEACTIVATED', 'INACTIVE'],
      default: 'ACTIVE',
      index: true,
    },
    primaryShopId: {
      type: Schema.Types.ObjectId,
      ref: 'Shop',
    },
    lastLoginAt: {
      type: Date,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    isMobileVerified: {
      type: Boolean,
      default: true,
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    verifiedAt: {
      type: Date,
      default: Date.now,
    },
    avatarUrl: {
      type: String,
      trim: true,
    },
    adminRole: {
      type: String,
      enum: ['SUPER_ADMIN', 'ADMIN', 'SUPPORT_AGENT', 'AUDITOR'],
      index: true,
    },
    adminPermissions: {
      type: [String],
      default: [],
    },
    adminDepartment: {
      type: String,
      trim: true,
    },
    adminTitle: {
      type: String,
      trim: true,
    },
    assignedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    assignedAt: {
      type: Date,
    },
    mfaEnforced: {
      type: Boolean,
      default: false,
    },
    registrationOperationId: {
      type: String,
      trim: true,
      sparse: true,
      index: true,
    },
    pinResetOperationId: {
      type: String,
      trim: true,
      sparse: true,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.tokenVersion;
        delete ret.pinHash;
        delete ret.pinSetAt;
        delete ret.pinUpdatedAt;
        delete ret.pinFailedAttempts;
        delete ret.pinLockedUntil;
        delete ret.registrationOperationId;
        delete ret.pinResetOperationId;

        // Safe migration defaults for unmigrated or partial documents
        if (!ret.roles || !ret.roles.includes('CUSTOMER')) {
          ret.roles = Array.from(new Set([...(ret.roles || []), 'CUSTOMER']));
        }
        if (!ret.accountType) {
          ret.accountType = ret.roles.includes('SHOP_OWNER') ? 'SHOP_OWNER' : 'CUSTOMER';
        }
        if (!ret.activeMode) {
          ret.activeMode = ret.accountType === 'SHOP_OWNER' ? 'SHOP_OWNER' : 'CUSTOMER';
        }
        if (ret.isOnboarded === undefined || ret.isOnboarded === null) {
          ret.isOnboarded = Boolean(ret.primaryShopId || (ret.name && ret.name.trim().length > 0));
        }

        return ret;
      },
    },
  }
);

/**
 * Pre-save hook: Enforce core role invariants
 * - Every account must retain CUSTOMER access.
 * - A SHOP_OWNER account must have both CUSTOMER and SHOP_OWNER roles.
 * - Account type & active mode synchronization.
 */
UserSchema.pre('save', function (next) {
  if (!this.roles || this.roles.length === 0) {
    this.roles = ['CUSTOMER'];
  } else if (!this.roles.includes('CUSTOMER')) {
    this.roles.push('CUSTOMER');
  }

  if (this.roles.includes('SHOP_OWNER')) {
    this.accountType = 'SHOP_OWNER';
  } else {
    this.accountType = 'CUSTOMER';
  }

  if (!this.activeMode) {
    this.activeMode = this.accountType === 'SHOP_OWNER' ? 'SHOP_OWNER' : 'CUSTOMER';
  } else if (this.activeMode === 'SHOP_OWNER' && !this.roles.includes('SHOP_OWNER')) {
    this.activeMode = 'CUSTOMER';
  }

  if (this.isOnboarded === undefined || this.isOnboarded === null) {
    this.isOnboarded = Boolean(this.primaryShopId || (this.name && this.name.trim().length > 0));
  }

  next();
});

// Single unique index definition handled in Schema property
export const User = mongoose.model<IUser>('User', UserSchema);
