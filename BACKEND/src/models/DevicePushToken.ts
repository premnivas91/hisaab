import mongoose, { Document, Schema } from 'mongoose';

export interface IDevicePushToken extends Document {
  userId: mongoose.Types.ObjectId;
  installationId: string;
  token: string;
  platform: 'ANDROID' | 'IOS' | 'WEB';
  enabled: boolean;
  loggedOut: boolean;
  lastError?: string | null;
  lastAttemptAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const DevicePushTokenSchema = new Schema<IDevicePushToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    installationId: { type: String, required: true, trim: true, maxlength: 120 },
    token: { type: String, required: true, trim: true, maxlength: 4096 },
    platform: { type: String, enum: ['ANDROID', 'IOS', 'WEB'], required: true },
    enabled: { type: Boolean, default: true },
    loggedOut: { type: Boolean, default: false },
    lastError: { type: String, default: null },
    lastAttemptAt: { type: Date, default: null },
  },
  { timestamps: true },
);

DevicePushTokenSchema.index({ userId: 1, installationId: 1 }, { unique: true });
DevicePushTokenSchema.index({ token: 1 });

export const DevicePushToken = mongoose.model<IDevicePushToken>('DevicePushToken', DevicePushTokenSchema);
