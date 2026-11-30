import mongoose, { Schema, Document } from 'mongoose';
import { FinancialRecordStatus } from './CreditEntry';

export interface IPayment extends Document {
  shopId: mongoose.Types.ObjectId;
  shopCustomerId: mongoose.Types.ObjectId;
  amountMinor: number; // Positive integer in paise
  currency: string; // ISO 4217, default 'INR'
  paymentMethod?: string; // 'CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE'
  paymentReference?: string;
  paymentDate: Date; // Business transaction date
  idempotencyKey?: string;
  status: FinancialRecordStatus;
  reversalReason?: string;
  reversedAt?: Date;
  reversedBy?: mongoose.Types.ObjectId;
  receivedBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentSchema = new Schema<IPayment>(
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
      min: [1, 'Payment amount must be at least 1 minor unit (1 paisa)'],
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
    paymentMethod: {
      type: String,
      trim: true,
      default: 'CASH',
    },
    paymentReference: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    paymentDate: {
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
    receivedBy: {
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
PaymentSchema.index(
  { shopId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

// Query history by relationship and date
PaymentSchema.index({ shopCustomerId: 1, paymentDate: -1, status: 1 });
PaymentSchema.index({ shopId: 1, paymentDate: -1 });

export const Payment = mongoose.model<IPayment>('Payment', PaymentSchema);
