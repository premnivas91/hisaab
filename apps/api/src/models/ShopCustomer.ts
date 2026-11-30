import mongoose, { Schema, Document } from 'mongoose';

export type ShopCustomerStatus = 'ACTIVE' | 'ARCHIVED' | 'BLOCKED';
export type CustomerInvitationStatus = 'NONE' | 'INVITED' | 'REGISTERED';
export type CustomerLinkingStatus = 'PROVISIONAL' | 'LINKED';

export interface IShopCustomer extends Document {
  shopId: mongoose.Types.ObjectId;
  customerId?: mongoose.Types.ObjectId; // User record if registered/linked
  customerPhone: string; // E.164 normalized phone (+91XXXXXXXXXX)
  displayPhone?: string; // Formatted readable phone for display
  customerName: string; // Name given by shop owner
  address?: string;
  notes?: string;
  invitationStatus: CustomerInvitationStatus;
  invitationTokenHash?: string;
  linkingStatus: CustomerLinkingStatus;
  linkedAt?: Date;
  status: ShopCustomerStatus;
  createdAt: Date;
  updatedAt: Date;
}

const ShopCustomerSchema = new Schema<IShopCustomer>(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: 'Shop',
      required: true,
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    customerPhone: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    displayPhone: {
      type: String,
      trim: true,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    address: {
      type: String,
      trim: true,
    },
    notes: {
      type: String,
      trim: true,
    },
    invitationStatus: {
      type: String,
      enum: ['NONE', 'INVITED', 'REGISTERED'],
      default: 'NONE',
    },
    invitationTokenHash: {
      type: String,
      select: false, // Protected from default queries
    },
    linkingStatus: {
      type: String,
      enum: ['PROVISIONAL', 'LINKED'],
      default: 'PROVISIONAL',
      index: true,
    },
    linkedAt: {
      type: Date,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'ARCHIVED', 'BLOCKED'],
      default: 'ACTIVE',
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
        delete ret.invitationTokenHash;
        return ret;
      },
    },
  }
);

// Compound unique constraint: A single phone number can only have ONE relationship per shop
ShopCustomerSchema.index({ shopId: 1, customerPhone: 1 }, { unique: true });
// Fast query across all shops for a registered customer
ShopCustomerSchema.index({ customerId: 1, status: 1 });
// Fast query for provisional records by normalized phone
ShopCustomerSchema.index({ customerPhone: 1, linkingStatus: 1 });

export const ShopCustomer = mongoose.model<IShopCustomer>('ShopCustomer', ShopCustomerSchema);
