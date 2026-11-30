import mongoose, { Document, Schema } from 'mongoose';
import { UserNotificationCategory } from './UserNotification';

export interface INotificationPreference extends Document {
  userId: mongoose.Types.ObjectId;
  pushEnabled: boolean;
  categories: Record<UserNotificationCategory, boolean>;
}

const NotificationPreferenceSchema = new Schema<INotificationPreference>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    pushEnabled: { type: Boolean, default: true },
    categories: {
      payment: { type: Boolean, default: true },
      purchase: { type: Boolean, default: true },
      reminder: { type: Boolean, default: true },
      invitation: { type: Boolean, default: true },
      security: { type: Boolean, default: true },
      system: { type: Boolean, default: true },
    },
  },
  { timestamps: true },
);

export const NotificationPreference = mongoose.model<INotificationPreference>(
  'NotificationPreference',
  NotificationPreferenceSchema,
);
