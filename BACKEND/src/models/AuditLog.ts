import mongoose, { Schema, Document } from 'mongoose';

export type AuditAction =
  | 'CREDIT_CREATED'
  | 'CREDIT_UPDATED'
  | 'CREDIT_REVERSED'
  | 'PAYMENT_RECORDED'
  | 'PAYMENT_UPDATED'
  | 'PAYMENT_REVERSED'
  | 'CUSTOMER_LINKED'
  | 'CUSTOMER_ARCHIVED'
  | 'SHOP_CREATED'
  | 'SHOP_STATUS_CHANGED'
  | 'INVITATION_CREATED'
  | 'INVITATION_ACCEPTED'
  | 'INVITATION_REVOKED'
  | 'ADMIN_LOGIN'
  | 'ADMIN_USER_STATUS_CHANGED'
  | 'ADMIN_USER_SESSIONS_REVOKED'
  | 'ADMIN_SHOP_STATUS_CHANGED'
  | 'ADMIN_DEVICE_REVOKED'
  | 'ADMIN_AD_CONFIG_UPDATED'
  | 'ADMIN_TRANSACTION_CORRECTED'
  | 'ADMIN_DISPUTE_STATUS_CHANGED'
  | 'ADMIN_DISPUTE_RESOLVED'
  | 'ADMIN_NOTIFICATION_SENT'
  | 'ADMIN_TICKET_STATUS_CHANGED'
  | 'ADMIN_USER_PROFILE_UPDATED'
  | 'ADMIN_USER_MOBILE_CHANGED'
  | 'ADMIN_USER_MOBILE_CHANGE_REQUESTED'
  | 'ADMIN_SETTINGS_UPDATED'
  | 'ADMIN_SHOP_UPDATED'
  | 'ADMIN_STORE_UPDATED'
  | 'ADMIN_ROLE_ASSIGNED'
  | 'ADMIN_PERMISSIONS_UPDATED'
  | 'ADMIN_USER_PROVISIONED'
  | 'ADMIN_ACCESS_REVOKED';

export interface IAuditLog extends Document {
  actorId: mongoose.Types.ObjectId;
  action: AuditAction;
  entityType:
    | 'CreditEntry'
    | 'Payment'
    | 'ShopCustomer'
    | 'Shop'
    | 'User'
    | 'ShopInvitation'
    | 'MobileDevice'
    | 'GoogleAdConfig'
    | 'Dispute'
    | 'SupportTicket'
    | 'Notification';
  entityId: mongoose.Types.ObjectId;
  shopId?: mongoose.Types.ObjectId;
  reason?: string;
  metadata?: Record<string, any>;
  correlationId?: string;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
      index: true,
    },
    entityType: {
      type: String,
      required: true,
      index: true,
    },
    entityId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    shopId: {
      type: Schema.Types.ObjectId,
      ref: 'Shop',
      index: true,
    },
    reason: {
      type: String,
      trim: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
    },
    correlationId: {
      type: String,
      trim: true,
      index: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false }, // Append-only immutable log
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

AuditLogSchema.index({ shopId: 1, createdAt: -1 });
AuditLogSchema.index({ entityId: 1, createdAt: -1 });

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
