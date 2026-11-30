import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  Feedback,
  IFeedback,
  IFeedbackAttachment,
  IFeedbackReply,
} from '../models/Feedback';
import { User } from '../models/User';
import { Notification } from '../models/Notification';
import { AuditLog } from '../models/AuditLog';
import {
  FeedbackCategory,
  FeedbackStatus,
  FeedbackPriority,
  CreateFeedbackInput,
  AdminFeedbackOverview,
  AdminUpdateFeedbackPayload,
  AdminReplyFeedbackPayload,
} from '@hisaab/contracts';

const UPLOAD_DIR = path.join(process.cwd(), 'uploads', 'feedback');

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];

const MIME_EXTENSION_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_ATTACHMENTS_COUNT = 3;

export class FeedbackService {
  /**
   * Generates a unique, user-friendly ticket ID (e.g. FB-10025 or FB-78A42)
   */
  static async generateTicketId(): Promise<string> {
    for (let attempts = 0; attempts < 10; attempts++) {
      const randomCode = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
      const ticketId = `FB-${randomCode}`;
      const exists = await Feedback.exists({ ticketId });
      if (!exists) return ticketId;
    }
    // Fallback to timestamp-based ID
    return `FB-${Date.now().toString(36).toUpperCase().slice(-5)}`;
  }

  /**
   * Validates and saves attachment files to disk, returning lightweight metadata for DB storage
   */
  static saveAttachments(
    ticketId: string,
    rawAttachments?: { name: string; size: number; mimeType: string; dataUrl?: string }[]
  ): IFeedbackAttachment[] {
    if (!rawAttachments || rawAttachments.length === 0) return [];

    if (rawAttachments.length > MAX_ATTACHMENTS_COUNT) {
      throw new Error(`Maximum ${MAX_ATTACHMENTS_COUNT} attachments allowed.`);
    }

    const savedList: IFeedbackAttachment[] = [];

    for (const att of rawAttachments) {
      const mime = att.mimeType.toLowerCase();
      if (!ALLOWED_MIME_TYPES.includes(mime)) {
        throw new Error(
          `Unsupported attachment type: ${att.mimeType}. Allowed formats: JPEG, PNG, WebP, PDF.`
        );
      }

      if (att.size > MAX_ATTACHMENT_SIZE_BYTES) {
        throw new Error(`Attachment ${att.name} exceeds maximum limit of 5 MB.`);
      }

      const attachmentId = crypto.randomUUID();
      const ext = MIME_EXTENSION_MAP[mime] || '.bin';
      const storedFilename = `att_${ticketId}_${Date.now()}_${attachmentId.slice(0, 8)}${ext}`;
      const filePath = path.join(UPLOAD_DIR, storedFilename);

      if (att.dataUrl && att.dataUrl.includes('base64,')) {
        const base64Data = att.dataUrl.split('base64,')[1];
        const buffer = Buffer.from(base64Data, 'base64');
        if (buffer.length > MAX_ATTACHMENT_SIZE_BYTES) {
          throw new Error(`Attachment ${att.name} exceeds 5 MB payload limit.`);
        }
        fs.writeFileSync(filePath, buffer);
      } else {
        // Create an empty reference file if binary was passed out-of-band
        fs.writeFileSync(filePath, Buffer.from([]));
      }

      savedList.push({
        id: attachmentId,
        name: att.name.replace(/[^a-zA-Z0-9._-]/g, '_'),
        size: att.size,
        mimeType: mime,
        storedFilename,
        url: `/api/v1/feedback/attachments/${attachmentId}`,
        uploadedAt: new Date(),
      });
    }

    return savedList;
  }

