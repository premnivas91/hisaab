import mongoose, { Schema, Document } from 'mongoose';

export interface IGoogleAdConfig extends Document {
  provider: 'ADMOB';
  environment: 'DEVELOPMENT' | 'PRODUCTION';
  androidAppId: string;
  iosAppId: string;
  bannerAdUnitIdAndroid?: string;
  bannerAdUnitIdIos?: string;
  interstitialAdUnitIdAndroid?: string;
  interstitialAdUnitIdIos?: string;
  isLive: boolean;
  version: number;
  publishedBy?: mongoose.Types.ObjectId;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const GoogleAdConfigSchema = new Schema<IGoogleAdConfig>(
  {
    provider: {
      type: String,
      default: 'ADMOB',
      enum: ['ADMOB'],
    },
    environment: {
      type: String,
      enum: ['DEVELOPMENT', 'PRODUCTION'],
      default: 'DEVELOPMENT',
      required: true,
      index: true,
    },
    androidAppId: {
      type: String,
      required: true,
      trim: true,
    },
    iosAppId: {
      type: String,
      required: true,
      trim: true,
    },
    bannerAdUnitIdAndroid: {
      type: String,
      trim: true,
    },
    bannerAdUnitIdIos: {
      type: String,
      trim: true,
    },
    interstitialAdUnitIdAndroid: {
      type: String,
      trim: true,
    },
    interstitialAdUnitIdIos: {
      type: String,
      trim: true,
    },
    isLive: {
      type: Boolean,
      default: false,
    },
    version: {
      type: Number,
      default: 1,
    },
    publishedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    publishedAt: {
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

export const GoogleAdConfig = mongoose.model<IGoogleAdConfig>('GoogleAdConfig', GoogleAdConfigSchema);
