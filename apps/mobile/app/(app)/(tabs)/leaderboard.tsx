import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  Image,
  TouchableOpacity,
  RefreshControl,
  ScrollView,
  Modal,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { LeaderboardSkeleton } from '../../../src/components/common/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { SPORT_LIST, type SportLevel } from '@sportup/shared';
import { pointsService, type SportLeaderboardEntry } from '../../../src/services/points.service';
import { clubService } from '../../../src/services/club.service';
import { useAuthStore } from '../../../src/stores/auth.store';
import { useFeature } from '../../../src/stores/features.store';
import { StickyActionBar } from '../../../src/components/common/StickyActionBar';
import { resolveMediaUrl } from '../../../src/services/post.service';
import { theme } from '../../../src/theme';

const MEDAL: Record<number, { color: string; icon: string }> = {
  1: { color: '#FFD700', icon: '🥇' },
  2: { color: '#C0C0C0', icon: '🥈' },
  3: { color: '#CD7F32', icon: '🥉' },
};

const LEVEL_LABEL: Record<SportLevel, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
  ELITE: 'Elite',
};

const LEVEL_COLOR: Record<SportLevel, string> = {
  BEGINNER: '#4ADE80',
  INTERMEDIATE: '#2AB7CA',
  ADVANCED: '#FF6B35',
  ELITE: '#FBBF24',
};

function PodiumCard({
  entry,
  position,
  onPress,
}: {
  entry: SportLeaderboardEntry;
  position: 1 | 2 | 3;
  onPress: () => void;
}) {
  const medal = MEDAL[position];
  const isFirst = position === 1;

  return (
    <TouchableOpacity
      style={[styles.podiumCard, isFirst && styles.podiumCardFirst]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Text style={styles.podiumIcon}>{medal.icon}</Text>
      <View style={[styles.podiumAvatar, { borderColor: medal.color }]}>
        {entry.avatar ? (
          <Image source={{ uri: resolveMediaUrl(entry.avatar) }} style={styles.podiumAvatarImg} />
        ) : (
          <View style={[styles.podiumAvatarFallback, { backgroundColor: medal.color + '33' }]}>
            <Text style={[styles.podiumAvatarLetter, { color: medal.color }]}>
              {entry.name.charAt(0).toUpperCase()}
            </Text>
          </View>
        )}
      </View>
      <Text style={styles.podiumName} numberOfLines={1}>
        {entry.name}
      </Text>
      <Text style={[styles.podiumScore, { color: medal.color }]}>{entry.points} pts</Text>
      <Text style={styles.podiumLvl}>{LEVEL_LABEL[entry.level] || entry.level}</Text>
    </TouchableOpacity>
  );
}

function RankRow({
  entry,
  isMe,
  onPress,
}: {
  entry: SportLeaderboardEntry;
  isMe: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.row, isMe && styles.rowMe]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Text style={[styles.rowRank, isMe && styles.rowRankMe]}>{entry.rank}</Text>

      <View style={styles.rowAvatarWrap}>
        {entry.avatar ? (
          <Image source={{ uri: resolveMediaUrl(entry.avatar) }} style={styles.rowAvatar} />
        ) : (
          <View style={styles.rowAvatarFallback}>
            <Text style={styles.rowAvatarLetter}>{entry.name.charAt(0).toUpperCase()}</Text>
          </View>
        )}
      </View>

      <View style={styles.rowInfo}>
        <Text style={[styles.rowName, isMe && styles.rowNameMe]} numberOfLines={1}>
          {entry.name}
          {isMe ? ' (You)' : ''}
        </Text>
        <Text
          style={[
            styles.rowLevel,
            { color: LEVEL_COLOR[entry.level] ?? theme.colors.textMuted },
          ]}
        >
          {LEVEL_LABEL[entry.level] ?? entry.level}
          {entry.city ? ` · ${entry.city}` : ''}
        </Text>
      </View>

      <View style={styles.rowScoreWrap}>
        <Text style={[styles.rowScore, isMe && styles.rowScoreMe]}>{entry.points}</Text>
        <Text style={styles.rowScoreUnit}>pts</Text>
      </View>
    </TouchableOpacity>
  );
}

