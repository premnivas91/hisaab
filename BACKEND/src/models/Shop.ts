import mongoose, { Schema, Document } from 'mongoose';

export type ShopStatus = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';

export interface IShopAddress {
  line1?: string;
  line2?: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface IShop extends Document {
  ownerId: mongoose.Types.ObjectId;
  name: string;
  category?: string;
  phone?: string;
  address?: IShopAddress;
  status: ShopStatus;
  isPrimary: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ShopAddressSchema = new Schema<IShopAddress>(
  {
    line1: { type: String, trim: true },
    line2: { type: String, trim: true },
    area: { type: String, trim: true },
    city: { type: String, trim: true },
    state: { type: String, trim: true },
    pincode: { type: String, trim: true },
  },
  { _id: false }
);

const ShopSchema = new Schema<IShop>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },
    category: {
      type: String,
      trim: true,
      default: 'Kirana & Grocery',
    },
    phone: {
      type: String,
      trim: true,
    },
    address: {
      type: ShopAddressSchema,
      default: undefined,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED', 'ARCHIVED'],
      default: 'ACTIVE',
      index: true,
    },
    isPrimary: {
      type: Boolean,
      default: false,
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
        return ret;
      },
    },
  }
);

ShopSchema.index({ ownerId: 1, status: 1 });
ShopSchema.index({ ownerId: 1, isPrimary: 1 });

export const Shop = mongoose.model<IShop>('Shop', ShopSchema);
