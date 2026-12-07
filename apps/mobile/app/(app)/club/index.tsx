import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { clubService, ClubItem } from '../../../src/services/club.service';
import { sportService } from '../../../src/services/sport.service';
import { useAuthStore } from '../../../src/stores/auth.store';
import { AppTextInput } from '../../../src/components/common';

const PRIVACY_LABELS: Record<string, { label: string; color: string }> = {
  OPEN: { label: 'Open', color: theme.colors.success },
  APPROVAL: { label: 'Approval', color: '#F59E0B' },
  INVITE_ONLY: { label: 'Invite Only', color: '#8B5CF6' },
};

export default function ClubsScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [tab, setTab] = useState<'my' | 'discover'>('discover');
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [selectedSportId, setSelectedSportId] = useState<string>('');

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
    queryKey: ['clubs', 'discover', search, cityFilter, selectedSportId],
    queryFn: () =>
      clubService.exploreClubs({
        search: search.trim() || undefined,
        city: cityFilter.trim() || undefined,
        sportId: selectedSportId || undefined,
        limit: 40,
      }),
  });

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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clubs'] });
    },
  });

  const clubsList = useMemo(() => {
    if (tab === 'my') {
      const list = myData?.clubs || [];
      return list.filter((c) => {
        const matchSearch =
          !search.trim() ||
          c.name.toLowerCase().includes(search.trim().toLowerCase()) ||
          (c.city || '').toLowerCase().includes(search.trim().toLowerCase());
        const matchSport = !selectedSportId || c.sportId === selectedSportId;
        const matchCity =
          !cityFilter.trim() ||
          (c.city || '').toLowerCase().includes(cityFilter.trim().toLowerCase());
        return matchSearch && matchSport && matchCity;
      });
    }
    return discoverData?.clubs || [];
  }, [tab, myData, discoverData, search, cityFilter, selectedSportId]);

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
            <Image source={{ uri: item.avatarUrl }} style={styles.avatar} />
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
              <View style={[styles.privacyPill, { borderColor: badge.color + '55', backgroundColor: badge.color + '18' }]}>
                <Text style={[styles.privacyText, { color: badge.color }]}>{badge.label}</Text>
              </View>
            </View>
            <Text style={styles.metaText} numberOfLines={1}>
              {sportLabel} · {item.city || item.region || 'Tunisia'} · {item.memberCount ?? item.membersCount} members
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
          onPress={() => router.push('/(app)/club/create' as any)}
        >
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.createActionText}>{isSuperAdmin ? 'Create' : 'Request'}</Text>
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
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={clubsList}
          keyExtractor={(item) => item.id}
          renderItem={renderClubCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => (tab === 'my' ? refetchMy() : refetchDiscover())}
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
                    onPress={() => {
                      setSearch('');
                      setCityFilter('');
                      setSelectedSportId('');
                    }}
                  >
                    <Text style={styles.emptyPrimaryText}>Clear Filters</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.emptySecondaryBtn}
                  onPress={() => router.push('/(app)/club/create' as any)}
                >
                  <Text style={styles.emptySecondaryText}>
                    {isSuperAdmin ? 'Create Club' : 'Request a Club'}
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
