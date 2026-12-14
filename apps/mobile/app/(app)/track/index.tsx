import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import {
  KeyboardAvoidingView,
  KeyboardAwareScrollView,
} from 'react-native-keyboard-controller';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityStatus,
  ActivityVisibility,
  SportActivityType,
  getSportConfig,
  type SportConfig,
} from '@sportup/shared';
import { theme } from '../../../src/theme';
import { sportService } from '../../../src/services/sport.service';
import { activityService } from '../../../src/services/activity.service';
import { privacyService } from '../../../src/services/privacy.service';
import { trackTelemetryEvent } from '../../../src/services/telemetry';
import { SportSwitcherChips } from '../../../src/components/common/SportSwitcherChips';
import { AppTextInput } from '../../../src/components/common/AppTextInput';
import { StickyActionBar } from '../../../src/components/common/StickyActionBar';
import { ActivityVisibilityPicker } from '../../../src/components/common/ActivityVisibilityPicker';
import { Button } from '../../../src/components/common/Button';

function mapConfigToActivityType(cfg: SportConfig): SportActivityType {
  switch (cfg.id) {
    case 'running':
      return SportActivityType.RUN;
    case 'cycling':
      return SportActivityType.RIDE;
    case 'hiking':
      return SportActivityType.HIKE;
    case 'football':
      return SportActivityType.FOOTBALL;
    case 'basketball':
      return SportActivityType.BASKETBALL;
    case 'tennis_padel':
      return SportActivityType.TENNIS;
    case 'swimming':
      return SportActivityType.SWIM;
    case 'yoga_fitness':
      return SportActivityType.YOGA;
    default:
      return SportActivityType.OTHER;
  }
}

