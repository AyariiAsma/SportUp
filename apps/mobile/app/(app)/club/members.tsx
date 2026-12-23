import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { clubService } from '../../../src/services/club.service';
import { AppTextInput, CachedImage, ListSkeleton } from '../../../src/components/common';

export default function ClubMembersScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['club-members-paginated', id, debouncedSearch, page],
    queryFn: () =>
      clubService.getMembersPaginated(id!, {
        search: debouncedSearch || undefined,
        page,
        limit: 20,
      }),
    enabled: Boolean(id),
  });

  const members = data?.members ?? [];
  const meta = data?.meta;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          Members{meta ? ` (${meta.total})` : ''}
        </Text>
        <View style={{ width: 38 }} />
      </View>

      <View style={styles.searchWrap}>
        <AppTextInput
          placeholder="Search members by name..."
          value={search}
          onChangeText={setSearch}
          containerStyle={{ marginBottom: 0 }}
        />
      </View>

      {isLoading ? (
        <ListSkeleton count={5} />
      ) : (
        <FlashList
          data={members}
          keyExtractor={(item: any) => item.id || item.userId}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => { void refetch(); }}
              tintColor={theme.colors.primary}
            />
          }
          renderItem={({ item }: { item: any }) => (
            <TouchableOpacity
              style={styles.memberCard}
              onPress={() => router.push(`/(app)/user/${item.user?.id || item.userId}` as any)}
              activeOpacity={0.8}
            >
              {item.user?.avatar ? (
                <CachedImage source={{ uri: item.user.avatar }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Text style={styles.avatarText}>
                    {(item.user?.name || '?').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.user?.name || 'Athlete'}</Text>
                <Text style={styles.meta}>
                  {item.role}
                  {item.user?.city ? ` · ${item.user.city}` : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="people-outline" size={40} color={theme.colors.textMuted} />
              <Text style={styles.emptyText}>No members match your search.</Text>
            </View>
          }
          ListFooterComponent={
            meta && meta.totalPages > 1 ? (
              <View style={styles.paginationRow}>
                <TouchableOpacity
                  disabled={page <= 1}
                  onPress={() => setPage((p) => Math.max(1, p - 1))}
                  style={[styles.pageBtn, page <= 1 && { opacity: 0.4 }]}
                >
                  <Text style={styles.pageBtnText}>Prev</Text>
                </TouchableOpacity>
                <Text style={styles.meta}>
                  Page {meta.page} / {meta.totalPages}
                </Text>
                <TouchableOpacity
                  disabled={!meta.hasMore}
                  onPress={() => setPage((p) => p + 1)}
                  style={[styles.pageBtn, !meta.hasMore && { opacity: 0.4 }]}
                >
                  <Text style={styles.pageBtnText}>Next</Text>
                </TouchableOpacity>
              </View>
            ) : null
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '800' },
  searchWrap: { paddingHorizontal: 16, paddingBottom: 10 },
  listContent: { paddingHorizontal: 16, paddingBottom: 32 },
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  avatarFallback: {
    backgroundColor: theme.colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: theme.colors.primary, fontWeight: '800', fontSize: 16 },
  name: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  meta: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  emptyBox: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyText: { color: theme.colors.textMuted, fontSize: 13 },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingVertical: 16,
  },
  pageBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: theme.colors.surfaceElevated,
  },
  pageBtnText: { color: theme.colors.text, fontSize: 12, fontWeight: '700' },
});
