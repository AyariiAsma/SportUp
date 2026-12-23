import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { clubService, ClubItem } from '../../../src/services/club.service';
import { sportService } from '../../../src/services/sport.service';
import { useAuthStore } from '../../../src/stores/auth.store';
import { AppTextInput, ListSkeleton, CachedImage } from '../../../src/components/common';

const PRIVACY_LABELS: Record<string, { label: string; color: string }> = {
  OPEN: { label: 'Open', color: theme.colors.success },
  APPROVAL: { label: 'Approval', color: '#F59E0B' },
  INVITE_ONLY: { label: 'Invite Only', color: '#8B5CF6' },
};

function normalizeClubName(v: string): string {
  return v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export default function ClubsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [tab, setTab] = useState<'my' | 'discover'>('discover');
  const [search, setSearch] = useState(params.q || '');
  const [debouncedSearch, setDebouncedSearch] = useState((params.q || '').trim());
  const [cityFilter, setCityFilter] = useState('');
  const [selectedSportId, setSelectedSportId] = useState<string>('');
  const [clubTypeFilter, setClubTypeFilter] = useState<'ALL' | 'SPORT_COMMUNITY' | 'LOCAL_CLUB'>('ALL');

  useEffect(() => {
    if (typeof params.q === 'string') {
      setSearch(params.q);
    }
  }, [params.q]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const hasActiveFilters = Boolean(
    search.trim() || cityFilter.trim() || selectedSportId || clubTypeFilter !== 'ALL'
  );

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setCityFilter('');
    setSelectedSportId('');
    setClubTypeFilter('ALL');
  };

  const { data: sports = [] } = useQuery({
    queryKey: ['sports'],
    queryFn: () => sportService.getSports(),
  });

  const {
    data: discoverData,
    isLoading: discoverLoading,
    refetch: refetchDiscover,
    isRefetching: discoverRefetching,
  } = useQuery({
    queryKey: ['clubs', 'discover', debouncedSearch, cityFilter, selectedSportId, clubTypeFilter],
    queryFn: () =>
      clubService.exploreClubs({
        search: debouncedSearch || undefined,
        city: cityFilter.trim() || undefined,
        sportId: selectedSportId || undefined,
        type: clubTypeFilter === 'ALL' ? undefined : clubTypeFilter,
        limit: 40,
      }),
  });

  const { data: myRequests = [] } = useQuery({
    queryKey: ['clubs', 'my-requests'],
    queryFn: () => clubService.getMyClubRequests(),
    staleTime: 60_000,
  });

  const pendingCreationRequests = useMemo(
    () => (myRequests || []).filter((r: any) => r.status === 'PENDING'),
    [myRequests]
  );
  const canCreateDirectly =
    isSuperAdmin || (discoverData?.clubCreationPolicy ?? 'LOCAL_CLUBS_OPEN') === 'LOCAL_CLUBS_OPEN';

  const {
    data: myData,
    isLoading: myLoading,
    refetch: refetchMy,
    isRefetching: myRefetching,
  } = useQuery({
    queryKey: ['clubs', 'me'],
    queryFn: () => clubService.getMyClubs(),
  });

  const joinMutation = useMutation({
    mutationFn: (clubId: string) => clubService.joinClub(clubId),
    onMutate: async (clubId: string) => {
      await qc.cancelQueries({ queryKey: ['clubs'] });
      const prevDiscover = qc.getQueriesData<any>({ queryKey: ['clubs', 'discover'] });
      qc.setQueriesData<any>({ queryKey: ['clubs', 'discover'] }, (old: any) => {
        if (!old?.clubs) return old;
        return {
          ...old,
          clubs: old.clubs.map((c: ClubItem) =>
            c.id === clubId
              ? {
                  ...c,
                  myMembership: {
                    role: 'MEMBER',
                    status: c.privacy === 'OPEN' ? 'ACTIVE' : 'PENDING',
                  },
                  memberCount: c.privacy === 'OPEN' ? (c.memberCount ?? 0) + 1 : c.memberCount,
                }
              : c
          ),
        };
      });
      return { prevDiscover };
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.prevDiscover) {
        ctx.prevDiscover.forEach(([key, data]: [any, any]) => qc.setQueryData(key, data));
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['clubs'] });
    },
  });

  const clubsList = useMemo(() => {
    if (tab === 'my') {
      const list = myData?.clubs || [];
      const normSearch = debouncedSearch ? normalizeClubName(debouncedSearch) : '';
      return list.filter((c) => {
        const matchSearch =
          !normSearch || normalizeClubName(c.name).includes(normSearch);
        const matchSport = !selectedSportId || c.sportId === selectedSportId;
        const matchType = clubTypeFilter === 'ALL' || (c.type || 'LOCAL_CLUB') === clubTypeFilter;
        const matchCity =
          !cityFilter.trim() ||
          (c.city || '').toLowerCase().includes(cityFilter.trim().toLowerCase());
        return matchSearch && matchSport && matchType && matchCity;
      });
    }
    return discoverData?.clubs || [];
  }, [tab, myData, discoverData, debouncedSearch, cityFilter, selectedSportId, clubTypeFilter]);

  const isLoading = tab === 'my' ? myLoading : discoverLoading;
  const isRefreshing = tab === 'my' ? myRefetching : discoverRefetching;

  const renderClubCard = ({ item }: { item: ClubItem }) => {
    const badge = PRIVACY_LABELS[item.privacy] || PRIVACY_LABELS.OPEN;
    const sportLabel = item.sport?.label || item.sportType;

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.85}
        onPress={() => router.push(`/(app)/club/${item.id}` as any)}
      >
        <View style={styles.cardTop}>
          {item.avatarUrl ? (
            <CachedImage source={{ uri: item.avatarUrl }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarPlaceholder]}>
              <Ionicons name="people" size={24} color={theme.colors.primary} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Text style={styles.clubName} numberOfLines={1}>
                {item.name}
              </Text>
              {item.isOfficial || item.type === 'SPORT_COMMUNITY' ? (
                <View style={[styles.privacyPill, { borderColor: theme.colors.primary + '65', backgroundColor: theme.colors.primary + '1A' }]}>
                  <Text style={[styles.privacyText, { color: theme.colors.primary }]}>Official</Text>
                </View>
              ) : null}
              <View style={[styles.privacyPill, { borderColor: badge.color + '55', backgroundColor: badge.color + '18' }]}>
                <Text style={[styles.privacyText, { color: badge.color }]}>{badge.label}</Text>
              </View>
            </View>
            <Text style={styles.metaText} numberOfLines={1}>
              {sportLabel} · {item.type === 'SPORT_COMMUNITY' ? 'Global Community' : item.city || item.region || 'Tunisia'} · {item.memberCount ?? item.membersCount} members
            </Text>
            {item.description ? (
              <Text style={styles.descText} numberOfLines={2}>
                {item.description}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.cardFooter}>
          <View style={styles.statusRow}>
            {item.myStatus === 'ACTIVE' && (
              <View style={styles.joinedPill}>
                <Ionicons name="checkmark-circle" size={14} color={theme.colors.success} />
                <Text style={styles.joinedText}>Member ({item.myRole})</Text>
              </View>
            )}
            {item.myStatus === 'PENDING' && (
              <View style={styles.pendingPill}>
                <Ionicons name="time-outline" size={14} color="#F59E0B" />
                <Text style={styles.pendingText}>Pending Approval</Text>
              </View>
            )}
            {item.myStatus === 'BANNED' && (
              <Text style={styles.bannedText}>Banned</Text>
            )}
          </View>

          {!item.myStatus && item.privacy !== 'INVITE_ONLY' && (
            <TouchableOpacity
              style={styles.joinMiniBtn}
              onPress={() => joinMutation.mutate(item.id)}
              disabled={joinMutation.isPending}
            >
              <Text style={styles.joinMiniText}>
                {item.privacy === 'APPROVAL' ? 'Request' : 'Join'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Clubs</Text>
        <TouchableOpacity
          style={styles.createActionBtn}
          onPress={() =>
            router.push({
              pathname: '/(app)/club/create',
              params: {
                ...(selectedSportId ? { defaultSportId: selectedSportId } : {}),
                ...(cityFilter.trim() ? { defaultCity: cityFilter.trim() } : {}),
              },
            } as any)
          }
        >
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.createActionText}>{canCreateDirectly ? 'Create' : 'Request'}</Text>
        </TouchableOpacity>
      </View>

      {/* Tabs: My clubs / Discover */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'discover' && styles.tabBtnActive]}
          onPress={() => setTab('discover')}
        >
          <Text style={[styles.tabText, tab === 'discover' && styles.tabTextActive]}>
            Discover ({discoverData?.total ?? 0})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'my' && styles.tabBtnActive]}
          onPress={() => setTab('my')}
        >
          <Text style={[styles.tabText, tab === 'my' && styles.tabTextActive]}>
            My clubs ({myData?.clubs?.length ?? 0})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Search & City Filter */}
      <View style={styles.filtersBox}>
        <View style={styles.inputsRow}>
          <View style={{ flex: 1.4 }}>
            <AppTextInput
              placeholder="Search clubs..."
              value={search}
              onChangeText={setSearch}
              containerStyle={{ marginBottom: 0 }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <AppTextInput
              placeholder="City..."
              value={cityFilter}
              onChangeText={setCityFilter}
              containerStyle={{ marginBottom: 0 }}
            />
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sportChips}>
          {(
            [
              { key: 'ALL', label: 'All Types' },
              { key: 'SPORT_COMMUNITY', label: 'Sport Communities' },
              { key: 'LOCAL_CLUB', label: 'Local Clubs' },
            ] as const
          ).map((t) => (
            <TouchableOpacity
              key={t.key}
              style={[styles.sportChip, clubTypeFilter === t.key && styles.sportChipActive]}
              onPress={() => setClubTypeFilter(t.key)}
            >
              <Text style={[styles.sportChipText, clubTypeFilter === t.key && styles.sportChipTextActive]}>
                {t.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sportChips}>
          <TouchableOpacity
            style={[styles.sportChip, !selectedSportId && styles.sportChipActive]}
            onPress={() => setSelectedSportId('')}
          >
            <Text style={[styles.sportChipText, !selectedSportId && styles.sportChipTextActive]}>
              All Sports
            </Text>
          </TouchableOpacity>
          {sports.map((s) => (
            <TouchableOpacity
              key={s.id}
              style={[styles.sportChip, selectedSportId === s.id && styles.sportChipActive]}
              onPress={() => setSelectedSportId(selectedSportId === s.id ? '' : s.id)}
            >
              <Text style={[styles.sportChipText, selectedSportId === s.id && styles.sportChipTextActive]}>
                {s.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {hasActiveFilters && (
          <TouchableOpacity
            onPress={clearFilters}
            style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}
          >
            <Ionicons name="close-circle-outline" size={14} color={theme.colors.primary} />
            <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>
              Clear filters
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {tab === 'my' && pendingCreationRequests.length > 0 && (
        <View style={{ paddingHorizontal: 16, marginBottom: 8, gap: 6 }}>
          {pendingCreationRequests.map((req: any) => (
            <View
              key={req.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: theme.colors.surface,
                borderRadius: 12,
                padding: 12,
                borderWidth: 1,
                borderColor: 'rgba(245,158,11,0.35)',
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.colors.text, fontWeight: '700', fontSize: 14 }}>
                  {req.name}
                </Text>
                <Text style={{ color: theme.colors.textMuted, fontSize: 12 }}>
                  {req.city || 'Local club'}
                </Text>
              </View>
              <View style={styles.pendingPill}>
                <Ionicons name="time-outline" size={14} color="#F59E0B" />
                <Text style={styles.pendingText}>Pending approval</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      {isLoading ? (
        <ListSkeleton count={4} />
      ) : (
        <FlashList
          data={clubsList}
          keyExtractor={(item) => item.id}
          renderItem={renderClubCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => { void (tab === 'my' ? refetchMy() : refetchDiscover()); }}
              tintColor={theme.colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="people-circle-outline" size={48} color={theme.colors.textMuted} />
              <Text style={styles.emptyTitle}>
                {tab === 'my' ? 'You have not joined any clubs yet' : 'No matching clubs found'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {tab === 'my'
                  ? 'Explore local communities by sport and city, or request a new club for your neighborhood.'
                  : 'Try clearing your filters or submit a club creation request.'}
              </Text>
              <View style={styles.emptyActions}>
                {tab === 'my' ? (
                  <TouchableOpacity
                    style={styles.emptyPrimaryBtn}
                    onPress={() => setTab('discover')}
                  >
                    <Text style={styles.emptyPrimaryText}>Discover Clubs</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.emptyPrimaryBtn}
                    onPress={clearFilters}
                  >
                    <Text style={styles.emptyPrimaryText}>Clear Filters</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.emptySecondaryBtn}
                  onPress={() =>
                    router.push({
                      pathname: '/(app)/club/create',
                      params: {
                        ...(selectedSportId ? { defaultSportId: selectedSportId } : {}),
                        ...(cityFilter.trim() ? { defaultCity: cityFilter.trim() } : {}),
                      },
                    } as any)
                  }
                >
                  <Text style={styles.emptySecondaryText}>
                    {canCreateDirectly
                      ? cityFilter.trim()
                        ? `Create the first club in ${cityFilter.trim()}`
                        : 'Create the first club in your city'
                      : 'Request a Club'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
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
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
  createActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  createActionText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  tabRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  tabBtnActive: { backgroundColor: theme.colors.primary },
  tabText: { color: theme.colors.textMuted, fontWeight: '700', fontSize: 13 },
  tabTextActive: { color: '#fff' },
  filtersBox: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  inputsRow: { flexDirection: 'row', gap: 8 },
  sportChips: { gap: 8, paddingBottom: 4 },
  sportChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  sportChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  sportChipText: { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '600' },
  sportChipTextActive: { color: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { padding: 16, gap: 12, paddingBottom: 40 },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    gap: 10,
  },
  cardTop: { flexDirection: 'row', gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 14 },
  avatarPlaceholder: {
    backgroundColor: theme.colors.primary + '20',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  clubName: { fontSize: 16, fontWeight: '800', color: theme.colors.text, flex: 1 },
  privacyPill: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  privacyText: { fontSize: 11, fontWeight: '700' },
  metaText: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },
  descText: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 4, lineHeight: 18 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
    paddingTop: 10,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  joinedPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  joinedText: { color: theme.colors.success, fontSize: 12, fontWeight: '700' },
  pendingPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pendingText: { color: '#F59E0B', fontSize: 12, fontWeight: '700' },
  bannedText: { color: '#EF4444', fontSize: 12, fontWeight: '700' },
  joinMiniBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 10,
  },
  joinMiniText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  emptyBox: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
    gap: 10,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: theme.colors.text, textAlign: 'center' },
  emptySubtitle: { fontSize: 13, color: theme.colors.textMuted, textAlign: 'center', lineHeight: 19 },
  emptyActions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  emptyPrimaryBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emptyPrimaryText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  emptySecondaryBtn: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emptySecondaryText: { color: theme.colors.primary, fontWeight: '700', fontSize: 13 },
});
