import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';

const rows: Array<Record<string, any>> = [];
let clock = 0;

function matches(row: Record<string, any>, query: Record<string, any>) {
  return Object.entries(query).every(([key, value]) => {
    if (key === '_id') return String(row._id) === String(value);
    return String(row[key]) === String(value);
  });
}

jest.mock('../src/models/UserNotification', () => {
  const categories = ['payment', 'purchase', 'reminder', 'invitation', 'security', 'system'];
  return {
    USER_NOTIFICATION_CATEGORIES: categories,
    UserNotification: {
      findOne: jest.fn(async (query: Record<string, any>) => rows.find((row) => matches(row, query)) || null),
      create: jest.fn(async (doc: Record<string, any>) => {
        if (rows.some((row) => String(row.userId) === String(doc.userId) && row.dedupeKey === doc.dedupeKey)) {
          const error = new Error('duplicate') as Error & { code: number };
          error.code = 11000;
          throw error;
        }
        const saved = {
          ...doc,
          _id: new mongoose.Types.ObjectId(),
          createdAt: new Date(clock += 10),
          updatedAt: new Date(),
          isRead: false,
          isDeleted: false,
        };
        rows.push(saved);
        return saved;
      }),
      find: jest.fn((query: Record<string, any>) => {
        const matched = rows
          .filter((row) => matches(row, query))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        let skip = 0;
        let limit = matched.length;
        const chain = {
          sort: () => chain,
          skip: (value: number) => {
            skip = value;
            return chain;
          },
          limit: (value: number) => {
            limit = value;
            return chain;
          },
          then: (resolve: (value: unknown) => void, reject?: (reason: unknown) => void) =>
            Promise.resolve(matched.slice(skip, skip + limit)).then(resolve, reject),
        };
        return chain;
      }),
      countDocuments: jest.fn(async (query: Record<string, any>) => rows.filter((row) => matches(row, query)).length),
      findOneAndUpdate: jest.fn(async (query: Record<string, any>, update: Record<string, any>) => {
        const row = rows.find((item) => matches(item, query));
        if (!row) return null;
        Object.assign(row, update);
        return row;
      }),
      updateMany: jest.fn(async (query: Record<string, any>, update: Record<string, any>) => {
        let modifiedCount = 0;
        for (const row of rows.filter((item) => matches(item, query))) {
          Object.assign(row, update);
          modifiedCount += 1;
        }
        return { modifiedCount };
      }),
    },
  };
});

import { UserNotificationService, assertNotificationCategory } from '../src/services/userNotification.service';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3002,
  corsOrigins: ['http://allowed-origin.com'],
  mongodbUri: 'mongodb://127.0.0.1:27017/unused',
  jwtSecret: 'test_jwt_secret_at_least_32_characters_long_for_security',
  jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

describe('User notification engine', () => {
  const service = new UserNotificationService();
  const userA = new mongoose.Types.ObjectId().toString();
  const userB = new mongoose.Types.ObjectId().toString();

  beforeEach(() => {
    rows.splice(0, rows.length);
    clock = 0;
  });

  it('rejects an unknown category', () => {
    expect(() => assertNotificationCategory('marketing')).toThrow(/Category/);
  });

  it('creates a notification and refuses a duplicate dedupe key', async () => {
    const first = await service.notifyUser({
      userId: userA,
      title: 'Payment received',
      message: 'Rs 100 received',
      category: 'payment',
      dedupeKey: 'payment:1',
    });
    const second = await service.notifyUser({
      userId: userA,
      title: 'Payment received',
      message: 'Rs 100 received',
      category: 'payment',
      dedupeKey: 'payment:1',
    });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(String(second.notification._id)).toBe(String(first.notification._id));
    expect(rows).toHaveLength(1);
  });

  it('keeps each user isolated and paginates newest first', async () => {
    await service.notifyUser({
      userId: userA,
      title: 'Older',
      message: 'first',
      category: 'system',
      dedupeKey: 'a1',
    });
    await service.notifyUsers([userA, userB], {
      title: 'Shared event',
      message: 'second',
      category: 'invitation',
      dedupeKey: 'invite:9',
    });
    const page = await service.list(userA, 1, 1);
    expect(page.total).toBe(2);
    expect(page.items).toHaveLength(1);
    expect(page.items[0].title).toBe('Shared event');
    expect(page.items.every((item) => item.userId === userA)).toBe(true);
    const other = await service.list(userB, 1, 20);
    expect(other.total).toBe(1);
    expect(other.items[0].userId).toBe(userB);
  });

  it('marks one and all as read, then soft deletes', async () => {
    const created = await service.notifyUser({
      userId: userA,
      title: 'Reminder',
      message: 'due',
      category: 'reminder',
      dedupeKey: 'r1',
    });
    await service.notifyUser({
      userId: userA,
      title: 'Security',
      message: 'login',
      category: 'security',
      dedupeKey: 's1',
    });
    expect(await service.unreadCount(userA)).toBe(2);
    const read = await service.markRead(userA, String(created.notification._id));
    expect(read?.isRead).toBe(true);
    expect(read?.readAt).toBeTruthy();
    expect(await service.unreadCount(userA)).toBe(1);
    expect(await service.markAllRead(userA)).toBe(1);
    expect(await service.unreadCount(userA)).toBe(0);
    expect(await service.softDelete(userA, String(created.notification._id))).toBe(true);
    const list = await service.list(userA, 1, 20);
    expect(list.total).toBe(1);
    expect(list.items[0].title).toBe('Security');
  });

  it('rejects another user and an invalid id', async () => {
    const created = await service.notifyUser({
      userId: userA,
      title: 'Mine',
      message: 'private',
      category: 'purchase',
      dedupeKey: 'p1',
    });
    expect(await service.markRead(userB, String(created.notification._id))).toBeNull();
    expect(await service.softDelete(userB, String(created.notification._id))).toBe(false);
    await expect(service.markRead(userA, 'not-an-id')).rejects.toThrow(/invalid/i);
    await expect(service.softDelete(userA, 'not-an-id')).rejects.toThrow(/invalid/i);
  });

  it('rejects unauthenticated notification requests', async () => {
    const app = createApp(testConfig);
    const res = await request(app).get('/api/v1/notifications');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    const count = await request(app).get('/api/v1/notifications/unread-count');
    expect(count.status).toBe(401);
  });
});