  /**
   * User submits a new feedback or support ticket
   */
  static async submitFeedback(
    userId: string,
    payload: CreateFeedbackInput
  ): Promise<IFeedback> {
    const user = await User.findById(userId);
    if (!user || user.status !== 'ACTIVE') {
      throw new Error('User account not found or suspended.');
    }

    const trimmedSubject = payload.subject?.trim();
    if (!trimmedSubject || trimmedSubject.length < 3 || trimmedSubject.length > 200) {
      throw new Error('Subject must be between 3 and 200 characters.');
    }

    const trimmedDesc = payload.description?.trim();
    if (!trimmedDesc || trimmedDesc.length < 5 || trimmedDesc.length > 2000) {
      throw new Error('Description must be between 5 and 2000 characters.');
    }

    const ticketId = await this.generateTicketId();
    const attachments = this.saveAttachments(ticketId, payload.attachments);

    // Auto-determine priority
    let priority: FeedbackPriority = 'MEDIUM';
    if (
      payload.category === 'TRANSACTION_ISSUE' ||
      payload.category === 'ACCOUNT_ISSUE'
    ) {
      priority = 'HIGH';
    }

    const feedback = await Feedback.create({
      ticketId,
      userId: user._id,
      userName: user.name || 'Verified User',
      userMobile: user.mobile,
      accountType: user.accountType || (user.roles?.includes('SHOP_OWNER') ? 'SHOP_OWNER' : 'CUSTOMER'),
      activeMode: payload.activeMode || user.activeMode || 'CUSTOMER',
      platform: payload.platform || 'WEB',
      appVersion: payload.appVersion || '1.0.0',
      category: payload.category,
      rating: payload.rating && payload.rating >= 1 && payload.rating <= 5 ? payload.rating : undefined,
      subject: trimmedSubject,
      description: trimmedDesc,
      attachments,
      status: 'NEW',
      priority,
      activityHistory: [
        {
          action: 'CREATED',
          actorId: user._id,
          actorName: user.name || user.mobile,
          actorRole: user.roles?.includes('SHOP_OWNER') ? 'SHOP_OWNER' : 'CUSTOMER',
          details: `Ticket created under category ${payload.category}`,
          timestamp: new Date(),
        },
      ],
    });

    return feedback;
  }

  /**
   * Retrieves feedback tickets submitted by the authenticated user
   */
  static async getUserFeedbackList(
    userId: string,
    page = 1,
    limit = 50
  ): Promise<{ items: Partial<IFeedback>[]; total: number }> {
    const query = { userId: new mongoose.Types.ObjectId(userId) };
    const total = await Feedback.countDocuments(query);
    const docs = await Feedback.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('-adminNotes') // Securely strip internal notes from user view
      .lean();

    return { items: docs as any, total };
  }

  /**
   * Retrieves details of a specific feedback ticket owned by the user
   */
  static async getUserFeedbackDetails(
    userId: string,
    feedbackIdOrTicket: string
  ): Promise<Partial<IFeedback>> {
    const isObjectId = mongoose.Types.ObjectId.isValid(feedbackIdOrTicket);
    const query: any = {
      userId: new mongoose.Types.ObjectId(userId),
      ...(isObjectId ? { _id: feedbackIdOrTicket } : { ticketId: feedbackIdOrTicket }),
    };

    const doc = await Feedback.findOne(query)
      .select('-adminNotes') // Strip internal notes
      .lean();

    if (!doc) {
      throw new Error('Feedback ticket not found.');
    }

    return doc as any;
  }

