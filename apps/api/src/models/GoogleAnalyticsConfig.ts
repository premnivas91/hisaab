import mongoose, { Schema, Document } from 'mongoose';

export interface IGoogleAnalyticsConfig extends Document {
  propertyId: string;
  measurementId?: string;
  serviceAccountEmail?: string;
  credentialsJson?: string;
  streamName?: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'PENDING';
  lastSyncAt?: Date;
  cachedData?: Record<string, any>;
  cachedAt?: Date;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const GoogleAnalyticsConfigSchema = new Schema<IGoogleAnalyticsConfig>(
  {
    propertyId: {
      type: String,
      required: true,
      trim: true,
    },
    measurementId: {
      type: String,
      trim: true,
    },
    serviceAccountEmail: {
      type: String,
      trim: true,
    },
    credentialsJson: {
      type: String,
      select: false, // Do not return raw credentials in general queries
    },
    streamName: {
      type: String,
      trim: true,
      default: 'Hisaab Web Stream',
    },
    status: {
      type: String,
      enum: ['CONNECTED', 'DISCONNECTED', 'PENDING'],
      default: 'DISCONNECTED',
    },
    lastSyncAt: {
      type: Date,
    },
    cachedData: {
      type: Schema.Types.Mixed,
    },
    cachedAt: {
      type: Date,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  }
);

export const GoogleAnalyticsConfig = mongoose.model<IGoogleAnalyticsConfig>(
  'GoogleAnalyticsConfig',
  GoogleAnalyticsConfigSchema
);
