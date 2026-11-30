import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { KeyboardAwareScreen } from './layout/KeyboardAwareScreen';
import { Icon } from './primitives/Icon';
import { linkCustomerShop, searchShopByMobile, ShopSearchResult } from '../api/client';
import { queryKeys } from '../query/queryKeys';

interface InvitationAcceptanceViewProps {
  initialToken?: string;
  onAccepted?: (shopCustomerId: string) => void;
  onCancel?: () => void;
}

type SearchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'found'; shop: ShopSearchResult }
  | { kind: 'not_found' }
  | { kind: 'invalid'; message: string }
  | { kind: 'error'; message: string };

function nationalDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, 10);
}

export function InvitationAcceptanceView({
  onAccepted,
  onCancel,
}: InvitationAcceptanceViewProps) {
  const { colors, isDark } = useTheme();
  const { insets } = useResponsive();
  const queryClient = useQueryClient();
  const bottomInset = Math.max(insets.bottom, 16);

  const [mobile, setMobile] = useState('');
  const [searchState, setSearchState] = useState<SearchState>({ kind: 'idle' });
  const [successInfo, setSuccessInfo] = useState<string | null>(null);

  const linkMutation = useMutation({
    mutationFn: async (shopId: string) => {
      const res = await linkCustomerShop(shopId);
      if (!res.success) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: (data) => {
      setSuccessInfo(
        data.alreadyLinked
          ? `${data.shopName} is already connected to your account.`
          : `Connected to ${data.shopName}.`
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.customerShops });
      if (!data.alreadyLinked && onAccepted) {
        setTimeout(() => onAccepted(data.shopCustomerId), 1200);
      }
    },
  });

  const handleSearch = async () => {
    setSuccessInfo(null);
    linkMutation.reset();
    const digits = nationalDigits(mobile);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setSearchState({ kind: 'invalid', message: 'Enter a valid 10-digit mobile number.' });
      return;
    }
    setSearchState({ kind: 'loading' });
    try {
      const res = await searchShopByMobile(`+91${digits}`);
      if (!res.success) {
        const invalid = res.error.code === 'INVALID_MOBILE';
        setSearchState(
          invalid
            ? { kind: 'invalid', message: res.error.message }
            : { kind: 'error', message: res.error.message }
        );
        return;
      }
      if (res.data.status !== 'FOUND' || !res.data.shops?.length) {
        setSearchState({ kind: 'not_found' });
        return;
      }
      setSearchState({ kind: 'found', shop: res.data.shops[0] });
    } catch {
      setSearchState({ kind: 'error', message: 'Could not reach Hisaab. Check your connection and try again.' });
    }
  };

  const shop = searchState.kind === 'found' ? searchState.shop : null;
  const searching = searchState.kind === 'loading';

  return (
    <KeyboardAwareScreen
      style={styles.container}
      contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomInset + 24 }]}
      extraScrollHeight={24}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Link Your Store</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Enter your shop owner's mobile number to find and connect your store.
        </Text>

        <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Shop owner mobile number</Text>
        <View style={styles.inputRow}>
          <View style={[styles.codeBox, { borderColor: colors.border, backgroundColor: isDark ? colors.surfaceSecondary : '#FFF7F8' }]}>
            <Text style={[styles.codeText, { color: colors.text }]}>+91</Text>
          </View>
          <TextInput
            style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
            placeholder="10-digit mobile number"
            placeholderTextColor={colors.placeholder}
            value={mobile}
            onChangeText={(value) => {
              setMobile(nationalDigits(value));
              setSearchState({ kind: 'idle' });
              setSuccessInfo(null);
            }}
            keyboardType="number-pad"
            maxLength={10}
          />
          <TouchableOpacity
            style={[styles.searchBtn, { backgroundColor: colors.primary }, searching && styles.disabled]}
            onPress={handleSearch}
            disabled={searching}
          >
            {searching ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Icon name="search" size={16} color="#FFFFFF" />
                <Text style={styles.searchBtnText}>Search</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {searchState.kind === 'invalid' && (
          <Text style={[styles.message, { color: colors.danger }]}>{searchState.message}</Text>
        )}
        {searchState.kind === 'error' && (
          <View style={styles.messageRow}>
            <Text style={[styles.message, { color: colors.danger, flex: 1 }]}>{searchState.message}</Text>
            <TouchableOpacity onPress={handleSearch}>
              <Text style={[styles.retry, { color: colors.primary }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}
        {searchState.kind === 'not_found' && (
          <Text style={[styles.message, { color: colors.textSecondary }]}>
            We couldn't find a registered Hisaab store with this mobile number. Ask the shop owner to register on Hisaab, then search again.
          </Text>
        )}

        {shop && (
          <View style={[styles.resultCard, { backgroundColor: isDark ? colors.surfaceSecondary : '#FFF7F8', borderColor: '#F3D0D6' }]}>
            <View style={[styles.shopIcon, { backgroundColor: colors.primary }]}>
              <Icon name="store" size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.shopName, { color: colors.text }]}>{shop.shopName}</Text>
              {shop.sellerName ? (
                <Text style={[styles.meta, { color: colors.textSecondary }]}>{shop.sellerName}</Text>
              ) : null}
              <Text style={[styles.meta, { color: colors.textSecondary }]}>{shop.mobileMasked}</Text>
              {shop.location ? (
                <Text style={[styles.meta, { color: colors.textSecondary }]}>{shop.location}</Text>
              ) : null}
            </View>
          </View>
        )}

        {shop?.linkStatus === 'ALREADY_LINKED' && (
          <Text style={[styles.message, { color: colors.textSecondary }]}>
            This store is already connected to your account.
          </Text>
        )}
        {shop?.linkStatus === 'BLOCKED' && (
          <Text style={[styles.message, { color: colors.danger }]}>
            This store is not available for linking.
          </Text>
        )}
        {linkMutation.isError && (
          <Text style={[styles.message, { color: colors.danger }]}>
            {linkMutation.error instanceof Error ? linkMutation.error.message : 'Could not link this store.'}
          </Text>
        )}
        {successInfo && (
          <Text style={[styles.message, { color: colors.success }]}>{successInfo}</Text>
        )}

        {shop && shop.linkStatus === 'AVAILABLE' && !successInfo && (
          <TouchableOpacity
            style={[styles.linkBtn, { backgroundColor: colors.primary }, linkMutation.isPending && styles.disabled]}
            onPress={() => linkMutation.mutate(shop.shopId)}
            disabled={linkMutation.isPending}
          >
            {linkMutation.isPending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.linkBtnText}>Link Store</Text>
            )}
          </TouchableOpacity>
        )}

        <TouchableOpacity style={styles.backBtn} onPress={onCancel}>
          <Text style={[styles.backText, { color: colors.primary }]}>Back to Dashboard</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: 16 },
  card: { borderWidth: 1, borderRadius: 20, padding: 18 },
  title: { fontSize: 22, fontWeight: '800' },
  subtitle: { marginTop: 6, fontSize: 14, lineHeight: 20 },
  inputLabel: { marginTop: 18, marginBottom: 8, fontSize: 12, fontWeight: '700' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  codeBox: { height: 48, paddingHorizontal: 12, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  codeText: { fontWeight: '800' },
  input: { flex: 1, height: 48, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, fontSize: 16 },
  searchBtn: { height: 48, borderRadius: 14, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  searchBtnText: { color: '#FFFFFF', fontWeight: '800' },
  disabled: { opacity: 0.7 },
  message: { marginTop: 12, fontSize: 13, lineHeight: 18 },
  messageRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  retry: { marginTop: 12, fontWeight: '800' },
  resultCard: { marginTop: 16, borderWidth: 1, borderRadius: 16, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' },
  shopIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  shopName: { fontSize: 16, fontWeight: '800' },
  meta: { marginTop: 2, fontSize: 13 },
  linkBtn: { marginTop: 16, height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  linkBtnText: { color: '#FFFFFF', fontWeight: '800' },
  backBtn: { marginTop: 14, alignItems: 'center', paddingVertical: 8 },
  backText: { fontWeight: '700' },
});
