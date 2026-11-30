import mongoose, { Schema, Document } from 'mongoose';

export type NotificationAudience = 'ALL_USERS' | 'RETAILERS' | 'CUSTOMERS' | 'SELECTED_USERS';
export type NotificationChannel = 'IN_APP' | 'PUSH' | 'SMS' | 'ALL';
export type NotificationStatus = 'SCHEDULED' | 'SENT' | 'FAILED';

export interface INotification extends Document {
  title: string;
  body: string;
  targetAudience: NotificationAudience;
  targetUserIds?: mongoose.Types.ObjectId[];
  channel: NotificationChannel;
  status: NotificationStatus;
  sentAt?: Date;
  sentCount: number;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    targetAudience: {
      type: String,
      enum: ['ALL_USERS', 'RETAILERS', 'CUSTOMERS', 'SELECTED_USERS'],
      required: true,
      default: 'ALL_USERS',
      index: true,
    },
    targetUserIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    channel: {
      type: String,
      enum: ['IN_APP', 'PUSH', 'SMS', 'ALL'],
      default: 'IN_APP',
    },
    status: {
      type: String,
      enum: ['SCHEDULED', 'SENT', 'FAILED'],
      default: 'SENT',
      index: true,
    },
    sentAt: {
      type: Date,
      default: Date.now,
    },
    sentCount: {
      type: Number,
      default: 0,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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

NotificationSchema.index({ createdAt: -1 });

export const Notification = mongoose.model<INotification>('Notification', NotificationSchema);
