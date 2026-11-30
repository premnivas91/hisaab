import mongoose, { Document, Schema } from 'mongoose';

export const USER_NOTIFICATION_CATEGORIES = [
  'payment',
  'purchase',
  'reminder',
  'invitation',
  'security',
  'system',
] as const;

export type UserNotificationCategory = (typeof USER_NOTIFICATION_CATEGORIES)[number];

export interface IUserNotification extends Document {
  userId: mongoose.Types.ObjectId;
  title: string;
  message: string;
  category: UserNotificationCategory;
  referenceType?: string;
  referenceId?: string;
  isRead: boolean;
  readAt?: Date | null;
  isDeleted: boolean;
  dedupeKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const UserNotificationSchema = new Schema<IUserNotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    category: { type: String, enum: USER_NOTIFICATION_CATEGORIES, required: true },
    referenceType: { type: String, trim: true, maxlength: 40 },
    referenceId: { type: String, trim: true, maxlength: 80 },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    isDeleted: { type: Boolean, default: false },
    dedupeKey: { type: String, required: true, trim: true, maxlength: 180 },
  },
  { timestamps: true },
);

UserNotificationSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true });
UserNotificationSchema.index({ userId: 1, isDeleted: 1, createdAt: -1 });

export const UserNotification = mongoose.model<IUserNotification>(
  'UserNotification',
  UserNotificationSchema,
);
