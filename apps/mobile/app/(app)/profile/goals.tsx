import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  KeyboardProvider,
  KeyboardAvoidingView,
  KeyboardAwareScrollView,
} from 'react-native-keyboard-controller';
import { useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { AppTextInput } from '../../../src/components/common/AppTextInput';
import { StickyActionBar } from '../../../src/components/common/StickyActionBar';
import { analyticsService, AthleteGoalItem } from '../../../src/services/analytics.service';
import { SportActivityType, StreakSummary } from '@sportup/shared';
import { format } from 'date-fns';

const SPORT_FILTERS: Array<{ label: string; value?: SportActivityType }> = [
  { label: 'All Sports', value: undefined },
  { label: 'Run', value: SportActivityType.RUN },
  { label: 'Trail', value: SportActivityType.TRAIL_RUN },
  { label: 'Ride', value: SportActivityType.RIDE },
  { label: 'Walk', value: SportActivityType.WALK },
  { label: 'Hike', value: SportActivityType.HIKE },
];

const GOAL_SPORT_OPTIONS = SPORT_FILTERS.filter((s): s is { label: string; value: SportActivityType } => Boolean(s.value));

const GOAL_TARGET_LABELS: Record<string, string> = {
  DISTANCE_KM: 'Distance (km)',
  DURATION_MIN: 'Time (min)',
  ACTIVITIES_COUNT: 'Workouts',
};

const GOAL_PERIOD_LABELS: Record<string, string> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
};

function CircularProgress({
  pct,
  size,
  color,
  strokeWidth,
}: {
  pct: number;
  size: number;
  color: string;
  strokeWidth: number;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  const half = size / 2;
  const rightDeg = clamped <= 50 ? (clamped / 50) * 180 - 180 : 0;
  const leftDeg = clamped > 50 ? ((clamped - 50) / 50) * 180 - 180 : -180;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {/* Track */}
      <View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: half,
          borderWidth: strokeWidth,
          borderColor: 'rgba(255,255,255,0.09)',
        }}
      />
      {/* Right Half Ring (0 -> 50%) */}
      <View style={{ position: 'absolute', right: 0, width: half, height: size, overflow: 'hidden' }}>
        <View
          style={{
            position: 'absolute',
            left: -half,
            width: size,
            height: size,
            transform: [{ rotate: `${rightDeg}deg` }],
          }}
        >
          <View
            style={{
              position: 'absolute',
              right: 0,
              width: half,
              height: size,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                width: size,
                height: size,
                marginLeft: -half,
                borderRadius: half,
                borderWidth: strokeWidth,
                borderColor: color,
              }}
            />
          </View>
        </View>
      </View>
      {/* Left Half Ring (50 -> 100%) */}
      {clamped > 50 && (
        <View style={{ position: 'absolute', left: 0, width: half, height: size, overflow: 'hidden' }}>
          <View
            style={{
              width: size,
              height: size,
              transform: [{ rotate: `${leftDeg}deg` }],
            }}
          >
            <View style={{ width: half, height: size, overflow: 'hidden' }}>
              <View
                style={{
                  width: size,
                  height: size,
                  borderRadius: half,
                  borderWidth: strokeWidth,
                  borderColor: color,
                }}
              />
            </View>
          </View>
        </View>
      )}
      <Text style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}>
        {Math.round(clamped)}%
      </Text>
    </View>
  );
}

