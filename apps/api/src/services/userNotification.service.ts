import mongoose from 'mongoose';
import {
  IUserNotification,
  USER_NOTIFICATION_CATEGORIES,
  UserNotification,
  UserNotificationCategory,
} from '../models/UserNotification';

export interface NotifyUserInput {
  userId: string;
  title: string;
  message: string;
  category: UserNotificationCategory;
  dedupeKey: string;
  referenceType?: string;
  referenceId?: string;
}

export class UserNotificationError extends Error {
  constructor(
    message: string,
    readonly code: 'INVALID_CATEGORY' | 'INVALID_INPUT' | 'INVALID_ID',
  ) {
    super(message);
  }
}

export function assertNotificationCategory(value: string): UserNotificationCategory {
  if ((USER_NOTIFICATION_CATEGORIES as readonly string[]).includes(value)) {
    return value as UserNotificationCategory;
  }
  throw new UserNotificationError(
    'Category must be payment, purchase, reminder, invitation, security, or system.',
    'INVALID_CATEGORY',
  );
}

function assertInput(input: NotifyUserInput): void {
  if (!mongoose.isValidObjectId(input.userId)) {
    throw new UserNotificationError('A valid user id is required.', 'INVALID_INPUT');
  }
  if (!input.title?.trim() || !input.message?.trim() || !input.dedupeKey?.trim()) {
    throw new UserNotificationError('Title, message, and dedupeKey are required.', 'INVALID_INPUT');
  }
  assertNotificationCategory(input.category);
}

export function toNotificationDto(doc: IUserNotification | Record<string, unknown>) {
  const row = doc as IUserNotification & { _id?: { toString(): string }; id?: string };
  return {
    id: row.id || row._id?.toString(),
    userId: String(row.userId),
    title: row.title,
    message: row.message,
    category: row.category,
    referenceType: row.referenceType || null,
    referenceId: row.referenceId || null,
    isRead: Boolean(row.isRead),
    readAt: row.readAt ? new Date(row.readAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export class UserNotificationService {
  async notifyUser(input: NotifyUserInput): Promise<{ created: boolean; notification: IUserNotification }> {
    assertInput(input);
    const existing = await UserNotification.findOne({
      userId: input.userId,
      dedupeKey: input.dedupeKey.trim(),
    });
    if (existing) return { created: false, notification: existing };

    try {
      const notification = await UserNotification.create({
        userId: input.userId,
        title: input.title.trim(),
        message: input.message.trim(),
        category: input.category,
        dedupeKey: input.dedupeKey.trim(),
        referenceType: input.referenceType?.trim(),
        referenceId: input.referenceId?.trim(),
        isRead: false,
        isDeleted: false,
      });
      try {
        const { dispatchInboxPush } = await import('./pushDispatch');
        await dispatchInboxPush({
          userId: input.userId,
          notificationId: notification._id.toString(),
          title: notification.title,
          body: notification.message,
          category: notification.category,
        });
      } catch {
        // The inbox row remains if push delivery fails.
      }
      return { created: true, notification };
    } catch (error: unknown) {
      if ((error as { code?: number }).code === 11000) {
        const raced = await UserNotification.findOne({
          userId: input.userId,
          dedupeKey: input.dedupeKey.trim(),
        });
        if (raced) return { created: false, notification: raced };
      }
      throw error;
    }
  }

  async notifyUsers(userIds: string[], input: Omit<NotifyUserInput, 'userId'>) {
    const uniqueIds = [...new Set(userIds)];
    const results = [];
    for (const userId of uniqueIds) {
      results.push(await this.notifyUser({ ...input, userId }));
    }
    return results;
  }

  async list(userId: string, page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const filter = { userId, isDeleted: false };
    const [items, total] = await Promise.all([
      UserNotification.find(filter)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      UserNotification.countDocuments(filter),
    ]);
    return {
      items: items.map(toNotificationDto),
      page: safePage,
      limit: safeLimit,
      total,
    };
  }

  async unreadCount(userId: string): Promise<number> {
    return UserNotification.countDocuments({ userId, isDeleted: false, isRead: false });
  }

  async markRead(userId: string, id: string) {
    if (!mongoose.isValidObjectId(id)) {
      throw new UserNotificationError('Notification id is invalid.', 'INVALID_ID');
    }
    const updated = await UserNotification.findOneAndUpdate(
      { _id: id, userId, isDeleted: false },
      { isRead: true, readAt: new Date() },
      { new: true },
    );
    return updated ? toNotificationDto(updated) : null;
  }

  async markAllRead(userId: string): Promise<number> {
    const result = await UserNotification.updateMany(
      { userId, isDeleted: false, isRead: false },
      { isRead: true, readAt: new Date() },
    );
    return result.modifiedCount;
  }

  async softDelete(userId: string, id: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(id)) {
      throw new UserNotificationError('Notification id is invalid.', 'INVALID_ID');
    }
    const updated = await UserNotification.findOneAndUpdate(
      { _id: id, userId, isDeleted: false },
      { isDeleted: true },
      { new: true },
    );
    return Boolean(updated);
  }
}
