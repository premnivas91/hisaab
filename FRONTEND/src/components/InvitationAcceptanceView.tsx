import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { THEME } from '../theme';
import { queryKeys } from '../query/queryKeys';
import { useTheme } from '../contexts/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import {
  inspectPublicInvitation,
  acceptShopInvitation,
} from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { PublicInvitationDetailsDTO } from '@hisaab/contracts';

interface InvitationAcceptanceViewProps {
  initialToken?: string;
  onAccepted?: (shopCustomerId: string) => void;
  onCancel?: () => void;
}

export function InvitationAcceptanceView({
  initialToken = '',
  onAccepted,
  onCancel,
}: InvitationAcceptanceViewProps) {
  const { colors, isDark } = useTheme();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [tokenInput, setTokenInput] = useState(initialToken);
  const [activeToken, setActiveToken] = useState(initialToken.trim());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<string | null>(null);

  // 1. Inspect invitation details publicly
  const {
    data: inviteDetails,
    isLoading: isChecking,
    error: checkError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.publicInvitation(activeToken),
    queryFn: async () => {
      if (!activeToken) return null;
      const res = await inspectPublicInvitation(activeToken);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    enabled: !!activeToken,
  });

  // 2. Accept Invitation Mutation
  const acceptMutation = useMutation({
    mutationFn: async () => {
      setErrorMsg(null);
      if (!activeToken) throw new Error('No invitation token provided.');
      const res = await acceptShopInvitation(activeToken);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      setSuccessInfo(`Account linked to ${data.shopName}!`);
      // Invalidate customer shops list
      queryClient.invalidateQueries({ queryKey: queryKeys.customerShops });
      if (onAccepted) {
        setTimeout(() => {
          onAccepted(data.shopCustomerId);
        }, 1500);
      }
    },
    onError: (err: any) => {
      setErrorMsg(err.message || 'Failed to accept invitation.');
    },
  });

  const handleLookup = () => {
    setErrorMsg(null);
    setSuccessInfo(null);
    if (!tokenInput.trim()) {
      setErrorMsg('Please enter or paste your invitation code/token.');
      return;
    }
    setActiveToken(tokenInput.trim());
  };

  const { insets } = useResponsive();
  const bottomInset = Math.max(insets.bottom, 16);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomInset + 32 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text }]}>Store Invitation</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Link your verified Hisaab account to a local shop to see your credit balance and receipts.
          </Text>

        {/* Token Input Form */}
        <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Invitation Token or Link Code</Text>
        <View style={styles.inputRow}>
          <TextInput
            style={[styles.input, { backgroundColor: isDark ? colors.surfaceSecondary : colors.surface, borderColor: colors.border, color: colors.text }]}
            placeholder="Paste 64-character code"
            placeholderTextColor={colors.placeholder}
            value={tokenInput}
            onChangeText={setTokenInput}
            autoCapitalize="none"
          />
          <TouchableOpacity style={[styles.lookupBtn, { backgroundColor: colors.primary }]} onPress={handleLookup}>
            <Text style={styles.lookupBtnText}>Verify</Text>
          </TouchableOpacity>
        </View>

        {isChecking && (
          <View style={[styles.statusBox, { backgroundColor: colors.surfaceHighlight }]}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={[styles.statusText, { color: colors.textSecondary }]}>Validating invitation code...</Text>
          </View>
        )}

        {checkError && (
          <View style={[styles.statusBox, styles.errorBox, { backgroundColor: colors.dangerLight, borderColor: colors.border }]}>
            <Text style={[styles.errorText, { color: colors.danger }]}>
              {checkError instanceof Error ? checkError.message : 'Invalid invitation code'}
            </Text>
          </View>
        )}

        {errorMsg && (
          <View style={[styles.statusBox, styles.errorBox, { backgroundColor: colors.dangerLight, borderColor: colors.border }]}>
            <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
          </View>
        )}

        {successInfo && (
          <View style={[styles.statusBox, styles.successBox, { backgroundColor: colors.successLight, borderColor: colors.border }]}>
            <Text style={[styles.successText, { color: colors.success }]}>🎉 {successInfo}</Text>
          </View>
        )}

        {/* Valid Invitation Preview */}
        {inviteDetails && inviteDetails.isValid && (
          <View style={[styles.invitePreview, { backgroundColor: isDark ? colors.surfaceSecondary : '#f8fafc', borderColor: colors.border }]}>
            <View style={[styles.shopBadge, { backgroundColor: colors.primary }]}>
              <Text style={styles.shopBadgeText}>Verified Store</Text>
            </View>

            <Text style={[styles.shopName, { color: colors.text }]}>{inviteDetails.shopName}</Text>
            <Text style={[styles.inviteMeta, { color: colors.textSecondary }]}>
              Recipient Mobile: <Text style={[styles.bold, { color: colors.text }]}>{inviteDetails.recipientMobileMasked}</Text>
            </Text>
            <Text style={[styles.inviteMeta, { color: colors.textSecondary }]}>
              Status:{' '}
              <Text style={[styles.bold, { color: colors.success }]}>
                {inviteDetails.status}
              </Text>
            </Text>
            <Text style={[styles.inviteMeta, { color: colors.textSecondary }]}>
              Expires:{' '}
              <Text style={[styles.bold, { color: colors.text }]}>
                {new Date(inviteDetails.expiresAt).toLocaleDateString()}
              </Text>
            </Text>

            {user ? (
              <View style={[styles.authInfoBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.authInfoText, { color: colors.text }]}>
                  Logged in as: <Text style={[styles.bold, { color: colors.text }]}>{user.mobile.startsWith('+91') ? user.mobile : `+91 ${user.mobile}`}</Text>
                </Text>
                <TouchableOpacity
                  style={[
                    styles.acceptBtn,
                    { backgroundColor: colors.primary },
                    acceptMutation.isPending && styles.acceptBtnDisabled,
                  ]}
                  onPress={() => acceptMutation.mutate()}
                  disabled={acceptMutation.isPending}
                >
                  {acceptMutation.isPending ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.acceptBtnText}>Accept & Link Account</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.authNotice}>
                <Text style={[styles.authNoticeText, { color: colors.warning }]}>
                  ⚠️ Please log in with the phone number above to accept this invitation.
                </Text>
              </View>
            )}
          </View>
        )}

        {inviteDetails && !inviteDetails.isValid && (
          <View style={[styles.statusBox, styles.errorBox, { backgroundColor: colors.dangerLight, borderColor: colors.border }]}>
            <Text style={[styles.errorText, { color: colors.danger }]}>
              This invitation is {inviteDetails.status.toLowerCase()} or no longer valid.
            </Text>
          </View>
        )}

        {onCancel && (
          <TouchableOpacity style={[styles.cancelBtn, { borderColor: colors.border }]} onPress={onCancel}>
            <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>Back to Dashboard</Text>
          </TouchableOpacity>
        )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    flexGrow: 1,
    padding: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: 14,
    padding: 20,
    width: '100%',
    maxWidth: 500,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: THEME.colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginTop: 6,
    marginBottom: 16,
    lineHeight: 18,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.textSecondary,
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  input: {
    flex: 1,
    backgroundColor: THEME.colors.background,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: THEME.colors.text,
  },
  lookupBtn: {
    backgroundColor: THEME.colors.primary,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: 8,
  },
  lookupBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    backgroundColor: THEME.colors.background,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    marginBottom: 14,
    gap: 10,
  },
  statusText: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
  },
  errorBox: {
    backgroundColor: '#fef2f2',
    borderColor: '#fecaca',
  },
  errorText: {
    fontSize: 13,
    color: THEME.colors.error,
    fontWeight: '600',
  },
  successBox: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
  },
  successText: {
    fontSize: 13,
    color: THEME.colors.secondary,
    fontWeight: '700',
  },
  invitePreview: {
    backgroundColor: THEME.colors.background,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    marginBottom: 14,
  },
  shopBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#dcfce7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    marginBottom: 8,
  },
  shopBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.colors.secondary,
  },
  shopName: {
    fontSize: 18,
    fontWeight: '800',
    color: THEME.colors.text,
    marginBottom: 6,
  },
  inviteMeta: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginBottom: 4,
  },
  bold: {
    fontWeight: '700',
    color: THEME.colors.text,
  },
  authInfoBox: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border,
  },
  authInfoText: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginBottom: 12,
  },
  acceptBtn: {
    backgroundColor: THEME.colors.secondary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtnDisabled: {
    opacity: 0.6,
  },
  acceptBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 14,
  },
  authNotice: {
    marginTop: 12,
    backgroundColor: '#fffbeb',
    padding: 10,
    borderRadius: 6,
  },
  authNoticeText: {
    fontSize: 12,
    color: '#b45309',
    fontWeight: '600',
  },
  cancelBtn: {
    alignSelf: 'center',
    marginTop: 6,
    padding: 8,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.textSecondary,
  },
});
