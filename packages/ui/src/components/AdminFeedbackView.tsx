import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  Modal,
  Platform,
  Alert,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  FeedbackItem,
  FeedbackCategory,
  FeedbackStatus,
  FeedbackPriority,
  AdminFeedbackOverview,
  AdminUpdateFeedbackPayload,
  AdminReplyFeedbackPayload,
} from '@hisaab/contracts';
import {
  fetchAdminFeedback,
  fetchAdminFeedbackOverview,
  fetchAdminFeedbackDetails,
  updateAdminFeedback,
  replyAdminFeedback,
} from '../api/client';
import { safeCaughtMessage } from '../api/userFacingError';
import { Icon } from './primitives/Icon';
import { ConfirmDialog } from './primitives/ConfirmDialog';

interface AdminFeedbackViewProps {
  isDark: boolean;
  onSelectUser?: (userId: string) => void;
}

const CATEGORIES: { key: string; label: string }[] = [
  { key: 'ALL', label: 'All Categories' },
  { key: 'GENERAL', label: 'General' },
  { key: 'BUG_REPORT', label: 'Bug Reports' },
  { key: 'FEATURE_REQUEST', label: 'Feature Requests' },
  { key: 'UI_UX', label: 'UI / UX Suggestions' },
  { key: 'TRANSACTION_ISSUE', label: 'Transactions' },
  { key: 'ACCOUNT_ISSUE', label: 'Account / Login' },
  { key: 'OTHER', label: 'Other' },
];

