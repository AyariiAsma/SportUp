import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { SPORT_LIST, type SportLevel } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { pointsService, type PointsTransactionItem } from '../../../src/services/points.service';

const LEVEL_COLORS: Record<SportLevel, string> = {
  BEGINNER: '#4ADE80',
  INTERMEDIATE: '#2AB7CA',
  ADVANCED: '#FF6B35',
  ELITE: '#FBBF24',
};

const LEVEL_LABELS: Record<SportLevel, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
  ELITE: 'Elite',
};

export default function MyPointsScreen() {
  const router = useRouter();
  const [selectedSport, setSelectedSport] = useState<string>('running');
  const [historyLimit, setHistoryLimit] = useState<number>(20);

  const {
    data: summary,
    isLoading,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ['my-points', selectedSport],
    queryFn: () => pointsService.getMyPoints(selectedSport),
  });

  const { data: historyData, isLoading: historyLoading } = useQuery({
    queryKey: ['my-points-history', selectedSport, historyLimit],
    queryFn: () => pointsService.getMyPointsHistory({ sportId: selectedSport, limit: historyLimit, offset: 0 }),
  });

  const activeSport = summary?.selectedSport || summary?.sports?.[0];
  const levelColor = activeSport ? LEVEL_COLORS[activeSport.level] : theme.colors.primary;
  const transactions = historyData?.data ?? [];
  const totalHistoryCount = historyData?.meta?.total ?? 0;

  const handleTransactionPress = (tx: PointsTransactionItem) => {
    if (tx.activityId) {
      router.push(`/(app)/run/${tx.activityId}` as any);
    } else if (tx.eventId) {
      router.push(`/(app)/event/${tx.eventId}` as any);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Points &amp; Levels</Text>
        <TouchableOpacity
          onPress={() => router.push('/(app)/points/rules' as any)}
          style={styles.rulesBtn}
        >
          <Ionicons name="help-circle-outline" size={18} color={theme.colors.secondary} />
          <Text style={styles.rulesBtnText}>Rules</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => { void refetch(); }}
            tintColor={theme.colors.primary}
          />
        }
      >
        {/* Total across all sports banner */}
        <View style={styles.globalBanner}>
          <View>
            <Text style={styles.globalLabel}>ALL-SPORT TOTAL</Text>
            <Text style={styles.globalTotal}>{summary?.totalPoints ?? 0} pts</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/(app)/points/rules' as any)}
            style={styles.howLinkBtn}
          >
            <Text style={styles.howLinkText}>How points work</Text>
            <Ionicons name="chevron-forward" size={14} color={theme.colors.secondary} />
          </TouchableOpacity>
        </View>

        {/* Sport Selector */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sportChipsRow}
        >
          {SPORT_LIST.map((sp) => {
            const isSelected = selectedSport === sp.id;
            const sportStat = summary?.sports?.find((s) => s.canonicalId === sp.id);
            return (
              <TouchableOpacity
                key={sp.id}
                onPress={() => {
                  setSelectedSport(sp.id);
                  setHistoryLimit(20);
                }}
                style={[
                  styles.sportChip,
                  isSelected && { backgroundColor: sp.color, borderColor: sp.color },
                ]}
              >
                <Ionicons
                  name={sp.icon as any}
                  size={15}
                  color={isSelected ? '#fff' : sp.color}
                />
                <Text style={[styles.sportChipText, isSelected && { color: '#fff', fontWeight: '700' }]}>
                  {sp.name}
                </Text>
                {sportStat && sportStat.points > 0 ? (
                  <View style={[styles.sportChipBadge, isSelected && { backgroundColor: 'rgba(0,0,0,0.22)' }]}>
                    <Text style={styles.sportChipBadgeText}>{sportStat.points}</Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Active Sport Level Progress Card */}
        {isLoading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={theme.colors.primary} />
          </View>
        ) : activeSport ? (
          <View style={[styles.sportHeroCard, { borderColor: activeSport.sportColor + '44' }]}>
            <View style={styles.sportHeroTop}>
              <View style={styles.sportHeroTitleWrap}>
                <View style={[styles.sportHeroIcon, { backgroundColor: activeSport.sportColor + '22' }]}>
                  <Ionicons
                    name={activeSport.sportIcon as any}
                    size={22}
                    color={activeSport.sportColor}
                  />
                </View>
                <View>
                  <Text style={styles.sportHeroName}>{activeSport.sportLabel}</Text>
                  <Text style={styles.sportHeroPoints}>{activeSport.points} pts</Text>
                </View>
              </View>

              <View style={[styles.levelPill, { backgroundColor: levelColor + '22', borderColor: levelColor }]}>
                <Text style={[styles.levelPillText, { color: levelColor }]}>
                  {LEVEL_LABELS[activeSport.level]}
                </Text>
              </View>
            </View>

            {/* Progress bar */}
            <View style={styles.progressSection}>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${activeSport.progressPercent}%`,
                      backgroundColor: activeSport.sportColor,
                    },
                  ]}
                />
              </View>
              <View style={styles.progressLabels}>
                <Text style={styles.progressText}>
                  {activeSport.nextLevel
                    ? `${activeSport.pointsToNextLevel} pts to ${LEVEL_LABELS[activeSport.nextLevel]}`
                    : 'Maximum Elite tier reached!'}
                </Text>
                <Text style={styles.progressPct}>{activeSport.progressPercent}%</Text>
              </View>
            </View>

            {/* Threshold mini-roadmap */}
            <View style={styles.thresholdsRow}>
              {(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ELITE'] as SportLevel[]).map((lvl) => {
                const req = activeSport.thresholds[lvl];
                const unlocked = activeSport.points >= req;
                return (
                  <View key={lvl} style={styles.thresholdItem}>
                    <Text style={[styles.thresholdLvl, unlocked && { color: LEVEL_COLORS[lvl] }]}>
                      {LEVEL_LABELS[lvl]}
                    </Text>
                    <Text style={styles.thresholdPts}>{req} pts</Text>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* History Ledger */}
        <View style={styles.historyHeader}>
          <Text style={styles.sectionTitle}>Points Ledger</Text>
          <Text style={styles.historyCount}>{totalHistoryCount} entries</Text>
        </View>

        {historyLoading ? (
          <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 24 }} />
        ) : transactions.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="medal-outline" size={36} color={theme.colors.textMuted} />
            <Text style={styles.emptyTitle}>No {activeSport?.sportLabel} points yet</Text>
            <Text style={styles.emptyDesc}>
              Track a workout or attend a group event to start earning points with a full line-item breakdown.
            </Text>
          </View>
        ) : (
          <View style={styles.historyList}>
            {transactions.map((tx) => {
              const isNeg = tx.points < 0;
              const isClickable = Boolean(tx.activityId || tx.eventId);
              return (
                <TouchableOpacity
                  key={tx.id}
                  style={styles.txRow}
                  disabled={!isClickable}
                  onPress={() => handleTransactionPress(tx)}
                  activeOpacity={0.75}
                >
                  <View style={styles.txLeft}>
                    <Text style={styles.txLabel}>{tx.label}</Text>
                    <Text style={styles.txMeta}>
                      {format(new Date(tx.createdAt), 'MMM d, yyyy · HH:mm')}
                      {tx.activity?.title ? ` · ${tx.activity.title}` : ''}
                    </Text>
                  </View>
                  <View style={styles.txRight}>
                    <Text style={[styles.txPoints, isNeg && styles.txPointsNeg]}>
                      {isNeg ? tx.points : `+${tx.points}`}
                    </Text>
                    {isClickable ? (
                      <Ionicons name="chevron-forward" size={14} color={theme.colors.textMuted} />
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })}

            {transactions.length < totalHistoryCount ? (
              <TouchableOpacity
                style={styles.loadMoreBtn}
                onPress={() => setHistoryLimit((prev) => prev + 20)}
              >
                <Text style={styles.loadMoreText}>Load Older Entries</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </ScrollView>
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
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontFamily: theme.typography.fontFamily.bold,
    fontWeight: '700',
  },
  rulesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9999,
    backgroundColor: 'rgba(42,183,202,0.12)',
  },
  rulesBtnText: {
    color: theme.colors.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  scroll: { padding: 16, paddingBottom: 40, gap: 16 },
  globalBanner: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  globalLabel: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  globalTotal: {
    color: theme.colors.text,
    fontSize: 28,
    fontWeight: '800',
    marginTop: 2,
  },
  howLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(42,183,202,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  howLinkText: {
    color: theme.colors.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  sportChipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  sportChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  sportChipText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  sportChipBadge: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  sportChipBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  loadingCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: 36,
    alignItems: 'center',
  },
  sportHeroCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: 16,
    borderWidth: 1,
    gap: 14,
  },
  sportHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sportHeroTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sportHeroIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportHeroName: {
    color: theme.colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  sportHeroPoints: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '800',
  },
  levelPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 9999,
    borderWidth: 1,
  },
  levelPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  progressSection: { gap: 6 },
  progressTrack: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  progressText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },
  progressPct: {
    color: theme.colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  thresholdsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  thresholdItem: {
    alignItems: 'center',
    gap: 2,
  },
  thresholdLvl: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
  },
  thresholdPts: {
    color: theme.colors.textSecondary,
    fontSize: 11,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  historyCount: {
    color: theme.colors.textMuted,
    fontSize: 12,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  emptyDesc: {
    color: theme.colors.textMuted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  historyList: { gap: 8 },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 14,
    gap: 12,
  },
  txLeft: { flex: 1, gap: 4 },
  txLabel: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  txMeta: {
    color: theme.colors.textMuted,
    fontSize: 11,
  },
  txRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  txPoints: {
    color: '#4ADE80',
    fontSize: 16,
    fontWeight: '800',
  },
  txPointsNeg: {
    color: theme.colors.error,
  },
  loadMoreBtn: {
    alignSelf: 'center',
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
  },
  loadMoreText: {
    color: theme.colors.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
});
