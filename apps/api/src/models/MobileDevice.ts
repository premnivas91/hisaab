import mongoose, { Schema, Document } from 'mongoose';
import { DevicePlatform, DeviceStatus } from '@hisaab/contracts';

export interface IMobileDevice extends Document {
  userId: mongoose.Types.ObjectId;
  installationId: string; // Random client-generated UUID
  platform: DevicePlatform;
  appVersion: string;
  buildNumber?: string;
  status: DeviceStatus;
  lastHeartbeatAt: Date;
  registeredAt: Date;
  revokedAt?: Date;
  revocationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const MobileDeviceSchema = new Schema<IMobileDevice>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    installationId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    platform: {
      type: String,
      enum: ['ANDROID', 'IOS', 'WEB'],
      required: true,
      index: true,
    },
    appVersion: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    buildNumber: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: ['ONLINE', 'OFFLINE', 'REVOKED'],
      default: 'ONLINE',
      index: true,
    },
    lastHeartbeatAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    registeredAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    revokedAt: {
      type: Date,
    },
    revocationReason: {
      type: String,
      trim: true,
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

// Compound index for active heartbeat calculations
MobileDeviceSchema.index({ platform: 1, status: 1, lastHeartbeatAt: 1 });
MobileDeviceSchema.index({ userId: 1, status: 1 });

export const MobileDevice = mongoose.model<IMobileDevice>('MobileDevice', MobileDeviceSchema);