const STATUSES: { key: string; label: string; color: { bg: string; text: string; border: string } }[] = [
  { key: 'ALL', label: 'All Statuses', color: { bg: '#F1F5F9', text: '#475569', border: '#E2E8F0' } },
  { key: 'NEW', label: 'New', color: { bg: '#E0F2FE', text: '#0369A1', border: '#BAE6FD' } },
  { key: 'UNDER_REVIEW', label: 'Under Review', color: { bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' } },
  { key: 'IN_PROGRESS', label: 'In Progress', color: { bg: '#EDE9FE', text: '#6D28D9', border: '#DDD6FE' } },
  { key: 'WAITING_FOR_USER', label: 'Waiting for User', color: { bg: '#FFEDD5', text: '#C2410C', border: '#FED7AA' } },
  { key: 'RESOLVED', label: 'Resolved', color: { bg: '#DCFCE7', text: '#15803D', border: '#BBF7D0' } },
  { key: 'CLOSED', label: 'Closed', color: { bg: '#F1F5F9', text: '#475569', border: '#E2E8F0' } },
];

const PRIORITIES: { key: string; label: string; color: string }[] = [
  { key: 'ALL', label: 'All Priorities', color: '#64748B' },
  { key: 'LOW', label: 'Low', color: '#64748B' },
  { key: 'MEDIUM', label: 'Medium', color: '#3B82F6' },
  { key: 'HIGH', label: 'High', color: '#F59E0B' },
  { key: 'URGENT', label: 'Urgent', color: '#EF4444' },
];

export function AdminFeedbackView({ isDark, onSelectUser }: AdminFeedbackViewProps) {
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const isTablet = width >= 768 && width < 1024;

  const styles = useMemo(() => createFeedbackStyles(isDark), [isDark]);

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedPriority, setSelectedPriority] = useState('ALL');
  const [selectedAccountType, setSelectedAccountType] = useState('ALL');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  // Selected Ticket for Details Inspector
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  // Inspector Action States
  const [adminReplyText, setAdminReplyText] = useState('');
  const [internalNotesText, setInternalNotesText] = useState('');
  const [replyTransitionStatus, setReplyTransitionStatus] = useState<FeedbackStatus | ''>('');
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [notesSuccess, setNotesSuccess] = useState(false);

  // Confirmation dialogs
  const [confirmDialogVisible, setConfirmDialogVisible] = useState(false);
  const [confirmActionType, setConfirmActionType] = useState<'RESOLVE' | 'CLOSE' | null>(null);

  // 1. Fetch Overview KPIs
  const { data: overviewRes, refetch: refetchOverview } = useQuery({
    queryKey: ['admin', 'feedback', 'overview'],
    queryFn: () => fetchAdminFeedbackOverview(),
  });
  const overview = overviewRes?.success ? overviewRes.data : null;

  // 2. Fetch Tickets List
  const {
    data: feedbackListRes,
    isLoading: loadingList,
    refetch: refetchList,
  } = useQuery({
    queryKey: [
      'admin',
      'feedback',
      'list',
      {
        search: searchTerm,
        category: selectedCategory,
        status: selectedStatus,
        priority: selectedPriority,
        accountType: selectedAccountType,
        sort: sortOrder,
        page: currentPage,
      },
    ],
    queryFn: () =>
      fetchAdminFeedback({
        search: searchTerm.trim() || undefined,
        category: selectedCategory !== 'ALL' ? selectedCategory : undefined,
        status: selectedStatus !== 'ALL' ? selectedStatus : undefined,
        priority: selectedPriority !== 'ALL' ? selectedPriority : undefined,
        accountType: selectedAccountType !== 'ALL' ? selectedAccountType : undefined,
        sort: sortOrder,
        page: currentPage,
        limit: pageSize,
      }),
  });

  const feedbackItems: FeedbackItem[] = feedbackListRes?.success ? (feedbackListRes.data as any) : [];

  // 3. Fetch Selected Ticket Full Details
  const {
    data: ticketDetailsRes,
    isLoading: loadingDetails,
    refetch: refetchDetails,
  } = useQuery({
    queryKey: ['admin', 'feedback', 'details', selectedTicketId],
    queryFn: () => (selectedTicketId ? fetchAdminFeedbackDetails(selectedTicketId) : null),
    enabled: !!selectedTicketId,
  });

  const activeTicket: FeedbackItem | null =
    ticketDetailsRes && ticketDetailsRes.success ? (ticketDetailsRes.data as any) : null;

  // Populate internal notes when active ticket loads
  useEffect(() => {
    if (activeTicket) {
      setInternalNotesText(activeTicket.adminNotes || '');
      setNotesSuccess(false);
    }
  }, [activeTicket]);

  const handleRefreshAll = () => {
    refetchOverview();
    refetchList();
    if (selectedTicketId) refetchDetails();
  };

  const handleUpdateStatus = async (newStatus: FeedbackStatus) => {
    if (!selectedTicketId) return;
    try {
      const res = await updateAdminFeedback(selectedTicketId, { status: newStatus });
      if (res.success) {
        queryClient.invalidateQueries({ queryKey: ['admin', 'feedback'] });
        refetchDetails();
      } else {
        Alert.alert('Update Failed', res.error?.message || 'Could not update status');
      }
    } catch (err: any) {
      Alert.alert('Error', safeCaughtMessage(err, 'Failed to update status'));
    }
  };

  const handleUpdatePriority = async (newPriority: FeedbackPriority) => {
    if (!selectedTicketId) return;
    try {
      const res = await updateAdminFeedback(selectedTicketId, { priority: newPriority });
      if (res.success) {
        queryClient.invalidateQueries({ queryKey: ['admin', 'feedback'] });
        refetchDetails();
      }
    } catch (err: any) {
      Alert.alert('Error', safeCaughtMessage(err, 'Failed to update priority'));
    }
  };

  const handleSaveInternalNotes = async () => {
    if (!selectedTicketId) return;
    setIsSavingNotes(true);
    setNotesSuccess(false);
    try {
      const res = await updateAdminFeedback(selectedTicketId, { adminNotes: internalNotesText });
      if (res.success) {
        setNotesSuccess(true);
        setTimeout(() => setNotesSuccess(false), 3000);
        queryClient.invalidateQueries({ queryKey: ['admin', 'feedback'] });
        refetchDetails();
      }
    } catch (err: any) {
      Alert.alert('Error', safeCaughtMessage(err, 'Could not save internal notes'));
    } finally {
      setIsSavingNotes(false);
    }
  };

  const handleSendReply = async () => {
    if (!selectedTicketId) return;
    const trimmed = adminReplyText.trim();
    if (!trimmed) {
      Alert.alert('Empty Message', 'Please enter a reply message for the user.');
      return;
    }

    setIsSubmittingReply(true);
    try {
      const payload: AdminReplyFeedbackPayload = {
        message: trimmed,
        status: replyTransitionStatus || undefined,
      };

      const res = await replyAdminFeedback(selectedTicketId, payload);
      if (res.success) {
        setAdminReplyText('');
        setReplyTransitionStatus('');
        queryClient.invalidateQueries({ queryKey: ['admin', 'feedback'] });
        refetchDetails();
        Alert.alert('Success', 'Response sent and user notified in-app.');
      } else {
        Alert.alert('Reply Failed', res.error?.message || 'Could not send reply.');
      }
    } catch (err: any) {
      Alert.alert('Error', safeCaughtMessage(err, 'Failed to send reply.'));
    } finally {
      setIsSubmittingReply(false);
    }
  };

  const getStatusStyle = (status: FeedbackStatus) => {
    const s = STATUSES.find((item) => item.key === status);
    return s?.color || { bg: '#F1F5F9', text: '#475569', border: '#E2E8F0' };
  };

  const getPriorityColor = (priority: FeedbackPriority) => {
    const p = PRIORITIES.find((item) => item.key === priority);
    return p?.color || '#64748B';
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      {/* 1. TOP HEADER & METRIC CARDS */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={styles.headerIconBadge}>
              <Icon name="help-circle" size={22} color="#C8102E" />
            </View>
            <Text style={styles.headerTitle}>Feedback & Support Center</Text>
          </View>
          <Text style={styles.headerSubtitle}>
            Moderate customer suggestions, bug reports, ledger discrepancies, and direct support inquiries.
          </Text>
        </View>

        <TouchableOpacity style={styles.refreshHeaderBtn} onPress={handleRefreshAll} activeOpacity={0.7}>
          <Icon name="refresh" size={16} color="#C8102E" style={{ marginRight: 6 }} />
          <Text style={styles.refreshHeaderBtnText}>Refresh Data</Text>
        </TouchableOpacity>
      </View>

      {/* KPI Cards Grid */}
      <View style={styles.kpiGrid}>
        <TouchableOpacity
          style={[styles.kpiCard, selectedStatus === 'ALL' && styles.kpiCardActive]}
          onPress={() => setSelectedStatus('ALL')}
          activeOpacity={0.75}
        >
          <Text style={styles.kpiLabel}>TOTAL TICKETS</Text>
          <Text style={styles.kpiValue}>{overview?.totalCount ?? 0}</Text>
          <Text style={styles.kpiSub}>All submissions</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.kpiCard,
            { borderColor: '#BAE6FD' },
            selectedStatus === 'NEW' && styles.kpiCardActive,
          ]}
          onPress={() => setSelectedStatus('NEW')}
          activeOpacity={0.75}
        >
          <View style={styles.kpiLabelRow}>
            <Text style={[styles.kpiLabel, { color: '#0369A1' }]}>NEW</Text>
            {(overview?.newCount ?? 0) > 0 && <View style={styles.pulseDot} />}
          </View>
          <Text style={[styles.kpiValue, { color: '#0284C7' }]}>{overview?.newCount ?? 0}</Text>
          <Text style={styles.kpiSub}>Needs initial review</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.kpiCard,
            { borderColor: '#FDE68A' },
            selectedStatus === 'UNDER_REVIEW' && styles.kpiCardActive,
          ]}
          onPress={() => setSelectedStatus('UNDER_REVIEW')}
          activeOpacity={0.75}
        >
          <Text style={[styles.kpiLabel, { color: '#B45309' }]}>UNDER REVIEW</Text>
          <Text style={[styles.kpiValue, { color: '#D97706' }]}>{overview?.underReviewCount ?? 0}</Text>
          <Text style={styles.kpiSub}>Assigned to team</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.kpiCard,
            { borderColor: '#DDD6FE' },
            selectedStatus === 'IN_PROGRESS' && styles.kpiCardActive,
          ]}
          onPress={() => setSelectedStatus('IN_PROGRESS')}
          activeOpacity={0.75}
        >
          <Text style={[styles.kpiLabel, { color: '#6D28D9' }]}>IN PROGRESS</Text>
          <Text style={[styles.kpiValue, { color: '#7C3AED' }]}>{overview?.inProgressCount ?? 0}</Text>
          <Text style={styles.kpiSub}>Investigation active</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.kpiCard,
            { borderColor: '#FED7AA' },
            selectedStatus === 'WAITING_FOR_USER' && styles.kpiCardActive,
          ]}
          onPress={() => setSelectedStatus('WAITING_FOR_USER')}
          activeOpacity={0.75}
        >
          <Text style={[styles.kpiLabel, { color: '#C2410C' }]}>WAITING USER</Text>
          <Text style={[styles.kpiValue, { color: '#EA580C' }]}>{overview?.waitingForUserCount ?? 0}</Text>
          <Text style={styles.kpiSub}>Awaiting clarification</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.kpiCard,
            { borderColor: '#BBF7D0' },
            selectedStatus === 'RESOLVED' && styles.kpiCardActive,
          ]}
          onPress={() => setSelectedStatus('RESOLVED')}
          activeOpacity={0.75}
        >
          <Text style={[styles.kpiLabel, { color: '#15803D' }]}>RESOLVED</Text>
          <Text style={[styles.kpiValue, { color: '#16A34A' }]}>{overview?.resolvedCount ?? 0}</Text>
          <Text style={styles.kpiSub}>Successfully closed</Text>
        </TouchableOpacity>
      </View>

      {/* 2. FILTER & SEARCH CONTROL BAR */}
      <View style={styles.filterSectionCard}>
        <View style={styles.searchRow}>
          <View style={styles.searchInputWrapper}>
            <Icon name="search" size={16} color={isDark ? '#94A3B8' : '#64748B'} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search by ticket # (FB-XXXXX), user name, mobile, subject..."
              placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
              value={searchTerm}
              onChangeText={(txt) => {
                setSearchTerm(txt);
                setCurrentPage(1);
              }}
            />
            {searchTerm.length > 0 && (
              <TouchableOpacity onPress={() => setSearchTerm('')} style={{ padding: 4 }}>
                <Icon name="close" size={14} color={isDark ? '#94A3B8' : '#64748B'} />
              </TouchableOpacity>
            )}
          </View>

          {/* Quick Clear Button */}
          {(searchTerm ||
            selectedCategory !== 'ALL' ||
            selectedStatus !== 'ALL' ||
            selectedPriority !== 'ALL' ||
            selectedAccountType !== 'ALL') && (
            <TouchableOpacity
              style={styles.resetFiltersBtn}
              onPress={() => {
                setSearchTerm('');
                setSelectedCategory('ALL');
                setSelectedStatus('ALL');
                setSelectedPriority('ALL');
                setSelectedAccountType('ALL');
                setCurrentPage(1);
              }}
            >
              <Text style={styles.resetFiltersBtnText}>Reset Filters</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Horizontal Filters Pill Row */}
        <View style={styles.filterPillsRow}>
          {/* Category Dropdown/Scroll */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {CATEGORIES.map((c) => {
              const isSelected = selectedCategory === c.key;
              return (
                <TouchableOpacity
                  key={c.key}
                  style={[styles.filterPill, isSelected && styles.filterPillActive]}
                  onPress={() => {
                    setSelectedCategory(c.key);
                    setCurrentPage(1);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.filterPillText, isSelected && styles.filterPillTextActive]}>
                    {c.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Priority & Status Filter Badges */}
        <View style={styles.secondaryFiltersRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Text style={styles.secondaryFilterLabel}>Priority:</Text>
            {PRIORITIES.map((p) => {
              const isSelected = selectedPriority === p.key;
              return (
                <TouchableOpacity
                  key={p.key}
                  style={[
                    styles.smallFilterPill,
                    isSelected && { backgroundColor: p.color, borderColor: p.color },
                  ]}
                  onPress={() => {
                    setSelectedPriority(p.key);
                    setCurrentPage(1);
                  }}
                >
                  <Text
                    style={[
                      styles.smallFilterPillText,
                      isSelected && { color: '#FFFFFF', fontWeight: '700' },
                    ]}
                  >
                    {p.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Text style={styles.secondaryFilterLabel}>Account:</Text>
            {['ALL', 'CUSTOMER', 'SHOP_OWNER'].map((type) => {
              const isSelected = selectedAccountType === type;
              return (
                <TouchableOpacity
                  key={type}
                  style={[styles.smallFilterPill, isSelected && styles.smallFilterPillActive]}
                  onPress={() => {
                    setSelectedAccountType(type);
                    setCurrentPage(1);
                  }}
                >
                  <Text style={[styles.smallFilterPillText, isSelected && { color: '#FFFFFF' }]}>
                    {type === 'ALL' ? 'All Roles' : type.replace(/_/g, ' ')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      {/* 3. MAIN TABLE / LISTING */}
      <View style={styles.tableCard}>
        {loadingList ? (
          <View style={styles.centerLoading}>
            <ActivityIndicator size="large" color="#C8102E" />
            <Text style={styles.loadingText}>Fetching feedback and support tickets...</Text>
          </View>
        ) : feedbackItems.length === 0 ? (
          <View style={styles.emptyStateCard}>
            <Icon name="inbox" size={42} color={isDark ? '#64748B' : '#94A3B8'} />
            <Text style={styles.emptyTitle}>Zero Matching Tickets</Text>
            <Text style={styles.emptySubtitle}>
              No feedback or support issues match the current filter criteria.
            </Text>
          </View>
        ) : (
          <View>
            {/* Table Header (Desktop/Tablet) */}
            {isDesktop && (
              <View style={styles.tableHeaderRow}>
                <Text style={[styles.th, { flex: 1 }]}>TICKET ID</Text>
                <Text style={[styles.th, { flex: 2 }]}>USER & PHONE</Text>
                <Text style={[styles.th, { flex: 1.8 }]}>CATEGORY</Text>
                <Text style={[styles.th, { flex: 2.8 }]}>SUBJECT</Text>
                <Text style={[styles.th, { flex: 1.2 }]}>PRIORITY</Text>
                <Text style={[styles.th, { flex: 1.4 }]}>STATUS</Text>
                <Text style={[styles.th, { flex: 1.2 }]}>DATE</Text>
                <Text style={[styles.th, { flex: 1.2, textAlign: 'right' }]}>ACTION</Text>
              </View>
            )}

            {/* Rows */}
            {feedbackItems.map((item) => {
              const statusCol = getStatusStyle(item.status);
              const priorityCol = getPriorityColor(item.priority);

              return (
                <TouchableOpacity
                  key={item.id || (item as any)._id}
                  style={styles.tableRow}
                  onPress={() => setSelectedTicketId(item.id || (item as any)._id)}
                  activeOpacity={0.8}
                >
                  {isDesktop ? (
                    <View style={styles.desktopRowInner}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.ticketIdBadge}>#{item.ticketId}</Text>
                      </View>

                      <View style={{ flex: 2 }}>
                        <Text style={styles.userNameText} numberOfLines={1}>
                          {item.userName}
                        </Text>
                        <Text style={styles.userPhoneText}>
                          {item.userMobile} •{' '}
                          <Text style={{ fontWeight: '600' }}>{item.accountType}</Text>
                        </Text>
                      </View>

                      <View style={{ flex: 1.8 }}>
                        <Text style={styles.categoryTag} numberOfLines={1}>
                          {item.category.replace(/_/g, ' ')}
                        </Text>
                        {item.rating && (
                          <Text style={{ fontSize: 11, color: '#F59E0B' }}>
                            {'★'.repeat(item.rating)}
                          </Text>
                        )}
                      </View>

                      <View style={{ flex: 2.8, paddingRight: 8 }}>
                        <Text style={styles.subjectText} numberOfLines={1}>
                          {item.subject}
                        </Text>
                        <Text style={styles.descriptionSnippet} numberOfLines={1}>
                          {item.description}
                        </Text>
                      </View>

                      <View style={{ flex: 1.2 }}>
                        <View style={[styles.priorityPill, { borderColor: priorityCol }]}>
                          <View style={[styles.priorityDot, { backgroundColor: priorityCol }]} />
                          <Text style={[styles.priorityPillText, { color: priorityCol }]}>
                            {item.priority}
                          </Text>
                        </View>
                      </View>

                      <View style={{ flex: 1.4 }}>
                        <View
                          style={[
                            styles.statusPill,
                            { backgroundColor: statusCol.bg, borderColor: statusCol.border },
                          ]}
                        >
                          <Text style={[styles.statusPillText, { color: statusCol.text }]}>
                            {item.status.replace(/_/g, ' ')}
                          </Text>
                        </View>
                      </View>

                      <View style={{ flex: 1.2 }}>
                        <Text style={styles.dateText}>
                          {new Date(item.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </Text>
                      </View>

                      <View style={{ flex: 1.2, alignItems: 'flex-end' }}>
                        <View style={styles.inspectBtn}>
                          <Text style={styles.inspectBtnText}>Inspect →</Text>
                        </View>
                      </View>
                    </View>
                  ) : (
                    /* Mobile Card View */
                    <View style={styles.mobileCardInner}>
                      <View style={styles.mobileHeader}>
                        <View>
                          <Text style={styles.ticketIdBadge}>#{item.ticketId}</Text>
                          <Text style={styles.userNameText}>{item.userName}</Text>
                          <Text style={styles.userPhoneText}>
                            {item.userMobile} • {item.accountType}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <View
                            style={[
                              styles.statusPill,
                              { backgroundColor: statusCol.bg, borderColor: statusCol.border },
                            ]}
                          >
                            <Text style={[styles.statusPillText, { color: statusCol.text }]}>
                              {item.status.replace(/_/g, ' ')}
                            </Text>
                          </View>
                          <View style={[styles.priorityPill, { borderColor: priorityCol, marginTop: 4 }]}>
                            <View style={[styles.priorityDot, { backgroundColor: priorityCol }]} />
                            <Text style={[styles.priorityPillText, { color: priorityCol }]}>
                              {item.priority}
                            </Text>
                          </View>
                        </View>
                      </View>
                      <Text style={styles.subjectText}>{item.subject}</Text>
                      <Text style={styles.descriptionSnippet} numberOfLines={2}>
                        {item.description}
                      </Text>
                      <View style={styles.mobileFooter}>
                        <Text style={styles.dateText}>
                          {new Date(item.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </Text>
                        <Text style={styles.inspectBtnText}>Inspect & Reply →</Text>
                      </View>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* 4. TICKET INSPECTOR MODAL */}
      <Modal
        visible={!!selectedTicketId}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedTicketId(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.inspectorContainer}>
            {/* Modal Header */}
            <View style={styles.inspectorHeader}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={styles.inspectorTicketId}>
                    Ticket #{activeTicket?.ticketId || selectedTicketId}
                  </Text>
                  {activeTicket && (
                    <View
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor: getStatusStyle(activeTicket.status).bg,
                          borderColor: getStatusStyle(activeTicket.status).border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          { color: getStatusStyle(activeTicket.status).text },
                        ]}
                      >
                        {activeTicket.status.replace(/_/g, ' ')}
                      </Text>
                    </View>
                  )}
                </View>
                <Text style={styles.inspectorSubject}>{activeTicket?.subject}</Text>
              </View>

              <TouchableOpacity
                onPress={() => setSelectedTicketId(null)}
                style={styles.inspectorCloseBtn}
                activeOpacity={0.7}
              >
                <Icon name="close" size={20} color={isDark ? '#F1F5F9' : '#0F172A'} />
              </TouchableOpacity>
            </View>

            {/* Modal Body */}
            {loadingDetails || !activeTicket ? (
              <View style={styles.centerLoading}>
                <ActivityIndicator size="large" color="#C8102E" />
                <Text style={styles.loadingText}>Loading ticket details and conversation...</Text>
              </View>
            ) : (
              <ScrollView style={styles.inspectorBody} showsVerticalScrollIndicator={false}>
                {/* User & Client Intelligence Card */}
                <View style={styles.userIntelligenceCard}>
                  <View style={styles.intelligenceCol}>
                    <Text style={styles.intelLabel}>SUBMITTED BY</Text>
                    <Text style={styles.intelValue}>{activeTicket.userName}</Text>
                    <Text style={styles.intelSub}>{activeTicket.userMobile}</Text>
                  </View>

                  <View style={styles.intelligenceCol}>
                    <Text style={styles.intelLabel}>ACCOUNT / MODE</Text>
                    <Text style={styles.intelValue}>{activeTicket.accountType}</Text>
                    <Text style={styles.intelSub}>Mode: {activeTicket.activeMode}</Text>
                  </View>

                  <View style={styles.intelligenceCol}>
                    <Text style={styles.intelLabel}>ENVIRONMENT</Text>
                    <Text style={styles.intelValue}>
                      {activeTicket.platform} • v{activeTicket.appVersion}
                    </Text>
                    <Text style={styles.intelSub}>
                      {new Date(activeTicket.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  </View>

                  <View style={styles.intelligenceCol}>
                    <Text style={styles.intelLabel}>CATEGORY & RATING</Text>
                    <Text style={styles.intelValue}>
                      {activeTicket.category.replace(/_/g, ' ')}
                    </Text>
                    <Text style={{ fontSize: 13, color: '#F59E0B' }}>
                      {activeTicket.rating ? '★'.repeat(activeTicket.rating) : 'Unrated'}
                    </Text>
                  </View>
                </View>

                {/* Subject & Description Card */}
                <View style={styles.descriptionCard}>
                  <Text style={styles.cardSectionHeading}>Original Inquiry / Description</Text>
                  <Text style={styles.fullDescriptionText}>{activeTicket.description}</Text>

                  {/* Attachments Section */}
                  {activeTicket.attachments && activeTicket.attachments.length > 0 && (
                    <View style={styles.inspectorAttachments}>
                      <Text style={styles.attachmentsTitle}>
                        Attached Files ({activeTicket.attachments.length}):
                      </Text>
                      <View style={{ gap: 8, marginTop: 8 }}>
                        {activeTicket.attachments.map((att) => (
                          <View key={att.id} style={styles.attachmentItemRow}>
                            <Icon name="receipt" size={16} color="#C8102E" style={{ marginRight: 8 }} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.attachmentItemName}>{att.name}</Text>
                              <Text style={styles.attachmentItemMeta}>
                                {(att.size / (1024 * 1024)).toFixed(2)} MB • {att.mimeType}
                              </Text>
                            </View>
                            <TouchableOpacity
                              style={styles.downloadAttachmentBtn}
                              onPress={() => {
                                if (Platform.OS === 'web') {
                                  window.open(att.url, '_blank');
                                } else {
                                  Alert.alert('Attachment', `File URL: ${att.url}`);
                                }
                              }}
                            >
                              <Text style={styles.downloadAttachmentText}>View File ↗</Text>
                            </TouchableOpacity>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </View>

                {/* Conversation Thread */}
                <View style={styles.threadCard}>
                  <Text style={styles.cardSectionHeading}>Conversation & Audit Timeline</Text>

                  {/* Initial Ticket Message */}
                  <View style={styles.userMessageBubble}>
                    <View style={styles.bubbleHeader}>
                      <Text style={styles.bubbleAuthor}>{activeTicket.userName} (Customer)</Text>
                      <Text style={styles.bubbleTime}>
                        {new Date(activeTicket.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </Text>
                    </View>
                    <Text style={styles.bubbleText}>{activeTicket.description}</Text>
                  </View>

                  {/* User & Admin Replies */}
                  {activeTicket.adminReplies &&
                    activeTicket.adminReplies.map((reply) => {
                      const isAdmin = reply.senderRole === 'ADMIN';
                      return (
                        <View
                          key={reply.id}
                          style={[
                            styles.replyBubble,
                            isAdmin ? styles.adminBubble : styles.userMessageBubble,
                          ]}
                        >
                          <View style={styles.bubbleHeader}>
                            <Text style={[styles.bubbleAuthor, isAdmin && { color: '#047857' }]}>
                              {isAdmin ? `🛡 ${reply.senderName} (Support)` : `${reply.senderName} (User)`}
                            </Text>
                            <Text style={styles.bubbleTime}>
                              {new Date(reply.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </Text>
                          </View>
                          <Text style={styles.bubbleText}>{reply.message}</Text>
                        </View>
                      );
                    })}
                </View>

                {/* Admin Management & Reply Actions */}
                <View style={styles.actionPanelCard}>
                  <Text style={styles.cardSectionHeading}>Administrator Actions</Text>

                  {/* 1. Quick Status & Priority Toggles */}
                  <View style={styles.togglesRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.actionFieldLabel}>Change Ticket Status:</Text>
                      <View style={styles.actionPillsWrap}>
                        {(['NEW', 'UNDER_REVIEW', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED'] as FeedbackStatus[]).map(
                          (st) => {
                            const isCurrent = activeTicket.status === st;
                            return (
                              <TouchableOpacity
                                key={st}
                                style={[
                                  styles.statusActionBtn,
                                  isCurrent && { backgroundColor: '#C8102E', borderColor: '#C8102E' },
                                ]}
                                onPress={() => {
                                  if (st === 'CLOSED' || st === 'RESOLVED') {
                                    setConfirmActionType(st === 'CLOSED' ? 'CLOSE' : 'RESOLVE');
                                    setConfirmDialogVisible(true);
                                  } else {
                                    handleUpdateStatus(st);
                                  }
                                }}
                              >
                                <Text
                                  style={[
                                    styles.statusActionBtnText,
                                    isCurrent && { color: '#FFFFFF', fontWeight: '700' },
                                  ]}
                                >
                                  {st.replace(/_/g, ' ')}
                                </Text>
                              </TouchableOpacity>
                            );
                          }
                        )}
                      </View>
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.actionFieldLabel}>Change Priority:</Text>
                      <View style={styles.actionPillsWrap}>
                        {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as FeedbackPriority[]).map((pr) => {
                          const isCurrent = activeTicket.priority === pr;
                          const pColor = getPriorityColor(pr);
                          return (
                            <TouchableOpacity
                              key={pr}
                              style={[
                                styles.priorityActionBtn,
                                isCurrent && { backgroundColor: pColor, borderColor: pColor },
                              ]}
                              onPress={() => handleUpdatePriority(pr)}
                            >
                              <Text
                                style={[
                                  styles.priorityActionBtnText,
                                  isCurrent && { color: '#FFFFFF', fontWeight: '700' },
                                ]}
                              >
                                {pr}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  </View>

                  {/* 2. Private Internal Notes */}
                  <View style={styles.internalNotesBox}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={styles.internalNotesTitle}>
                        🔒 Private Internal Notes (Hidden from User)
                      </Text>
                      {notesSuccess && <Text style={styles.notesSavedAlert}>✓ Notes Saved</Text>}
                    </View>
                    <TextInput
                      style={styles.notesTextArea}
                      placeholder="Add engineering audit notes, developer ticket links, or internal escalation reason..."
                      placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                      value={internalNotesText}
                      onChangeText={setInternalNotesText}
                      multiline
                      numberOfLines={3}
                    />
                    <TouchableOpacity
                      style={styles.saveNotesBtn}
                      onPress={handleSaveInternalNotes}
                      disabled={isSavingNotes}
                    >
                      <Text style={styles.saveNotesBtnText}>
                        {isSavingNotes ? 'Saving...' : 'Save Internal Notes'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* 3. Send Response to User */}
                  <View style={styles.replySection}>
                    <Text style={styles.replySectionTitle}>
                      💬 Reply to User (Visible in User App + In-App Notification)
                    </Text>
                    <TextInput
                      style={styles.replyTextArea}
                      placeholder="Type your response to the user. This message will appear in their My Feedback section..."
                      placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                      value={adminReplyText}
                      onChangeText={setAdminReplyText}
                      multiline
                      numberOfLines={4}
                    />

                    <View style={styles.replyControlsRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={styles.secondaryFilterLabel}>Set Status on Send:</Text>
                        {(['WAITING_FOR_USER', 'RESOLVED', 'IN_PROGRESS'] as FeedbackStatus[]).map((st) => (
                          <TouchableOpacity
                            key={st}
                            style={[
                              styles.smallFilterPill,
                              replyTransitionStatus === st && styles.smallFilterPillActive,
                            ]}
                            onPress={() => setReplyTransitionStatus(st === replyTransitionStatus ? '' : st)}
                          >
                            <Text
                              style={[
                                styles.smallFilterPillText,
                                replyTransitionStatus === st && { color: '#FFFFFF' },
                              ]}
                            >
                              {st === 'WAITING_FOR_USER' ? 'Wait User' : st.replace(/_/g, ' ')}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>

                      <TouchableOpacity
                        style={[styles.sendReplyBtn, isSubmittingReply && { opacity: 0.7 }]}
                        onPress={handleSendReply}
                        disabled={isSubmittingReply}
                        activeOpacity={0.85}
                      >
                        {isSubmittingReply ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <>
                            <Icon name="check" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                            <Text style={styles.sendReplyBtnText}>Send Reply & Notify User</Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Confirmation Dialog before Closing / Resolving */}
      <ConfirmDialog
        visible={confirmDialogVisible}
        title={confirmActionType === 'CLOSE' ? 'Close Feedback Ticket?' : 'Mark Ticket as Resolved?'}
        message={
          confirmActionType === 'CLOSE'
            ? 'Closing this ticket marks the issue as completed. The user will be notified of this change.'
            : 'Resolving this ticket indicates the problem is fixed or inquiry addressed. The user will be notified.'
        }
        confirmText={confirmActionType === 'CLOSE' ? 'Confirm Close' : 'Confirm Resolve'}
        cancelText="Cancel"
        severity={confirmActionType === 'CLOSE' ? 'danger' : 'info'}
        onConfirm={() => {
          setConfirmDialogVisible(false);
          if (confirmActionType === 'CLOSE') handleUpdateStatus('CLOSED');
          if (confirmActionType === 'RESOLVE') handleUpdateStatus('RESOLVED');
          setConfirmActionType(null);
        }}
        onCancel={() => {
          setConfirmDialogVisible(false);
          setConfirmActionType(null);
        }}
      />
    </ScrollView>
  );
}

function createFeedbackStyles(isDark: boolean) {
  const bgSurface = isDark ? '#111827' : '#FFFFFF';
  const bgCard = isDark ? '#1F2937' : '#F8FAFC';
  const borderCol = isDark ? '#374151' : '#E2E8F0';
  const textMain = isDark ? '#F9FAFB' : '#0F172A';
  const textSub = isDark ? '#9CA3AF' : '#64748B';

  return StyleSheet.create({
    container: {
      flex: 1,
    },
    contentContainer: {
      padding: 24,
      paddingBottom: 60,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: 20,
    },
    headerIconBadge: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? 'rgba(200, 16, 46, 0.2)' : '#FFE4E6',
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      fontSize: 22,
      fontWeight: '800',
      color: textMain,
      letterSpacing: -0.3,
    },
    headerSubtitle: {
      fontSize: 13,
      color: textSub,
      marginTop: 4,
      maxWidth: 720,
    },
    refreshHeaderBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
      backgroundColor: isDark ? 'rgba(200, 16, 46, 0.15)' : '#FFF1F2',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(200, 16, 46, 0.4)' : '#FECDD3',
    },
    refreshHeaderBtnText: {
      color: '#C8102E',
      fontSize: 12,
      fontWeight: '700',
    },
    kpiGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
      marginBottom: 20,
    },
    kpiCard: {
      flex: 1,
      minWidth: 140,
      backgroundColor: bgSurface,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 12,
      padding: 14,
    },
    kpiCardActive: {
      borderWidth: 2,
      borderColor: '#C8102E',
    },
    kpiLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    kpiLabel: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.5,
      color: textSub,
    },
    pulseDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: '#0284C7',
    },
    kpiValue: {
      fontSize: 24,
      fontWeight: '800',
      color: textMain,
      marginTop: 4,
    },
    kpiSub: {
      fontSize: 11,
      color: textSub,
      marginTop: 2,
    },
    filterSectionCard: {
      backgroundColor: bgSurface,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 12,
      padding: 16,
      marginBottom: 20,
      gap: 12,
    },
    searchRow: {
      flexDirection: 'row',
      gap: 10,
      alignItems: 'center',
    },
    searchInputWrapper: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: bgCard,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 8,
      paddingHorizontal: 12,
      height: 42,
    },
    searchInput: {
      flex: 1,
      fontSize: 13,
      color: textMain,
      padding: 0,
    },
    resetFiltersBtn: {
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 8,
      backgroundColor: isDark ? '#374151' : '#F1F5F9',
    },
    resetFiltersBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: textMain,
    },
    filterPillsRow: {
      paddingVertical: 4,
    },
    filterPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: borderCol,
      backgroundColor: bgCard,
    },
    filterPillActive: {
      backgroundColor: '#C8102E',
      borderColor: '#C8102E',
    },
    filterPillText: {
      fontSize: 12,
      color: textSub,
      fontWeight: '600',
    },
    filterPillTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    secondaryFiltersRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 12,
      borderTopWidth: 1,
      borderTopColor: borderCol,
      paddingTop: 10,
    },
    secondaryFilterLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: textSub,
    },
    smallFilterPill: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: borderCol,
      backgroundColor: bgCard,
    },
    smallFilterPillActive: {
      backgroundColor: '#C8102E',
      borderColor: '#C8102E',
    },
    smallFilterPillText: {
      fontSize: 11,
      color: textSub,
      fontWeight: '600',
    },
    tableCard: {
      backgroundColor: bgSurface,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 12,
      overflow: 'hidden',
    },
    tableHeaderRow: {
      flexDirection: 'row',
      backgroundColor: bgCard,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: borderCol,
    },
    th: {
      fontSize: 11,
      fontWeight: '800',
      color: textSub,
      letterSpacing: 0.5,
    },
    tableRow: {
      borderBottomWidth: 1,
      borderBottomColor: borderCol,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    desktopRowInner: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    ticketIdBadge: {
      fontSize: 12,
      fontWeight: '800',
      color: '#C8102E',
      letterSpacing: 0.3,
    },
    userNameText: {
      fontSize: 13,
      fontWeight: '700',
      color: textMain,
    },
    userPhoneText: {
      fontSize: 11,
      color: textSub,
      marginTop: 2,
    },
    categoryTag: {
      fontSize: 12,
      fontWeight: '600',
      color: textMain,
    },
    subjectText: {
      fontSize: 13,
      fontWeight: '700',
      color: textMain,
    },
    descriptionSnippet: {
      fontSize: 11,
      color: textSub,
      marginTop: 2,
    },
    priorityPill: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      alignSelf: 'flex-start',
      gap: 4,
    },
    priorityDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    priorityPillText: {
      fontSize: 10,
      fontWeight: '800',
    },
    statusPill: {
      borderWidth: 1,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      alignSelf: 'flex-start',
    },
    statusPillText: {
      fontSize: 10,
      fontWeight: '800',
      textTransform: 'uppercase',
    },
    dateText: {
      fontSize: 11,
      color: textSub,
    },
    inspectBtn: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
      backgroundColor: isDark ? '#374151' : '#F1F5F9',
    },
    inspectBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#C8102E',
    },
    mobileCardInner: {
      gap: 6,
    },
    mobileHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
    },
    mobileFooter: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 6,
      borderTopWidth: 1,
      borderTopColor: borderCol,
      paddingTop: 8,
    },
    centerLoading: {
      padding: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadingText: {
      fontSize: 13,
      color: textSub,
      marginTop: 10,
    },
    emptyStateCard: {
      padding: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: textMain,
      marginTop: 12,
    },
    emptySubtitle: {
      fontSize: 12,
      color: textSub,
      marginTop: 4,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    inspectorContainer: {
      width: '92%',
      maxWidth: 900,
      maxHeight: '90%',
      backgroundColor: bgSurface,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 14,
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
    },
    inspectorHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      padding: 20,
      borderBottomWidth: 1,
      borderBottomColor: borderCol,
      backgroundColor: bgCard,
    },
    inspectorTicketId: {
      fontSize: 16,
      fontWeight: '800',
      color: '#C8102E',
    },
    inspectorSubject: {
      fontSize: 16,
      fontWeight: '800',
      color: textMain,
      marginTop: 4,
    },
    inspectorCloseBtn: {
      padding: 6,
    },
    inspectorBody: {
      padding: 20,
    },
    userIntelligenceCard: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      backgroundColor: bgCard,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 10,
      padding: 14,
      marginBottom: 16,
      gap: 16,
    },
    intelligenceCol: {
      flex: 1,
      minWidth: 140,
    },
    intelLabel: {
      fontSize: 10,
      fontWeight: '800',
      color: textSub,
      letterSpacing: 0.5,
    },
    intelValue: {
      fontSize: 13,
      fontWeight: '700',
      color: textMain,
      marginTop: 3,
    },
    intelSub: {
      fontSize: 11,
      color: textSub,
      marginTop: 1,
    },
    descriptionCard: {
      backgroundColor: bgCard,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 10,
      padding: 16,
      marginBottom: 16,
    },
    cardSectionHeading: {
      fontSize: 14,
      fontWeight: '800',
      color: textMain,
      marginBottom: 10,
    },
    fullDescriptionText: {
      fontSize: 13,
      color: textMain,
      lineHeight: 20,
    },
    inspectorAttachments: {
      marginTop: 14,
      borderTopWidth: 1,
      borderTopColor: borderCol,
      paddingTop: 12,
    },
    attachmentsTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: textMain,
    },
    attachmentItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: bgSurface,
      borderWidth: 1,
      borderColor: borderCol,
      padding: 10,
      borderRadius: 8,
    },
    attachmentItemName: {
      fontSize: 12,
      fontWeight: '700',
      color: textMain,
    },
    attachmentItemMeta: {
      fontSize: 10,
      color: textSub,
      marginTop: 2,
    },
    downloadAttachmentBtn: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 6,
      backgroundColor: isDark ? 'rgba(200, 16, 46, 0.15)' : '#FFE4E6',
    },
    downloadAttachmentText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#C8102E',
    },
    threadCard: {
      backgroundColor: bgCard,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 10,
      padding: 16,
      marginBottom: 16,
      gap: 12,
    },
    userMessageBubble: {
      backgroundColor: bgSurface,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 8,
      padding: 12,
    },
    adminBubble: {
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#F0FDF4',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : '#BBF7D0',
      borderRadius: 8,
      padding: 12,
      marginLeft: 20,
    },
    replyBubble: {
      borderRadius: 8,
      padding: 12,
    },
    bubbleHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 4,
    },
    bubbleAuthor: {
      fontSize: 12,
      fontWeight: '700',
      color: textMain,
    },
    bubbleTime: {
      fontSize: 10,
      color: textSub,
    },
    bubbleText: {
      fontSize: 13,
      color: textMain,
      lineHeight: 18,
    },
    actionPanelCard: {
      backgroundColor: bgCard,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 10,
      padding: 16,
      marginBottom: 20,
      gap: 16,
    },
    togglesRow: {
      flexDirection: 'row',
      gap: 16,
      flexWrap: 'wrap',
    },
    actionFieldLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: textMain,
      marginBottom: 8,
    },
    actionPillsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    statusActionBtn: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: borderCol,
      backgroundColor: bgSurface,
    },
    statusActionBtnText: {
      fontSize: 11,
      color: textMain,
      fontWeight: '600',
    },
    priorityActionBtn: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: borderCol,
      backgroundColor: bgSurface,
    },
    priorityActionBtnText: {
      fontSize: 11,
      color: textMain,
      fontWeight: '600',
    },
    internalNotesBox: {
      backgroundColor: bgSurface,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 8,
      padding: 12,
    },
    internalNotesTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: '#D97706',
    },
    notesSavedAlert: {
      fontSize: 11,
      fontWeight: '700',
      color: '#16A34A',
    },
    notesTextArea: {
      height: 70,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 6,
      padding: 8,
      fontSize: 12,
      color: textMain,
      marginTop: 8,
      textAlignVertical: 'top',
    },
    saveNotesBtn: {
      alignSelf: 'flex-end',
      marginTop: 8,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 6,
      backgroundColor: isDark ? '#374151' : '#E2E8F0',
    },
    saveNotesBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: textMain,
    },
    replySection: {
      backgroundColor: bgSurface,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 8,
      padding: 14,
    },
    replySectionTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: textMain,
      marginBottom: 8,
    },
    replyTextArea: {
      height: 90,
      borderWidth: 1,
      borderColor: borderCol,
      borderRadius: 6,
      padding: 10,
      fontSize: 13,
      color: textMain,
      textAlignVertical: 'top',
    },
    replyControlsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 12,
      flexWrap: 'wrap',
      gap: 10,
    },
    sendReplyBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 8,
      backgroundColor: '#C8102E',
    },
    sendReplyBtnText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '700',
    },
  });
}
