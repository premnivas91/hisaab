import mongoose, { Schema, Document } from 'mongoose';

export type SecurityEventType =
  | 'RATE_LIMIT_EXCEEDED'
  | 'PIN_BRUTE_FORCE'
  | 'OTP_ABUSE'
  | 'SUSPICIOUS_REGISTRATION'
  | 'MOBILE_ENUMERATION'
  | 'UNAUTHORIZED_ACCESS'
  | 'ADMIN_LOGIN_FAILED'
  | 'ADMIN_LOGIN_SUCCESS'
  | 'ADMIN_MFA_FAILED'
  | 'TOKEN_REUSE_DETECTED'
  | 'NOSQL_INJECTION_BLOCKED'
  | 'BOT_CHALLENGE_FAILED'
  | 'DEVICE_ANOMALY'
  | 'SUSPICIOUS_LINKING'
  | 'SOFT_BLOCK_APPLIED';

export type SecuritySeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ISecurityEvent extends Document {
  type: SecurityEventType;
  severity: SecuritySeverity;
  ip: string;
  userId?: mongoose.Types.ObjectId;
  mobileMasked?: string;
  path?: string;
  method?: string;
  userAgent?: string;
  blocked: boolean;
  details?: Record<string, unknown>;
  createdAt: Date;
}

const SecurityEventSchema = new Schema<ISecurityEvent>(
  {
    type: {
      type: String,
      required: true,
      index: true,
    },
    severity: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
      required: true,
      index: true,
    },
    ip: {
      type: String,
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    mobileMasked: {
      type: String,
      trim: true,
    },
    path: {
      type: String,
      trim: true,
    },
    method: {
      type: String,
      trim: true,
    },
    userAgent: {
      type: String,
      trim: true,
    },
    blocked: {
      type: Boolean,
      default: false,
      index: true,
    },
    details: {
      type: Schema.Types.Mixed,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: { expires: 90 * 24 * 60 * 60 }, // Auto-prune after 90 days
    },
  },
  {
    timestamps: false,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

SecurityEventSchema.index({ createdAt: -1, type: 1 });
SecurityEventSchema.index({ ip: 1, createdAt: -1 });

export const SecurityEvent = mongoose.model<ISecurityEvent>('SecurityEvent', SecurityEventSchema);