  /**
   * User adds a reply to an ongoing ticket
   */
  static async addUserReply(
    userId: string,
    feedbackIdOrTicket: string,
    message: string,
    rawAttachments?: { name: string; size: number; mimeType: string; dataUrl?: string }[]
  ): Promise<Partial<IFeedback>> {
    const user = await User.findById(userId);
    if (!user) throw new Error('User not found.');

    const isObjectId = mongoose.Types.ObjectId.isValid(feedbackIdOrTicket);
    const feedback = await Feedback.findOne({
      userId: new mongoose.Types.ObjectId(userId),
      ...(isObjectId ? { _id: feedbackIdOrTicket } : { ticketId: feedbackIdOrTicket }),
    });

    if (!feedback) {
      throw new Error('Feedback ticket not found or not owned by user.');
    }

    const trimmedMsg = message?.trim();
    if (!trimmedMsg || trimmedMsg.length < 2 || trimmedMsg.length > 2000) {
      throw new Error('Reply message must be between 2 and 2000 characters.');
    }

    const savedAttachments = this.saveAttachments(feedback.ticketId, rawAttachments);

    const reply: IFeedbackReply = {
      id: crypto.randomUUID(),
      senderId: user._id,
      senderName: user.name || user.mobile,
      senderRole: 'USER',
      message: trimmedMsg,
      attachments: savedAttachments.length > 0 ? savedAttachments : undefined,
      createdAt: new Date(),
    };

    feedback.adminReplies.push(reply);

    // If ticket was waiting for user or resolved, move it back to IN_PROGRESS
    if (feedback.status === 'WAITING_FOR_USER' || feedback.status === 'RESOLVED') {
      feedback.status = 'IN_PROGRESS';
    }

    feedback.activityHistory.push({
      action: 'USER_REPLIED',
      actorId: user._id,
      actorName: user.name || user.mobile,
      actorRole: 'USER',
      details: 'User posted a reply to the ticket',
      timestamp: new Date(),
    });

    await feedback.save();

    const result = feedback.toObject();
    delete (result as any).adminNotes;
    return result;
  }

  /**
   * Streams a requested attachment verifying user ownership or admin privileges
   */
  static async getAttachmentFile(
    userId: string,
    attachmentId: string,
    isAdmin: boolean
  ): Promise<{ filePath: string; name: string; mimeType: string }> {
    const feedback = await Feedback.findOne({
      'attachments.id': attachmentId,
    }).lean();

    if (!feedback) {
      // Check in replies
      const replyFeedback = await Feedback.findOne({
        'adminReplies.attachments.id': attachmentId,
      }).lean();

      if (!replyFeedback) {
        throw new Error('Attachment not found.');
      }

      if (!isAdmin && replyFeedback.userId.toString() !== userId) {
        throw new Error('Access denied: You do not own this attachment.');
      }

      const allAtts = replyFeedback.adminReplies.flatMap((r) => r.attachments || []);
      const match = allAtts.find((a) => a.id === attachmentId);
      if (!match) throw new Error('Attachment reference error.');

      const filePath = path.join(UPLOAD_DIR, match.storedFilename);
      if (!fs.existsSync(filePath)) {
        throw new Error('Attachment file is missing from server storage.');
      }

      return { filePath, name: match.name, mimeType: match.mimeType };
    }

    if (!isAdmin && feedback.userId.toString() !== userId) {
      throw new Error('Access denied: You do not own this attachment.');
    }

    const match = feedback.attachments.find((a) => a.id === attachmentId);
    if (!match) throw new Error('Attachment reference error.');

    const filePath = path.join(UPLOAD_DIR, match.storedFilename);
    if (!fs.existsSync(filePath)) {
      throw new Error('Attachment file is missing from server storage.');
    }

    return { filePath, name: match.name, mimeType: match.mimeType };
  }

  // ==========================================
  // Administrative Services
  // ==========================================

  /**
   * Admin: List feedback tickets with search and filters
   */
  static async getAdminFeedbackList(params: {
    search?: string;
    category?: string;
    status?: string;
    priority?: string;
    accountType?: string;
    startDate?: string;
    endDate?: string;
    sort?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: IFeedback[]; total: number; page: number; limit: number }> {
    const query: any = {};

    if (params.search) {
      const term = params.search.trim();
      const regex = new RegExp(term, 'i');
      query.$or = [
        { ticketId: regex },
        { subject: regex },
        { userName: regex },
        { userMobile: regex },
        { description: regex },
      ];
    }

    if (params.category && params.category !== 'ALL') {
      query.category = params.category;
    }

    if (params.status && params.status !== 'ALL') {
      query.status = params.status;
    }

    if (params.priority && params.priority !== 'ALL') {
      query.priority = params.priority;
    }

    if (params.accountType && params.accountType !== 'ALL') {
      query.accountType = params.accountType;
    }

    if (params.startDate || params.endDate) {
      query.createdAt = {};
      if (params.startDate) query.createdAt.$gte = new Date(params.startDate);
      if (params.endDate) query.createdAt.$lte = new Date(params.endDate);
    }

    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 20));
    const sortOrder = params.sort === 'oldest' ? 1 : -1;