function GoalCard({ goal, onDelete }: { goal: AthleteGoalItem; onDelete: (id: string) => void }) {
  const pct = Math.min(goal.progressPercentage, 100);
  const color = goal.isCompleted ? theme.colors.success : theme.colors.primary;
  let endStr = '';
  try {
    endStr = format(new Date(goal.endDate), 'dd MMM');
  } catch {
    endStr = goal.endDate;
  }

  const targetLabel = GOAL_TARGET_LABELS[goal.targetType] ?? goal.targetType;
  const periodLabel = GOAL_PERIOD_LABELS[goal.period] ?? goal.period;

  return (
    <View style={[styles.goalCard, goal.isCompleted && styles.goalCardCompleted]}>
      <View style={styles.goalLeft}>
        <CircularProgress pct={pct} size={64} color={color} strokeWidth={5} />
      </View>
      <View style={styles.goalInfo}>
        <View style={styles.goalTitleRow}>
          <Text style={styles.goalPeriod}>
            {periodLabel} · {goal.sportType}
          </Text>
          {goal.isCompleted && (
            <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} />
          )}
        </View>
        <Text style={styles.goalTarget}>{targetLabel}</Text>
        <Text style={styles.goalProgress}>
          {goal.currentValue.toFixed(1)} / {goal.targetValue.toFixed(1)}
        </Text>
        <Text style={styles.goalEnd}>Ends {endStr}</Text>
      </View>
      <TouchableOpacity
        onPress={() => onDelete(goal.id)}
        hitSlop={8}
        accessibilityLabel="Delete goal"
      >
        <Ionicons name="trash-outline" size={18} color={theme.colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
}

export default function GoalsScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const [selectedFilterSport, setSelectedFilterSport] = useState<SportActivityType | undefined>(undefined);
  const [modalVisible, setModalVisible] = useState(false);
  const [sportType, setSportType] = useState<SportActivityType>(SportActivityType.RUN);
  const [targetType, setTargetType] = useState<'DISTANCE_KM' | 'DURATION_MIN' | 'ACTIVITIES_COUNT'>('DISTANCE_KM');
  const [period, setPeriod] = useState<'WEEKLY' | 'MONTHLY' | 'YEARLY'>('WEEKLY');
  const [targetValue, setTargetValue] = useState('');

  const { data, isLoading, isError, refetch } = useQuery<{
    goals: AthleteGoalItem[];
    streaks: StreakSummary;
  }>({
    queryKey: ['goals', selectedFilterSport ?? 'ALL'],
    queryFn: () => analyticsService.getGoalsWithStreaks(selectedFilterSport),
  });

  const goals = data?.goals ?? [];
  const streaks = data?.streaks;

  const { mutate: createGoal, isPending } = useMutation({
    mutationFn: () => {
      const val = parseFloat(targetValue);
      if (isNaN(val) || val <= 0) throw new Error('Enter a valid target value');
      const now = new Date();
      let startDate = new Date(now);
      let endDate: Date;
      if (period === 'WEEKLY') {
        const day = now.getDay();
        const diffToMon = day === 0 ? -6 : 1 - day;
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon, 0, 0, 0);
        endDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + 6, 23, 59, 59);
      } else if (period === 'MONTHLY') {
        startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
        endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
      } else {
        startDate = new Date(now.getFullYear(), 0, 1, 0, 0, 0);
        endDate = new Date(now.getFullYear(), 11, 31, 23, 59, 59);
      }
      return analyticsService.createGoal({
        sportType,
        period: period as any,
        targetType: targetType as any,
        targetValue: val,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['goals'] });
      setModalVisible(false);
      setTargetValue('');
    },
    onError: (err: any) => {
      Alert.alert('Error', err?.message || 'Failed to create goal');
    },
  });

  const handleDeleteGoal = (id: string) => {
    Alert.alert('Delete Goal', 'Remove this training goal?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await analyticsService.deleteGoal(id);
            qc.invalidateQueries({ queryKey: ['goals'] });
          } catch {
            Alert.alert('Error', 'Could not delete goal');
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Goals & Streaks</Text>
        <TouchableOpacity onPress={() => setModalVisible(true)} style={styles.addBtn}>
          <Ionicons name="add" size={22} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Sport Filter Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterContent}
      >
        {SPORT_FILTERS.map((sf) => {
          const active = selectedFilterSport === sf.value;
          return (
            <TouchableOpacity
              key={sf.label}
              onPress={() => setSelectedFilterSport(sf.value)}
              style={[styles.filterChip, active && styles.filterChipActive]}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {sf.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : isError ? (
        <View style={styles.centered}>
          <Ionicons name="cloud-offline-outline" size={48} color={theme.colors.textMuted} />
          <Text style={styles.errorText}>Failed to load goals</Text>
          <TouchableOpacity onPress={() => refetch()} style={styles.retryBtn}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
          {/* Streaks Summary Banner */}
          {streaks && (
            <View style={styles.streakCard}>
              <View style={styles.streakHeader}>
                <Ionicons name="flame" size={18} color="#F59E0B" />
                <Text style={styles.streakTitle}>Activity Streaks</Text>
              </View>
              <View style={styles.streakRow}>
                <View style={styles.streakStat}>
                  <Text style={styles.streakNum}>{streaks.currentDayStreak}d</Text>
                  <Text style={styles.streakSub}>Current</Text>
                </View>
                <View style={styles.streakStat}>
                  <Text style={styles.streakNum}>{streaks.longestDayStreak}d</Text>
                  <Text style={styles.streakSub}>Best</Text>
                </View>
                <View style={styles.streakStat}>
                  <Text style={styles.streakNum}>{streaks.currentWeekStreak}w</Text>
                  <Text style={styles.streakSub}>Weekly</Text>
                </View>
              </View>
              {streaks.perSport.length > 0 && (
                <View style={styles.perSportWrap}>
                  {streaks.perSport.map((ps) => (
                    <View key={ps.sportType} style={styles.perSportPill}>
                      <Text style={styles.perSportText}>
                        {ps.sportType}: {ps.currentDayStreak}d streak · {ps.activeDaysThisWeek}/7d · {ps.fiveKStreakCount}×5K
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {goals.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="flag-outline" size={48} color={theme.colors.textMuted} />
              <Text style={styles.emptyTitle}>No goals set</Text>
              <Text style={styles.emptyText}>Set a weekly or monthly distance or time goal.</Text>
              <TouchableOpacity style={styles.createGoalBtn} onPress={() => setModalVisible(true)}>
                <Text style={styles.createGoalBtnText}>Create a Goal</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <Text style={styles.subtitle}>
                {goals.filter((g) => g.isCompleted).length} of {goals.length} goals completed
              </Text>
              {goals.map((g) => (
                <GoalCard key={g.id} goal={g} onDelete={handleDeleteGoal} />
              ))}
              <TouchableOpacity style={styles.addGoalInline} onPress={() => setModalVisible(true)}>
                <Ionicons name="add-circle-outline" size={18} color={theme.colors.primary} />
                <Text style={styles.addGoalInlineText}>Add another goal</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      )}

      {/* Create Goal Modal */}
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <KeyboardProvider>
          <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
            <View style={styles.modalSheet}>
              <KeyboardAwareScrollView
                contentContainerStyle={styles.modalScrollContent}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}
                bottomOffset={104}
                extraKeyboardSpace={16}
              >
                <View style={styles.modalHandle} />
                <Text style={styles.modalTitle} maxFontSizeMultiplier={1.3}>
                  New Training Goal
                </Text>

                <Text style={styles.inputLabel} maxFontSizeMultiplier={1.3}>
                  Sport
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.chipRow}>
                    {GOAL_SPORT_OPTIONS.map((sp) => (
                      <TouchableOpacity
                        key={sp.value}
                        onPress={() => setSportType(sp.value)}
                        style={[styles.chip, { minWidth: 68 }, sportType === sp.value && styles.chipActive]}
                      >
                        <Text
                          style={[styles.chipText, sportType === sp.value && styles.chipTextActive]}
                          maxFontSizeMultiplier={1.3}
                        >
                          {sp.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>

                <Text style={styles.inputLabel} maxFontSizeMultiplier={1.3}>
                  Period
                </Text>
                <View style={styles.chipRow}>
                  {(['WEEKLY', 'MONTHLY', 'YEARLY'] as const).map((p) => (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setPeriod(p)}
                      style={[styles.chip, period === p && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, period === p && styles.chipTextActive]} maxFontSizeMultiplier={1.3}>
                        {GOAL_PERIOD_LABELS[p]}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.inputLabel} maxFontSizeMultiplier={1.3}>
                  Goal Type
                </Text>
                <View style={styles.chipRow}>
                  {(['DISTANCE_KM', 'DURATION_MIN', 'ACTIVITIES_COUNT'] as const).map((t) => (
                    <TouchableOpacity
                      key={t}
                      onPress={() => setTargetType(t)}
                      style={[styles.chip, targetType === t && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, targetType === t && styles.chipTextActive]} maxFontSizeMultiplier={1.3}>
                        {t === 'DISTANCE_KM' ? 'Distance' : t === 'DURATION_MIN' ? 'Time' : 'Workouts'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <AppTextInput
                  label={`Target (${targetType === 'DISTANCE_KM' ? 'km' : targetType === 'DURATION_MIN' ? 'minutes' : 'sessions'})`}
                  placeholder="e.g. 50"
                  keyboardType="numeric"
                  value={targetValue}
                  onChangeText={setTargetValue}
                  returnKeyType="done"
                />
              </KeyboardAwareScrollView>

              <StickyActionBar
                secondaryButton={{
                  title: 'Cancel',
                  variant: 'outline',
                  disabled: isPending,
                  onPress: () => setModalVisible(false),
                }}
                primaryButton={{
                  title: 'Create Goal',
                  onPress: () => createGoal(),
                  isLoading: isPending,
                  disabled: isPending,
                }}
              />
            </View>
          </KeyboardAvoidingView>
        </KeyboardProvider>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  addBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    fontSize: theme.typography.size.lg,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textMuted,
    marginBottom: theme.spacing.md,
    textAlign: 'center',
  },
  list: {
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.md,
    paddingBottom: 32,
    gap: theme.spacing.sm,
  },
  goalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: theme.spacing.md,
    gap: theme.spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.04)',
  },
  goalCardCompleted: {
    borderColor: theme.colors.success + '44',
  },
  goalLeft: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalInfo: {
    flex: 1,
    gap: 2,
  },
  goalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  goalPeriod: {
    fontSize: theme.typography.size.sm,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
    fontWeight: '700',
  },
  goalTarget: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textSecondary,
  },
  goalProgress: {
    fontSize: theme.typography.size.md,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.primary,
    fontWeight: '700',
  },
  goalEnd: {
    fontSize: 11,
    color: theme.colors.textMuted,
  },
  addGoalInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: theme.spacing.md,
  },
  addGoalInlineText: {
    color: theme.colors.primary,
    fontSize: theme.typography.size.sm,
    fontWeight: '600',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
    padding: theme.spacing.xl,
  },
  errorText: { fontSize: theme.typography.size.md, color: theme.colors.textMuted },
  retryBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: theme.border.radius.round,
  },
  retryBtnText: { color: '#fff', fontWeight: '600' },
  emptyTitle: {
    fontSize: theme.typography.size.lg,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  createGoalBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: theme.border.radius.round,
    marginTop: 4,
  },
  createGoalBtnText: { color: '#fff', fontFamily: theme.typography.fontFamily.bold, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
    overflow: 'hidden',
  },
  modalScrollContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  modalHandle: {
    width: 40,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: theme.spacing.sm,
  },
  modalTitle: {
    fontSize: theme.typography.size.lg,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
    fontWeight: '700',
    marginBottom: 4,
  },
  inputLabel: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textMuted,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 4,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  chip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: theme.border.radius.md,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
  },
  chipActive: { backgroundColor: theme.colors.primary },
  chipText: { fontSize: theme.typography.size.xs, color: theme.colors.textMuted, fontWeight: '500' },
  chipTextActive: { color: '#fff', fontWeight: '700' },
  textInput: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: theme.border.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: theme.colors.text,
    fontSize: theme.typography.size.md,
    marginTop: 4,
  },
  modalActions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.md,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: theme.border.radius.md,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
  },
  cancelBtnText: { color: theme.colors.textMuted, fontWeight: '600' },
  saveBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: theme.border.radius.md,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
  },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: theme.typography.size.sm },
  filterScroll: { maxHeight: 46 },
  filterContent: { paddingHorizontal: theme.spacing.md, paddingVertical: 6, gap: 8 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  filterChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  filterChipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textMuted },
  filterChipTextActive: { color: '#fff', fontWeight: '700' },
  streakCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
    marginBottom: 8,
    gap: 10,
  },
  streakHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  streakTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  streakRow: { flexDirection: 'row', justifyContent: 'space-around' },
  streakStat: { alignItems: 'center' },
  streakNum: { fontSize: 20, fontWeight: '800', color: '#F59E0B' },
  streakSub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  perSportWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  perSportPill: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  perSportText: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600' },
  emptyCard: {
    alignItems: 'center',
    padding: 28,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    gap: 10,
  },
});
