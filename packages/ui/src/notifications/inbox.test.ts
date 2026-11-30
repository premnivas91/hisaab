import assert from 'node:assert/strict';
import {
  filterNotifications,
  notificationDestination,
  relativeNotificationTime,
  unreadAfterRead,
} from './inbox.ts';

const item = (patch: Record<string, unknown>) => ({
  id: '1',
  category: 'payment',
  referenceType: null,
  referenceId: null,
  isRead: false,
  createdAt: new Date().toISOString(),
  ...patch,
});

const payments = filterNotifications([item({ id: 'a', category: 'payment' }), item({ id: 'b', category: 'security' })], 'payment');
assert.equal(payments.length, 1);
assert.equal(payments[0].id, 'a');
assert.equal(filterNotifications([item({})], 'all').length, 1);

assert.equal(relativeNotificationTime(new Date().toISOString()), 'Just now');
assert.equal(unreadAfterRead(3, true), 2);
assert.equal(unreadAfterRead(0, true), 0);
assert.equal(unreadAfterRead(2, false), 2);

assert.equal(notificationDestination(item({ referenceType: 'payment', referenceId: 'p1' })), 'transactions');
assert.equal(notificationDestination(item({ referenceType: 'invitation', referenceId: 'i1' })), 'invitation');
assert.equal(notificationDestination(item({})), null);

const empty = filterNotifications([], 'reminder');
assert.deepEqual(empty, []);

console.log('notification inbox tests passed');
