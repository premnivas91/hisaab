import mongoose, { Schema, Document } from 'mongoose';

export type DisputeCategory =
  | 'INCORRECT_CREDIT'
  | 'INCORRECT_DEBIT'
  | 'INCORRECT_AMOUNT'
  | 'DUPLICATE_TRANSACTION'
  | 'WRONG_CUSTOMER'
  | 'PAYMENT_NOT_REFLECTED'
  | 'BALANCE_MISMATCH'
  | 'OTHER';

export type DisputeStatus =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'WAITING_FOR_RETAILER'
  | 'WAITING_FOR_CUSTOMER'
  | 'APPROVED'
  | 'REJECTED'
  | 'RESOLVED'
  | 'CLOSED';

export interface IDispute extends Document {
  disputeId: string;
  shopId: mongoose.Types.ObjectId;
  shopCustomerId: mongoose.Types.ObjectId;
  transactionId?: mongoose.Types.ObjectId;
  transactionType?: 'CREDIT' | 'PAYMENT';
  raisedBy: 'CUSTOMER' | 'SHOP_OWNER' | 'ADMIN';
  raisedByUserId: mongoose.Types.ObjectId;
  category: DisputeCategory;
  status: DisputeStatus;
  claimedAmountMinor?: number;
  actualAmountMinor?: number;
  description: string;
  adminNotes?: string;
  resolutionSummary?: string;
  resolvedBy?: mongoose.Types.ObjectId;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const DisputeSchema = new Schema<IDispute>(
  {
    disputeId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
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
    transactionId: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    transactionType: {
      type: String,
      enum: ['CREDIT', 'PAYMENT'],
    },
    raisedBy: {
      type: String,
      enum: ['CUSTOMER', 'SHOP_OWNER', 'ADMIN'],
      required: true,
      default: 'CUSTOMER',
    },
    raisedByUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    category: {
      type: String,
      required: true,
      enum: [
        'INCORRECT_CREDIT',
        'INCORRECT_DEBIT',
        'INCORRECT_AMOUNT',
        'DUPLICATE_TRANSACTION',
        'WRONG_CUSTOMER',
        'PAYMENT_NOT_REFLECTED',
        'BALANCE_MISMATCH',
        'OTHER',
      ],
      default: 'OTHER',
      index: true,
    },
    status: {
      type: String,
      required: true,
      enum: [
        'OPEN',
        'UNDER_REVIEW',
        'WAITING_FOR_RETAILER',
        'WAITING_FOR_CUSTOMER',
        'APPROVED',
        'REJECTED',
        'RESOLVED',
        'CLOSED',
      ],
      default: 'OPEN',
      index: true,
    },
    claimedAmountMinor: {
      type: Number,
      min: 0,
    },
    actualAmountMinor: {
      type: Number,
      min: 0,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    resolutionSummary: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    resolvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    resolvedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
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

DisputeSchema.index({ shopId: 1, status: 1 });
DisputeSchema.index({ createdAt: -1 });

export const Dispute = mongoose.model<IDispute>('Dispute', DisputeSchema);