export default function LeaderboardScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const advancedFiltersEnabled = useFeature('leaderboardAdvancedFilters');

  const [selectedSport, setSelectedSport] = useState<string>('all');
  const [period, setPeriod] = useState<'week' | 'month' | 'all'>('all');
  const [scope, setScope] = useState<'global' | 'city' | 'club' | 'following'>('global');
  const [selectedClubId, setSelectedClubId] = useState<string | undefined>(undefined);
  const [nearMe, setNearMe] = useState(false);
  const [inspectUserId, setInspectUserId] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftScope, setDraftScope] = useState<'global' | 'following' | 'club'>('global');
  const [draftClubId, setDraftClubId] = useState<string | undefined>(undefined);

  const { data: myClubsData } = useQuery({
    queryKey: ['clubs', 'me'],
    queryFn: () => clubService.getMyClubs(),
  });
  const activeClubs = myClubsData?.activeClubs ?? [];

  const clubsForSelectedSport =
    selectedSport === 'all'
      ? activeClubs
      : activeClubs.filter(
          (c) =>
            c.sport?.name?.toLowerCase() === selectedSport.toLowerCase() ||
            c.sportId === selectedSport
        );

  const activeClubId =
    scope === 'club' ? selectedClubId || clubsForSelectedSport[0]?.id : undefined;
  const activeClubName = activeClubs.find((c) => c.id === activeClubId)?.name;

  const openFilterModal = () => {
    setDraftScope(scope === 'following' || scope === 'club' ? scope : 'global');
    setDraftClubId(selectedClubId || clubsForSelectedSport[0]?.id);
    setFilterOpen(true);
  };

  const applyFilter = () => {
    setScope(draftScope);
    setSelectedClubId(draftScope === 'club' ? draftClubId || clubsForSelectedSport[0]?.id : undefined);
    setFilterOpen(false);
  };

  const resetFilter = () => {
    setDraftScope('global');
    setDraftClubId(undefined);
    setScope('global');
    setSelectedClubId(undefined);
    setFilterOpen(false);
  };

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['points-leaderboard', selectedSport, period, scope, activeClubId, nearMe],
    queryFn: () =>
      pointsService.getLeaderboard({
        sportId: selectedSport,
        period,
        scope,
        clubId: activeClubId,
        nearMe,
        limit: 100,
        offset: 0,
      }),
    staleTime: 20_000,
  });

  const { data: inspectedAthlete, isLoading: inspectingLoading } = useQuery({
    queryKey: ['athlete-points-breakdown', inspectUserId],
    queryFn: () => pointsService.getUserPointsBreakdown(inspectUserId!),
    enabled: Boolean(inspectUserId),
  });

  const entries = data?.data ?? [];
  const showPodium = !nearMe && entries.length >= 3;
  const top3 = showPodium ? entries.slice(0, 3) : [];
  const rest = showPodium ? entries.slice(3) : entries;
  const myRank = data?.myRank;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.topHeader}>
        <View>
          <Text style={styles.heroTitle}>🏆 Leaderboard</Text>
          <Text style={styles.heroSub}>
            {data?.meta?.total ?? 0} athletes ranked · Tap anyone for breakdown
          </Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => router.push('/(app)/points' as any)}
            style={styles.pillBtn}
          >
            <Ionicons name="sparkles" size={14} color={theme.colors.primary} />
            <Text style={styles.pillBtnText}>My Pts</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push('/(app)/points/rules' as any)}
            style={[styles.pillBtn, { backgroundColor: 'rgba(42,183,202,0.14)' }]}
          >
            <Ionicons name="help-circle-outline" size={14} color={theme.colors.secondary} />
            <Text style={[styles.pillBtnText, { color: theme.colors.secondary }]}>Rules</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Sport Selector */}
      <View style={styles.filterBlock}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sportChipsRow}
        >
          <TouchableOpacity
            onPress={() => setSelectedSport('all')}
            style={[styles.sportChip, selectedSport === 'all' && styles.sportChipActive]}
          >
            <Text style={[styles.sportChipText, selectedSport === 'all' && styles.sportChipTextActive]}>
              All Sports
            </Text>
          </TouchableOpacity>
          {SPORT_LIST.map((sp) => {
            const active = selectedSport === sp.id;
            return (
              <TouchableOpacity
                key={sp.id}
                onPress={() => setSelectedSport(sp.id)}
                style={[
                  styles.sportChip,
                  active && { backgroundColor: sp.color, borderColor: sp.color },
                ]}
              >
                <Ionicons name={sp.icon as any} size={14} color={active ? '#fff' : sp.color} />
                <Text style={[styles.sportChipText, active && styles.sportChipTextActive]}>
                  {sp.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Period & Simple Filter Button */}
        <View style={[styles.tabsRow, { justifyContent: 'space-between' }]}>
          <View style={styles.segmented}>
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
              ] as const
            ).map((p) => (
              <TouchableOpacity
                key={p.id}
                onPress={() => setPeriod(p.id)}
                style={[styles.segBtn, period === p.id && styles.segBtnActive]}
              >
                <Text style={[styles.segText, period === p.id && styles.segTextActive]}>
                  {p.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            onPress={openFilterModal}
            style={[
              styles.segBtn,
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: scope !== 'global' ? theme.colors.primary : 'rgba(255,255,255,0.12)',
                paddingHorizontal: 12,
              },
              scope !== 'global' && styles.segBtnActive,
            ]}
          >
            <Ionicons name="options-outline" size={14} color="#fff" />
            <Text style={[styles.segText, { color: '#fff' }]}>Filter</Text>
          </TouchableOpacity>
        </View>

        {/* Active filter removable chip */}
        {(scope === 'following' || scope === 'club') && (
          <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginTop: 6 }}>
            <TouchableOpacity
              onPress={resetFilter}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 9999,
                backgroundColor: 'rgba(255,107,53,0.16)',
                borderWidth: 1,
                borderColor: theme.colors.primary,
              }}
            >
              <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>
                {scope === 'following'
                  ? 'Following'
                  : `Club: ${activeClubName || 'Selected'}`}
              </Text>
              <Ionicons name="close" size={14} color={theme.colors.primary} />
            </TouchableOpacity>
          </View>
        )}

        {/* Advanced City / Near Me controls gated behind feature flag */}
        {advancedFiltersEnabled && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 16, marginTop: 6 }}>
            <TouchableOpacity
              onPress={() => setScope(scope === 'city' ? 'global' : 'city')}
              style={[
                styles.segBtn,
                { borderRadius: 10, borderWidth: 1, borderColor: scope === 'city' ? theme.colors.primary : 'rgba(255,255,255,0.1)' },
                scope === 'city' && styles.segBtnActive,
              ]}
            >
              <Text style={[styles.segText, scope === 'city' && styles.segTextActive]}>
                {user?.city ? `City (${user.city})` : 'City'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setNearMe((v) => !v)}
              style={[
                styles.segBtn,
                { borderRadius: 10, borderWidth: 1, borderColor: nearMe ? theme.colors.primary : 'rgba(255,255,255,0.1)' },
                nearMe && styles.segBtnActive,
              ]}
            >
              <Text style={[styles.segText, nearMe && styles.segTextActive]}>Near Me</Text>
            </TouchableOpacity>
          </ScrollView>
        )}

        {/* Filter Bottom Sheet Modal */}
        <Modal
          visible={filterOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setFilterOpen(false)}
        >
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' }}>
            <View
              style={{
                backgroundColor: theme.colors.surface,
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
                padding: 20,
                gap: 12,
              }}
            >
              <Text style={{ color: theme.colors.text, fontSize: 18, fontWeight: '800' }}>
                Filter Leaderboard
              </Text>
              {(
                [
                  { id: 'global', label: 'Everyone' },
                  { id: 'following', label: 'Following' },
                  { id: 'club', label: 'Club' },
                ] as const
              ).map((opt) => (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => setDraftScope(opt.id)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: 14,
                    borderRadius: 12,
                    backgroundColor:
                      draftScope === opt.id ? 'rgba(255,107,53,0.16)' : theme.colors.surfaceElevated,
                    borderWidth: 1,
                    borderColor:
                      draftScope === opt.id ? theme.colors.primary : 'rgba(255,255,255,0.06)',
                  }}
                >
                  <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '700' }}>
                    {opt.label}
                  </Text>
                  {draftScope === opt.id && (
                    <Ionicons name="checkmark-circle" size={18} color={theme.colors.primary} />
                  )}
                </TouchableOpacity>
              ))}

              {draftScope === 'club' && (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: theme.colors.textMuted, fontSize: 12, fontWeight: '600' }}>
                    Clubs in selected sport
                  </Text>
                  {clubsForSelectedSport.length === 0 ? (
                    <Text style={{ color: theme.colors.textMuted, fontSize: 12 }}>
                      No clubs found for this sport.
                    </Text>
                  ) : (
                    <ScrollView style={{ maxHeight: 160 }}>
                      {clubsForSelectedSport.map((c) => {
                        const chosen = (draftClubId || clubsForSelectedSport[0]?.id) === c.id;
                        return (
                          <TouchableOpacity
                            key={c.id}
                            onPress={() => setDraftClubId(c.id)}
                            style={{
                              padding: 12,
                              borderRadius: 10,
                              marginBottom: 6,
                              backgroundColor: chosen
                                ? theme.colors.primary
                                : theme.colors.surfaceElevated,
                            }}
                          >
                            <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>
                              {c.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}
                </View>
              )}

              <StickyActionBar
                secondaryButton={{
                  title: 'Reset',
                  variant: 'outline',
                  onPress: resetFilter,
                }}
                primaryButton={{
                  title: 'Apply',
                  onPress: applyFilter,
                }}
              />
            </View>
          </View>
        </Modal>
      </View>

      {isLoading ? (
        <LeaderboardSkeleton />
      ) : (
        <FlashList
          data={rest}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <RankRow
              entry={item}
              isMe={item.id === user?.id}
              onPress={() => setInspectUserId(item.id)}
            />
          )}
          ListHeaderComponent={
            showPodium ? (
              <View style={styles.podiumRow}>
                <PodiumCard
                  entry={top3[1]}
                  position={2}
                  onPress={() => setInspectUserId(top3[1].id)}
                />
                <PodiumCard
                  entry={top3[0]}
                  position={1}
                  onPress={() => setInspectUserId(top3[0].id)}
                />
                <PodiumCard
                  entry={top3[2]}
                  position={3}
                  onPress={() => setInspectUserId(top3[2].id)}
                />
              </View>
            ) : null
          }
          contentContainerStyle={[styles.list, myRank ? { paddingBottom: 92 } : undefined]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => { void refetch(); }}
              tintColor={theme.colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyIcon}>🏁</Text>
              <Text style={styles.emptyText}>No points recorded yet for this filter.</Text>
              <Text style={styles.emptyHint}>
                Track a session or join an event to claim the #1 spot!
              </Text>
            </View>
          }
        />
      )}

      {/* Pinned My Rank Footer */}
      {myRank ? (
        <TouchableOpacity
          style={styles.pinnedMyRank}
          onPress={() => router.push('/(app)/points' as any)}
          activeOpacity={0.9}
        >
          <Text style={styles.pinnedRankNum}>#{myRank.rank}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.pinnedName} numberOfLines={1}>
              {myRank.name} (You){myRank.isHidden ? ' · Hidden' : ''}
            </Text>
            <Text style={styles.pinnedSub}>
              {LEVEL_LABEL[myRank.level]} · Tap for your breakdown
            </Text>
          </View>
          <View style={styles.pinnedPtsBadge}>
            <Text style={styles.pinnedPtsText}>{myRank.points} pts</Text>
          </View>
        </TouchableOpacity>
      ) : null}

      {/* Athlete Points Breakdown Modal */}
      <Modal
        visible={Boolean(inspectUserId)}
        transparent
        animationType="slide"
        onRequestClose={() => setInspectUserId(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Athlete Points Breakdown</Text>
              <TouchableOpacity onPress={() => setInspectUserId(null)} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            {inspectingLoading ? (
              <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 40 }} />
            ) : inspectedAthlete ? (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalBody}>
                {/* Athlete Banner */}
                <View style={styles.athleteHeader}>
                  <View style={styles.athleteAvatarWrap}>
                    {inspectedAthlete.user.avatar ? (
                      <Image
                        source={{ uri: resolveMediaUrl(inspectedAthlete.user.avatar) }}
                        style={styles.athleteAvatar}
                      />
                    ) : (
                      <Text style={styles.athleteAvatarLetter}>
                        {inspectedAthlete.user.name.charAt(0).toUpperCase()}
                      </Text>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.athleteName}>{inspectedAthlete.user.name}</Text>
                    <Text style={styles.athleteHandle}>@{inspectedAthlete.user.username}</Text>
                  </View>
                  <View style={styles.athleteTotalBox}>
                    <Text style={styles.athleteTotalVal}>{inspectedAthlete.totalPoints}</Text>
                    <Text style={styles.athleteTotalUnit}>TOTAL PTS</Text>
                  </View>
                </View>

                {/* Points by Sport */}
                <Text style={styles.modalSectionTitle}>Points by Sport</Text>
                {inspectedAthlete.sports.length === 0 ? (
                  <Text style={styles.modalEmptyText}>No sport points earned yet.</Text>
                ) : (
                  <View style={styles.sportGrid}>
                    {inspectedAthlete.sports.map((sp) => (
                      <View
                        key={sp.sportId}
                        style={[styles.sportMiniCard, { borderColor: sp.sportColor + '55' }]}
                      >
                        <View style={styles.sportMiniTop}>
                          <Ionicons name={sp.sportIcon as any} size={15} color={sp.sportColor} />
                          <Text style={styles.sportMiniName}>{sp.sportLabel}</Text>
                        </View>
                        <Text style={styles.sportMiniPts}>{sp.points} pts</Text>
                        <Text style={[styles.sportMiniLvl, { color: LEVEL_COLOR[sp.level] }]}>
                          {LEVEL_LABEL[sp.level]}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Recent Line Items */}
                <Text style={styles.modalSectionTitle}>How They Earned Them</Text>
                {inspectedAthlete.recentLineItems.length === 0 ? (
                  <Text style={styles.modalEmptyText}>No recent line items.</Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {inspectedAthlete.recentLineItems.map((tx) => (
                      <View key={tx.id} style={styles.lineItemRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.lineItemLabel}>{tx.label}</Text>
                          <Text style={styles.lineItemDate}>
                            {format(new Date(tx.createdAt), 'MMM d, yyyy')}
                          </Text>
                        </View>
                        <Text style={styles.lineItemPts}>+{tx.points}</Text>
                      </View>
                    ))}
                  </View>
                )}

                <TouchableOpacity
                  style={styles.viewProfileBtn}
                  onPress={() => {
                    const targetId = inspectedAthlete.user.id;
                    setInspectUserId(null);
                    router.push(`/(app)/user/${targetId}` as any);
                  }}
                >
                  <Text style={styles.viewProfileBtnText}>View Full Profile</Text>
                  <Ionicons name="arrow-forward" size={16} color="#fff" />
                </TouchableOpacity>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  heroTitle: { color: theme.colors.text, fontSize: 22, fontWeight: '800' },
  heroSub: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  headerActions: { flexDirection: 'row', gap: 6 },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,107,53,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9999,
  },
  pillBtnText: { color: theme.colors.primary, fontSize: 12, fontWeight: '700' },
  filterBlock: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
    gap: 10,
  },
  sportChipsRow: { paddingHorizontal: 16, gap: 8 },
  sportChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  sportChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  sportChipText: { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '600' },
  sportChipTextActive: { color: '#fff', fontWeight: '700' },
  tabsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 8,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surface,
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  segBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  segBtnActive: { backgroundColor: theme.colors.primary },
  segText: { color: theme.colors.textMuted, fontSize: 11, fontWeight: '600' },
  segTextActive: { color: '#fff', fontWeight: '700' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 },
  loadingText: { color: theme.colors.textMuted, fontSize: 13 },
  list: { paddingTop: 14, paddingBottom: 32 },
  podiumRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 14,
    marginBottom: 18,
    marginTop: 10,
    gap: 8,
  },
  podiumCard: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 10,
    paddingVertical: 14,
  },
  podiumCardFirst: {
    backgroundColor: theme.colors.surfaceElevated,
    paddingVertical: 18,
    transform: [{ translateY: -8 }],
  },
  podiumIcon: { fontSize: 24, marginBottom: 4 },
  podiumAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    overflow: 'hidden',
    marginBottom: 6,
  },
  podiumAvatarImg: { width: '100%', height: '100%' },
  podiumAvatarFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  podiumAvatarLetter: { fontSize: 20, fontWeight: '800' },
  podiumName: { color: theme.colors.text, fontSize: 13, fontWeight: '700' },
  podiumScore: { fontSize: 14, fontWeight: '800', marginTop: 2 },
  podiumLvl: { color: theme.colors.textMuted, fontSize: 10, marginTop: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 12,
    borderRadius: 14,
    gap: 10,
  },
  rowMe: {
    borderWidth: 1,
    borderColor: theme.colors.primary,
    backgroundColor: 'rgba(255,107,53,0.1)',
  },
  rowRank: { width: 28, textAlign: 'center', color: theme.colors.textMuted, fontWeight: '800', fontSize: 14 },
  rowRankMe: { color: theme.colors.primary },
  rowAvatarWrap: { width: 40, height: 40, borderRadius: 20, overflow: 'hidden', backgroundColor: theme.colors.surfaceElevated },
  rowAvatar: { width: 40, height: 40 },
  rowAvatarFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rowAvatarLetter: { color: theme.colors.text, fontWeight: '700' },
  rowInfo: { flex: 1 },
  rowName: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  rowNameMe: { color: theme.colors.primary },
  rowLevel: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  rowScoreWrap: { alignItems: 'flex-end' },
  rowScore: { color: theme.colors.text, fontSize: 16, fontWeight: '800' },
  rowScoreMe: { color: theme.colors.primary },
  rowScoreUnit: { color: theme.colors.textMuted, fontSize: 10 },
  empty: { padding: 40, alignItems: 'center', gap: 8 },
  emptyIcon: { fontSize: 40 },
  emptyText: { color: theme.colors.text, fontSize: 15, fontWeight: '700' },
  emptyHint: { color: theme.colors.textMuted, fontSize: 13, textAlign: 'center' },
  pinnedMyRank: {
    position: 'absolute',
    bottom: 12,
    left: 16,
    right: 16,
    backgroundColor: '#1B263B',
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8,
  },
  pinnedRankNum: { color: theme.colors.primary, fontSize: 16, fontWeight: '900', minWidth: 32 },
  pinnedName: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  pinnedSub: { color: theme.colors.textMuted, fontSize: 11 },
  pinnedPtsBadge: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
  },
  pinnedPtsText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: theme.colors.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '800' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { gap: 14, paddingBottom: 24 },
  athleteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  athleteAvatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  athleteAvatar: { width: 48, height: 48 },
  athleteAvatarLetter: { color: '#fff', fontSize: 20, fontWeight: '800' },
  athleteName: { color: theme.colors.text, fontSize: 16, fontWeight: '700' },
  athleteHandle: { color: theme.colors.textMuted, fontSize: 12 },
  athleteTotalBox: { alignItems: 'flex-end' },
  athleteTotalVal: { color: theme.colors.primary, fontSize: 22, fontWeight: '900' },
  athleteTotalUnit: { color: theme.colors.textMuted, fontSize: 9, fontWeight: '700' },
  modalSectionTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '700', marginTop: 4 },
  modalEmptyText: { color: theme.colors.textMuted, fontSize: 13 },
  sportGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sportMiniCard: {
    width: '48%',
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    gap: 3,
  },
  sportMiniTop: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  sportMiniName: { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '600' },
  sportMiniPts: { color: theme.colors.text, fontSize: 17, fontWeight: '800' },
  sportMiniLvl: { fontSize: 11, fontWeight: '700' },
  lineItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  lineItemLabel: { color: theme.colors.text, fontSize: 13, fontWeight: '600' },
  lineItemDate: { color: theme.colors.textMuted, fontSize: 11, marginTop: 2 },
  lineItemPts: { color: '#4ADE80', fontSize: 15, fontWeight: '800' },
  viewProfileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 8,
  },
  viewProfileBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
