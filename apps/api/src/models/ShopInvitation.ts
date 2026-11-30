import mongoose, { Schema, Document } from 'mongoose';

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';

export interface IShopInvitation extends Document {
  shopId: mongoose.Types.ObjectId;
  shopCustomerId: mongoose.Types.ObjectId;
  invitedBy: mongoose.Types.ObjectId;
  recipientMobile: string; // E.164 (+91XXXXXXXXXX)
  recipientName: string;
  tokenHash: string; // SHA-256 hash of high-entropy token
  status: InvitationStatus;
  expiresAt: Date;
  acceptedAt?: Date;
  acceptedBy?: mongoose.Types.ObjectId;
  revokedAt?: Date;
  revokedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ShopInvitationSchema = new Schema<IShopInvitation>(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: 'Shop',
      required: true,
      index: true,
    },
    shopCustomerId: {
      type: Schema.Types.ObjectId,
      ref: 'ShopCustomer',
      required: true,
      index: true,
    },
    invitedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    recipientMobile: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    recipientName: {
      type: String,
      required: true,
      trim: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED'],
      default: 'PENDING',
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    acceptedAt: {
      type: Date,
    },
    acceptedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    revokedAt: {
      type: Date,
    },
    revokedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.tokenHash;
        return ret;
      },
    },
  }
);

// Compound index for active pending invites per customer per shop
ShopInvitationSchema.index({ shopCustomerId: 1, status: 1 });
ShopInvitationSchema.index({ recipientMobile: 1, status: 1 });

export const ShopInvitation = mongoose.model<IShopInvitation>('ShopInvitation', ShopInvitationSchema);
