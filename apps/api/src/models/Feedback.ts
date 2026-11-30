import mongoose, { Schema, Document } from 'mongoose';
import {
  FeedbackCategory,
  FeedbackStatus,
  FeedbackPriority,
  AccountType,
  ActiveMode,
} from '@hisaab/contracts';

export interface IFeedbackAttachment {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  storedFilename: string;
  url: string;
  uploadedAt: Date;
}

export interface IFeedbackReply {
  id: string;
  senderId: mongoose.Types.ObjectId;
  senderName: string;
  senderRole: 'USER' | 'ADMIN';
  message: string;
  attachments?: IFeedbackAttachment[];
  createdAt: Date;
}

export interface IFeedbackActivityLog {
  action: string;
  actorId?: mongoose.Types.ObjectId;
  actorName: string;
  actorRole: string;
  details?: string;
  timestamp: Date;
}

export interface IFeedback extends Document {
  ticketId: string;
  userId: mongoose.Types.ObjectId;
  userName: string;
  userMobile: string;
  accountType: AccountType;
  activeMode: ActiveMode;
  platform: 'ANDROID' | 'WEB' | 'IOS';
  appVersion: string;
  category: FeedbackCategory;
  rating?: number;
  subject: string;
  description: string;
  attachments: IFeedbackAttachment[];
  status: FeedbackStatus;
  priority: FeedbackPriority;
  adminResponse?: string;
  adminReplies: IFeedbackReply[];
  adminNotes?: string;
  respondedBy?: string;
  activityHistory: IFeedbackActivityLog[];
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const FeedbackAttachmentSchema = new Schema<IFeedbackAttachment>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    size: { type: Number, required: true },
    mimeType: { type: String, required: true },
    storedFilename: { type: String, required: true },
    url: { type: String, required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const FeedbackReplySchema = new Schema<IFeedbackReply>(
  {
    id: { type: String, required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderName: { type: String, required: true, trim: true },
    senderRole: { type: String, enum: ['USER', 'ADMIN'], required: true },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    attachments: [FeedbackAttachmentSchema],
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const FeedbackActivityLogSchema = new Schema<IFeedbackActivityLog>(
  {
    action: { type: String, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    details: { type: String },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const FeedbackSchema = new Schema<IFeedback>(
  {
    ticketId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
    },
    userMobile: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    accountType: {
      type: String,
      enum: ['CUSTOMER', 'SHOP_OWNER'],
      required: true,
      index: true,
    },
    activeMode: {
      type: String,
      enum: ['CUSTOMER', 'SHOP_OWNER'],
      required: true,
    },
    platform: {
      type: String,
      enum: ['ANDROID', 'WEB', 'IOS'],
      required: true,
      default: 'WEB',
    },
    appVersion: {
      type: String,
      required: true,
      default: '1.0.0',
    },
    category: {
      type: String,
      enum: [
        'GENERAL',
        'BUG_REPORT',
        'FEATURE_REQUEST',
        'UI_UX',
        'TRANSACTION_ISSUE',
        'ACCOUNT_ISSUE',
        'OTHER',
      ],
      required: true,
      index: true,
    },
    rating: {
      type: Number,
      min: 1,
      max: 5,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    attachments: {
      type: [FeedbackAttachmentSchema],
      default: [],
    },
    status: {
      type: String,
      enum: [
        'NEW',
        'UNDER_REVIEW',
        'IN_PROGRESS',
        'WAITING_FOR_USER',
        'RESOLVED',
        'CLOSED',
      ],
      required: true,
      default: 'NEW',
      index: true,
    },
    priority: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
      required: true,
      default: 'MEDIUM',
      index: true,
    },
    adminResponse: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    adminReplies: {
      type: [FeedbackReplySchema],
      default: [],
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: 3000,
    },
    respondedBy: {
      type: String,
      trim: true,
    },
    activityHistory: {
      type: [FeedbackActivityLogSchema],
      default: [],
    },
    resolvedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes for fast search and filtering in admin and user portals
FeedbackSchema.index({ status: 1, priority: 1, createdAt: -1 });
FeedbackSchema.index({ userId: 1, createdAt: -1 });

export const Feedback = mongoose.model<IFeedback>('Feedback', FeedbackSchema);
