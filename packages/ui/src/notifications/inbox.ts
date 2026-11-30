export type InboxCategory = 'payment' | 'purchase' | 'reminder' | 'invitation' | 'security' | 'system';

export interface InboxItem {
  id: string;
  category: InboxCategory;
  referenceType: string | null;
  referenceId: string | null;
  isRead: boolean;
  createdAt: string;
}

export const NOTIFICATION_FILTERS: Array<'all' | InboxCategory> = [
  'all',
  'payment',
  'purchase',
  'reminder',
  'invitation',
  'security',
  'system',
];

export function filterNotifications<T extends InboxItem>(
  items: T[],
  category: 'all' | InboxCategory,
): T[] {
  if (category === 'all') return items;
  return items.filter((item) => item.category === category);
}

export function relativeNotificationTime(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.max(0, Math.round((now - then) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleString();
}

export function unreadAfterRead(count: number, wasUnread: boolean): number {
  if (!wasUnread) return count;
  return Math.max(0, count - 1);
}

export function notificationDestination(item: Pick<InboxItem, 'referenceType' | 'referenceId'>):
  | 'transactions'
  | 'customers'
  | 'invitation'
  | null {
  if (!item.referenceType || !item.referenceId) return null;
  if (item.referenceType === 'payment' || item.referenceType === 'purchase' || item.referenceType === 'credit') {
    return 'transactions';
  }
  if (item.referenceType === 'customer') return 'customers';
  if (item.referenceType === 'invitation') return 'invitation';
  return null;
}
