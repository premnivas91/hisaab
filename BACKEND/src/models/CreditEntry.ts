import mongoose, { Schema, Document } from 'mongoose';

export type FinancialRecordStatus = 'FINALIZED' | 'REVERSED' | 'CANCELLED';

export interface ICreditEntry extends Document {
  shopId: mongoose.Types.ObjectId;
  shopCustomerId: mongoose.Types.ObjectId;
  amountMinor: number; // Positive integer in paise
  currency: string; // ISO 4217, default 'INR'
  description?: string;
  effectiveDate: Date; // Business transaction date
  idempotencyKey?: string;
  status: FinancialRecordStatus;
  reversalReason?: string;
  reversedAt?: Date;
  reversedBy?: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CreditEntrySchema = new Schema<ICreditEntry>(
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
    amountMinor: {
      type: Number,
      required: true,
      min: [1, 'Credit amount must be at least 1 minor unit (1 paisa)'],
      validate: {
        validator: Number.isInteger,
        message: 'amountMinor must be an integer (paise)',
      },
    },
    currency: {
      type: String,
      required: true,
      default: 'INR',
      uppercase: true,
      maxlength: 3,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 250,
    },
    effectiveDate: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: ['FINALIZED', 'REVERSED', 'CANCELLED'],
      default: 'FINALIZED',
      index: true,
    },
    reversalReason: {
      type: String,
      trim: true,
    },
    reversedAt: {
      type: Date,
    },
    reversedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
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
        return ret;
      },
    },
  }
);

// Idempotency: Unique per shop
CreditEntrySchema.index(
  { shopId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

// Query history by relationship and date
CreditEntrySchema.index({ shopCustomerId: 1, effectiveDate: -1, status: 1 });
CreditEntrySchema.index({ shopId: 1, effectiveDate: -1 });

export const CreditEntry = mongoose.model<ICreditEntry>('CreditEntry', CreditEntrySchema);