export default function MultiSportTrackScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: sports = [] } = useQuery({
    queryKey: ['sports'],
    queryFn: () => sportService.getSports(),
  });

  const [selectedSportId, setSelectedSportId] = useState<string | null>(null);
  const [selectedConfig, setSelectedConfig] = useState<SportConfig>(getSportConfig('running'));

  // TIMER mode state
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [laps, setLaps] = useState('');
  const [poolLengthM, setPoolLengthM] = useState('25');
  const [stroke, setStroke] = useState('Freestyle');
  const [sessionStyle, setSessionStyle] = useState('Yoga');

  // MANUAL_SCORE mode state
  const [title, setTitle] = useState('');
  const [score, setScore] = useState('');
  const [opponents, setOpponents] = useState('');
  const [result, setResult] = useState<'WIN' | 'DRAW' | 'LOSS'>('WIN');
  const [manualMinutes, setManualMinutes] = useState('60');

  const [visibility, setVisibility] = useState<ActivityVisibility>(ActivityVisibility.PUBLIC);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    privacyService
      .getPrivacySettings()
      .then((s) => {
        if (s?.defaultActivityVisibility) {
          setVisibility(s.defaultActivityVisibility);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (sports.length > 0 && !selectedSportId) {
      const first = sports[0];
      setSelectedSportId(first.id);
      setSelectedConfig(getSportConfig(first.name));
    }
  }, [sports, selectedSportId]);

  useEffect(() => {
    if (timerRunning) {
      timerRef.current = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [timerRunning]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleSaveTimer = async () => {
    if (elapsedSec < 5) {
      Alert.alert('Too short', 'Run the timer for at least 5 seconds before saving.');
      return;
    }
    setTimerRunning(false);
    setSaving(true);
    try {
      const lapsNum = parseInt(laps, 10) || 0;
      const poolLen = parseInt(poolLengthM, 10) || 25;
      const distanceKm =
        selectedConfig.id === 'swimming' && lapsNum > 0
          ? parseFloat(((lapsNum * poolLen) / 1000).toFixed(2))
          : 0;

      const now = new Date();
      const start = new Date(now.getTime() - elapsedSec * 1000);

      const res = await activityService.syncActivity({
        title: title.trim() || `${selectedConfig.name} Session`,
        sportId: selectedSportId || undefined,
        sportType: mapConfigToActivityType(selectedConfig),
        trackingMode: 'TIMER',
        visibility,
        status: ActivityStatus.COMPLETED,
        distanceKm,
        durationSec: elapsedSec,
        avgPaceSec: 0,
        elevationGainM: 0,
        elevationLossM: 0,
        calories: Math.round((elapsedSec / 60) * 7),
        route: [],
        splits: [],
        startTime: start.toISOString(),
        endTime: now.toISOString(),
        isManual: false,
        sourceDevice: 'SportUp Mobile',
        metadata:
          selectedConfig.id === 'swimming'
            ? { laps: lapsNum, poolLengthM: poolLen, stroke }
            : { style: sessionStyle },
      });

      queryClient.invalidateQueries({ queryKey: ['activities'] });
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['my-points'] });
      trackTelemetryEvent('run_saved', { sportType: mapConfigToActivityType(selectedConfig), trackingMode: 'TIMER', visibility });
      const ptsMsg =
        res.pointsAwarded && res.pointsAwarded > 0
          ? ` (+${res.pointsAwarded} pts!)`
          : '';
      Alert.alert('Saved!', `${selectedConfig.name} activity logged.${ptsMsg}`);
      router.replace(res.data?.id ? (`/(app)/run/${res.data.id}` as any) : '/(app)/run/history');
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to save activity');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMatch = async () => {
    const durationMin = Math.max(1, parseInt(manualMinutes, 10) || 60);
    if (!score.trim()) {
      Alert.alert('Score required', 'Please enter the match score (e.g. 3-2 or 6-4, 6-3).');
      return;
    }
    setSaving(true);
    try {
      const now = new Date();
      const start = new Date(now.getTime() - durationMin * 60_000);
      const res = await activityService.syncActivity({
        title: title.trim() || `${selectedConfig.name} Match (${score.trim()})`,
        sportId: selectedSportId || undefined,
        sportType: mapConfigToActivityType(selectedConfig),
        trackingMode: 'MANUAL_SCORE',
        visibility,
        status: ActivityStatus.COMPLETED,
        distanceKm: 0,
        durationSec: durationMin * 60,
        avgPaceSec: 0,
        elevationGainM: 0,
        elevationLossM: 0,
        calories: durationMin * 8,
        route: [],
        splits: [],
        startTime: start.toISOString(),
        endTime: now.toISOString(),
        isManual: true,
        sourceDevice: 'SportUp Mobile',
        metadata: {
          score: score.trim(),
          result,
          opponents: opponents.trim() || undefined,
        },
      });

      queryClient.invalidateQueries({ queryKey: ['activities'] });
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['my-points'] });
      trackTelemetryEvent('run_saved', { sportType: mapConfigToActivityType(selectedConfig), trackingMode: 'MANUAL_SCORE', visibility });
      const ptsMsg =
        res.pointsAwarded && res.pointsAwarded > 0
          ? ` (+${res.pointsAwarded} pts!)`
          : '';
      Alert.alert('Match Logged!', `${selectedConfig.name} result saved.${ptsMsg}`);
      router.replace(res.data?.id ? (`/(app)/run/${res.data.id}` as any) : '/(app)/run/history');
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to save match');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Track Activity</Text>
        <TouchableOpacity onPress={() => router.push('/(app)/run/history')} style={styles.backBtn}>
          <Ionicons name="time-outline" size={20} color={theme.colors.text} />
        </TouchableOpacity>
      </View>

      <SportSwitcherChips
        showAll={false}
        selectedSportId={selectedSportId}
        sports={sports}
        onSelect={(id, cfg) => {
          setSelectedSportId(id);
          if (cfg) setSelectedConfig(cfg);
          setTimerRunning(false);
          setElapsedSec(0);
        }}
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
      >
        <KeyboardAwareScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          bottomOffset={selectedConfig.trackingMode !== 'GPS' ? 108 : 24}
          extraKeyboardSpace={24}
        >
        <View style={styles.modeBanner}>
          <Ionicons name={selectedConfig.icon as any} size={22} color={selectedConfig.color} />
          <View style={{ flex: 1 }}>
            <Text style={styles.modeTitle}>{selectedConfig.name}</Text>
            <Text style={styles.modeSub}>
              Tracking Mode: {selectedConfig.trackingMode.replace('_', ' ')}
            </Text>
          </View>
        </View>

        {selectedConfig.trackingMode === 'GPS' && (
          <View style={styles.card}>
            <Text style={styles.cardDesc}>
              {selectedConfig.id === 'cycling'
                ? 'Live GPS route tracking with real-time speed (km/h) and distance.'
                : selectedConfig.id === 'hiking'
                ? 'Live GPS trail tracking with elevation gain (m) and distance.'
                : 'Live GPS route tracking with pace (/km), splits, and distance.'}
            </Text>
            <Button
              title={`Start ${selectedConfig.name} GPS Tracker`}
              onPress={() =>
                router.push({
                  pathname: '/(app)/run/live',
                  params: {
                    sportId: selectedSportId || '',
                    sportName: selectedConfig.id,
                    sportType: mapConfigToActivityType(selectedConfig),
                  },
                } as any)
              }
            />
          </View>
        )}

        {selectedConfig.trackingMode === 'TIMER' && (
          <View style={styles.card}>
            <Text style={styles.timerReadout}>{formatTimer(elapsedSec)}</Text>
            <View style={styles.timerBtns}>
              <Button
                title={timerRunning ? 'Pause' : elapsedSec > 0 ? 'Resume' : 'Start Timer'}
                onPress={() => setTimerRunning((r) => !r)}
              />
              {elapsedSec > 0 && !timerRunning && (
                <Button title="Reset" variant="outline" onPress={() => setElapsedSec(0)} />
              )}
            </View>

            <AppTextInput
              label="Session Title"
              placeholder={`${selectedConfig.name} Session`}
              value={title}
              onChangeText={setTitle}
            />

            {selectedConfig.id === 'swimming' ? (
              <>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <AppTextInput label="Laps" keyboardType="numeric" value={laps} onChangeText={setLaps} placeholder="40" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppTextInput label="Pool (m)" keyboardType="numeric" value={poolLengthM} onChangeText={setPoolLengthM} placeholder="25" />
                  </View>
                </View>
                <Text style={styles.fieldLabel}>Stroke</Text>
                <View style={styles.chipRow}>
                  {['Freestyle', 'Breaststroke', 'Backstroke', 'Mixed'].map((s) => (
                    <TouchableOpacity
                      key={s}
                      onPress={() => setStroke(s)}
                      style={[styles.chip, stroke === s && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, stroke === s && styles.chipTextActive]}>{s}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            ) : (
              <>
                <Text style={styles.fieldLabel}>Session Style</Text>
                <View style={styles.chipRow}>
                  {['Yoga', 'HIIT', 'Strength', 'Mobility'].map((s) => (
                    <TouchableOpacity
                      key={s}
                      onPress={() => setSessionStyle(s)}
                      style={[styles.chip, sessionStyle === s && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, sessionStyle === s && styles.chipTextActive]}>{s}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            <ActivityVisibilityPicker value={visibility} onChange={setVisibility} />
          </View>
        )}

        {selectedConfig.trackingMode === 'MANUAL_SCORE' && (
          <View style={styles.card}>
            <AppTextInput
              label="Match Title"
              placeholder={`e.g. Evening ${selectedConfig.name}`}
              value={title}
              onChangeText={setTitle}
            />
            <AppTextInput
              label="Final Score"
              placeholder={selectedConfig.id === 'tennis_padel' ? 'e.g. 6-4, 6-3' : 'e.g. 5 - 3'}
              value={score}
              onChangeText={setScore}
            />
            <AppTextInput
              label="Opponents (optional)"
              placeholder="e.g. Club Lac Team"
              value={opponents}
              onChangeText={setOpponents}
            />
            <AppTextInput
              label="Duration (minutes)"
              keyboardType="numeric"
              value={manualMinutes}
              onChangeText={setManualMinutes}
            />

            <Text style={styles.fieldLabel}>Match Result</Text>
            <View style={styles.chipRow}>
              {(['WIN', 'DRAW', 'LOSS'] as const).map((r) => (
                <TouchableOpacity
                  key={r}
                  onPress={() => setResult(r)}
                  style={[styles.chip, result === r && styles.chipActive]}
                >
                  <Text style={[styles.chipText, result === r && styles.chipTextActive]}>{r}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <ActivityVisibilityPicker value={visibility} onChange={setVisibility} />
          </View>
        )}
      </KeyboardAwareScrollView>
      {selectedConfig.trackingMode === 'TIMER' ? (
        <StickyActionBar
          primaryButton={{
            title: 'Finish & Save Session',
            onPress: handleSaveTimer,
            isLoading: saving,
            disabled: saving,
          }}
        />
      ) : selectedConfig.trackingMode === 'MANUAL_SCORE' ? (
        <StickyActionBar
          primaryButton={{
            title: 'Save Match Result',
            onPress: handleSaveMatch,
            isLoading: saving,
            disabled: saving,
          }}
        />
      ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.colors.surface, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '700' },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  modeBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.colors.surface, padding: 14, borderRadius: 14 },
  modeTitle: { color: theme.colors.text, fontSize: 16, fontWeight: '700' },
  modeSub: { color: theme.colors.textMuted, fontSize: 12 },
  card: { backgroundColor: theme.colors.surface, padding: 16, borderRadius: 16, gap: 12 },
  cardDesc: { color: theme.colors.textSecondary, fontSize: 14, lineHeight: 20 },
  timerReadout: { color: theme.colors.text, fontSize: 44, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  timerBtns: { flexDirection: 'row', justifyContent: 'center', gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  fieldLabel: { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 9999, backgroundColor: theme.colors.background, borderWidth: 1, borderColor: theme.colors.surfaceElevated },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { color: theme.colors.textSecondary, fontSize: 12 },
  chipTextActive: { color: '#fff', fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  switchLabel: { color: theme.colors.textSecondary, fontSize: 13 },
});