    const total = await Feedback.countDocuments(query);
    const items = await Feedback.find(query)
      .sort({ createdAt: sortOrder })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return { items: items as any, total, page, limit };
  }

  /**
   * Admin: Overview metrics for the Feedback dashboard
   */
  static async getAdminFeedbackOverview(): Promise<AdminFeedbackOverview> {
    const [
      totalCount,
      newCount,
      underReviewCount,
      inProgressCount,
      waitingForUserCount,
      resolvedCount,
      closedCount,
    ] = await Promise.all([
      Feedback.countDocuments({}),
      Feedback.countDocuments({ status: 'NEW' }),
      Feedback.countDocuments({ status: 'UNDER_REVIEW' }),
      Feedback.countDocuments({ status: 'IN_PROGRESS' }),
      Feedback.countDocuments({ status: 'WAITING_FOR_USER' }),
      Feedback.countDocuments({ status: 'RESOLVED' }),
      Feedback.countDocuments({ status: 'CLOSED' }),
    ]);

    return {
      totalCount,
      newCount,
      underReviewCount,
      inProgressCount,
      waitingForUserCount,
      resolvedCount,
      closedCount,
    };
  }

  /**
   * Admin: Retrieve full feedback details including internal notes and audit history
   */
  static async getAdminFeedbackDetails(feedbackIdOrTicket: string): Promise<IFeedback> {
    const isObjectId = mongoose.Types.ObjectId.isValid(feedbackIdOrTicket);
    const query: any = isObjectId
      ? { _id: feedbackIdOrTicket }
      : { ticketId: feedbackIdOrTicket };

    const feedback = await Feedback.findOne(query).lean();
    if (!feedback) {
      throw new Error('Feedback ticket not found.');
    }

    return feedback as any;
  }

  /**
   * Admin: Update status, priority, or internal notes
   */
  static async updateAdminFeedback(
    feedbackIdOrTicket: string,
    actorId: string,
    actorName: string,
    actorRole: string,
    payload: AdminUpdateFeedbackPayload
  ): Promise<IFeedback> {
    const isObjectId = mongoose.Types.ObjectId.isValid(feedbackIdOrTicket);
    const query: any = isObjectId
      ? { _id: feedbackIdOrTicket }
      : { ticketId: feedbackIdOrTicket };

    const feedback = await Feedback.findOne(query);
    if (!feedback) {
      throw new Error('Feedback ticket not found.');
    }

    const previousStatus = feedback.status;
    const previousPriority = feedback.priority;

    if (payload.status) {
      feedback.status = payload.status;
      if (payload.status === 'RESOLVED' && !feedback.resolvedAt) {
        feedback.resolvedAt = new Date();
      }
    }

    if (payload.priority) {
      feedback.priority = payload.priority;
    }

    if (payload.adminNotes !== undefined) {
      feedback.adminNotes = payload.adminNotes.trim();
    }

    const details = [];
    if (payload.status && payload.status !== previousStatus) {
      details.push(`Status changed from ${previousStatus} to ${payload.status}`);
    }
    if (payload.priority && payload.priority !== previousPriority) {
      details.push(`Priority changed from ${previousPriority} to ${payload.priority}`);
    }
    if (payload.adminNotes) {
      details.push('Internal notes updated');
    }

    feedback.activityHistory.push({
      action: 'ADMIN_UPDATED',
      actorId: new mongoose.Types.ObjectId(actorId),
      actorName,
      actorRole,
      details: details.join(' • ') || 'Ticket updated by admin',
      timestamp: new Date(),
    });

    await feedback.save();

    // If status changed, send an in-app notification to the user
    if (payload.status && payload.status !== previousStatus) {
      await Notification.create({
        title: `Ticket #${feedback.ticketId} Status Update`,
        body: `Your ticket "${feedback.subject}" status is now ${payload.status.replace(/_/g, ' ')}.`,
        targetAudience: 'SELECTED_USERS',
        targetUserIds: [feedback.userId],
        channel: 'IN_APP',
        status: 'SENT',
        sentAt: new Date(),
        sentCount: 1,
        createdBy: new mongoose.Types.ObjectId(actorId),
      });
    }

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_FEEDBACK_UPDATED',
      entityType: 'Feedback',
      entityId: feedback._id,
      reason: details.join(' • '),
      metadata: { ticketId: feedback.ticketId, status: feedback.status, priority: feedback.priority },
    });

    return feedback;
  }

  /**
   * Admin: Post response to user and optionally update status
   */
  static async replyAdminFeedback(
    feedbackIdOrTicket: string,
    actorId: string,
    actorName: string,
    actorRole: string,
    payload: AdminReplyFeedbackPayload
  ): Promise<IFeedback> {
    const isObjectId = mongoose.Types.ObjectId.isValid(feedbackIdOrTicket);
    const query: any = isObjectId
      ? { _id: feedbackIdOrTicket }
      : { ticketId: feedbackIdOrTicket };

    const feedback = await Feedback.findOne(query);
    if (!feedback) {
      throw new Error('Feedback ticket not found.');
    }

    const trimmedMsg = payload.message?.trim();
    if (!trimmedMsg || trimmedMsg.length < 2 || trimmedMsg.length > 2000) {
      throw new Error('Reply message must be between 2 and 2000 characters.');
    }

    const reply: IFeedbackReply = {
      id: crypto.randomUUID(),
      senderId: new mongoose.Types.ObjectId(actorId),
      senderName: actorName,
      senderRole: 'ADMIN',
      message: trimmedMsg,
      createdAt: new Date(),
    };

    feedback.adminReplies.push(reply);
    feedback.adminResponse = trimmedMsg;
    feedback.respondedBy = actorName;

    const previousStatus = feedback.status;
    const newStatus = payload.status || (feedback.status === 'NEW' ? 'UNDER_REVIEW' : feedback.status);
    feedback.status = newStatus;

    if (newStatus === 'RESOLVED' && !feedback.resolvedAt) {
      feedback.resolvedAt = new Date();
    }

    feedback.activityHistory.push({
      action: 'ADMIN_REPLIED',
      actorId: new mongoose.Types.ObjectId(actorId),
      actorName,
      actorRole,
      details: `Admin replied. Status set to ${newStatus}`,
      timestamp: new Date(),
    });

    await feedback.save();

    // In-app notification to the user
    await Notification.create({
      title: `Response Received: Ticket #${feedback.ticketId}`,
      body: `Support team replied to "${feedback.subject}": "${trimmedMsg.slice(0, 120)}${trimmedMsg.length > 120 ? '...' : ''}"`,
      targetAudience: 'SELECTED_USERS',
      targetUserIds: [feedback.userId],
      channel: 'IN_APP',
      status: 'SENT',
      sentAt: new Date(),
      sentCount: 1,
      createdBy: new mongoose.Types.ObjectId(actorId),
    });

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'ADMIN_FEEDBACK_REPLIED',
      entityType: 'Feedback',
      entityId: feedback._id,
      reason: `Support reply to ticket #${feedback.ticketId}`,
      metadata: { ticketId: feedback.ticketId, newStatus },
    });

    return feedback;
  }
}
