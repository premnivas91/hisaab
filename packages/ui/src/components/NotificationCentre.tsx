import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { Icon, IconName } from './primitives/Icon';
import {
  deleteNotification,
  fetchNotifications,
  fetchUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  UserNotificationCategory,
  UserNotificationItem,
} from '../api/client';
import {
  filterNotifications,
  NOTIFICATION_FILTERS,
  notificationDestination,
  relativeNotificationTime,
} from '../notifications/inbox';

const CATEGORY_ICON: Record<UserNotificationCategory, IconName> = {
  payment: 'payment',
  purchase: 'receipt',
  reminder: 'calendar',
  invitation: 'share',
  security: 'shield',
  system: 'bell',
};

interface NotificationCentreProps {
  onClose: () => void;
  onUnreadChange?: (count: number) => void;
  onOpenReference?: (destination: 'transactions' | 'customers' | 'invitation', referenceId: string) => void;
}

export function NotificationCentre({ onClose, onUnreadChange, onOpenReference }: NotificationCentreProps) {
  const { colors, radius, isDark } = useTheme();
  const { isMobile, insets } = useResponsive();
  const [items, setItems] = useState<UserNotificationItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState<(typeof NOTIFICATION_FILTERS)[number]>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const [unread, setUnread] = useState(0);

  const load = useCallback(async (nextPage: number, replace: boolean) => {
    const ticket = ++requestId.current;
    const res = await fetchNotifications(nextPage, 20);
    if (ticket !== requestId.current) return;
    if (!res.success || !res.data) {
      setError(res.success ? 'Could not load notifications.' : res.error?.message || 'Could not load notifications.');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setError(null);
    setPage(res.data.page);
    setTotal(res.data.total);
    setItems((current) => (replace ? res.data!.items : [...current, ...res.data!.items]));
    const count = await fetchUnreadNotificationCount();
    if (ticket === requestId.current && count.success && count.data) {
      setUnread(count.data.count);
      onUnreadChange?.(count.data.count);
    }
    setLoading(false);
    setRefreshing(false);
  }, [onUnreadChange]);

  useEffect(() => {
    void load(1, true);
  }, [load]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const visible = filterNotifications(items, filter);

  const onOpen = async (item: UserNotificationItem) => {
    if (!item.isRead) {
      const res = await markNotificationRead(item.id);
      if (res.success) {
        setItems((current) => current.map((row) => (row.id === item.id ? { ...row, isRead: true, readAt: res.data?.readAt || row.readAt } : row)));
        setUnread((count) => {
          const next = Math.max(0, count - 1);
          onUnreadChange?.(next);
          return next;
        });
      }
    }
    const destination = notificationDestination(item);
    if (destination && item.referenceId) onOpenReference?.(destination, item.referenceId);
  };

  const onDelete = async (id: string) => {
    const res = await deleteNotification(id);
    if (!res.success) {
      setError(res.error?.message || 'Could not delete this notification.');
      return;
    }
    const removed = items.find((row) => row.id === id);
    setItems((current) => current.filter((row) => row.id !== id));
    setTotal((value) => Math.max(0, value - 1));
    if (removed && !removed.isRead) {
      setUnread((count) => {
        const next = Math.max(0, count - 1);
        onUnreadChange?.(next);
        return next;
      });
    }
  };

  const onReadAll = async () => {
    const res = await markAllNotificationsRead();
    if (!res.success) {
      setError(res.error?.message || 'Could not mark notifications as read.');
      return;
    }
    setItems((current) => current.map((row) => ({ ...row, isRead: true })));
    setUnread(0);
    onUnreadChange?.(0);
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} accessibilityLabel="Back" style={styles.back}>
          <Icon name="chevron-left" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>Notifications</Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>{unread} unread</Text>
        </View>
        <TouchableOpacity onPress={() => void onReadAll()} accessibilityLabel="Mark all as read">
          <Text style={[styles.action, { color: colors.primary }]}>Mark all as read</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filtersScroll}
        contentContainerStyle={styles.filters}
      >
        {NOTIFICATION_FILTERS.map((category) => {
          const active = filter === category;
          const count = category === 'all' ? items.length : items.filter((row) => row.category === category).length;
          return (
            <TouchableOpacity
              key={category}
              onPress={() => setFilter(category)}
              style={[
                styles.chip,
                {
                  borderRadius: radius.full,
                  backgroundColor: active ? colors.primary : isDark ? 'rgba(255,255,255,0.06)' : '#F4F4F5',
                },
              ]}
            >
              <Text style={{ color: active ? '#fff' : colors.text, fontSize: 13, fontWeight: '700' }}>
                {category === 'all' ? 'All' : category[0].toUpperCase() + category.slice(1)}
                {count > 0 ? ` ${count}` : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24, maxWidth: isMobile ? undefined : 760, alignSelf: 'center', width: '100%' }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(1, true); }} tintColor={colors.primary} />}
      >
        {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} /> : null}
        {error ? <Text style={[styles.error, { color: colors.danger || '#DC2626' }]}>{error}</Text> : null}
        {!loading && !error && visible.length === 0 ? (
          <View style={styles.empty}>
            <Icon name="bell" size={28} color={colors.textSecondary} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {filter === 'all' ? 'No notifications' : `No ${filter} notifications`}
            </Text>
            <Text style={{ color: colors.textSecondary, textAlign: 'center' }}>
              {filter === 'all'
                ? 'Payments, purchases, reminders, and invitations will appear here.'
                : 'Try another filter, or pull down to refresh.'}
            </Text>
          </View>
        ) : null}
        {visible.map((item) => (
          <TouchableOpacity
            key={item.id}
            onPress={() => void onOpen(item)}
            style={[
              styles.card,
              {
                borderColor: item.isRead ? colors.border : colors.primary,
                backgroundColor: colors.surfaceElevated || colors.background,
                borderRadius: radius.lg,
                borderLeftWidth: item.isRead ? 1 : 4,
              },
            ]}
          >
            <View style={[styles.iconWrap, { backgroundColor: item.isRead ? colors.border : colors.primary }]}>
              <Icon name={CATEGORY_ICON[item.category]} size={16} color={item.isRead ? colors.text : '#fff'} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>{item.title}</Text>
              <Text style={[styles.message, { color: colors.textSecondary }]}>{item.message}</Text>
              <Text style={[styles.time, { color: colors.textSecondary }]}>
                {item.category} · {relativeNotificationTime(item.createdAt)} · {item.isRead ? 'Read' : 'Unread'}
              </Text>
            </View>
            <TouchableOpacity onPress={() => void onDelete(item.id)} accessibilityLabel={`Delete ${item.title}`}>
              <Icon name="trash" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          </TouchableOpacity>
        ))}
        {!loading && items.length < total ? (
          <TouchableOpacity onPress={() => void load(page + 1, false)} style={styles.more}>
            <Text style={{ color: colors.primary, fontWeight: '700' }}>Load more</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  back: { padding: 4 },
  title: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2 },
  action: { fontSize: 13, fontWeight: '700' },
  filtersScroll: { flexGrow: 0, height: 48 },
  filters: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: { paddingHorizontal: 14, height: 32, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 16, gap: 10 },
  card: { flexDirection: 'row', gap: 10, padding: 12, borderWidth: 1, alignItems: 'flex-start' },
  iconWrap: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  message: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  time: { fontSize: 11, marginTop: 6 },
  empty: { alignItems: 'center', gap: 8, paddingTop: 48 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  error: { fontSize: 13, marginBottom: 8 },
  more: { alignItems: 'center', padding: 12 },
});
