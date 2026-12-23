import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  ActivityIndicator,
  Modal,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { FEATURE_CATEGORIES, type FeatureCategory, type FeatureKey } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { adminService } from '../../../src/services/admin.service';
import { useAuthStore } from '../../../src/stores/auth.store';
import { useFeaturesStore } from '../../../src/stores/features.store';
import { AppTextInput } from '../../../src/components/common/AppTextInput';

const ROLLOUT_STEPS = [0, 10, 25, 50, 75, 100];

const CATEGORY_LABELS: Record<FeatureCategory, string> = {
  CORE: 'Core',
  SAFETY: 'Safety & Privacy',
  COMMUNITY: 'Community',
  RETENTION: 'Retention',
  GROWTH: 'Growth',
  PREMIUM: 'Premium',
};

export default function AdminFeaturesScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const refreshFlags = useFeaturesStore((s) => s.refreshFlags);
  const previewOverrides = useFeaturesStore((s) => s.previewOverrides);
  const setLocalPreviewFlags = useFeaturesStore((s) => s.setLocalPreviewFlags);

  const [editingFlag, setEditingFlag] = useState<any | null>(null);
  const [draftRollout, setDraftRollout] = useState(100);
  const [draftAllow, setDraftAllow] = useState('');
  const [draftDeny, setDraftDeny] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [historyKey, setHistoryKey] = useState<string | null>(null);

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['admin-features'],
    queryFn: () => adminService.listFeatures(),
    enabled: user?.role === 'SUPER_ADMIN',
  });

  const { data: auditData, isLoading: historyLoading } = useQuery({
    queryKey: ['admin-feature-history', historyKey],
    queryFn: () => adminService.listAuditLogs({ targetType: 'FEATURE_FLAG', page: 1 }),
    enabled: Boolean(historyKey) && user?.role === 'SUPER_ADMIN',
  });

  const features = data?.data ?? [];
  const presets = data?.presets;

  const grouped = useMemo(() => {
    const map = new Map<FeatureCategory, any[]>();
    for (const cat of FEATURE_CATEGORIES) map.set(cat, []);
    for (const f of features) {
      const list = map.get(f.category as FeatureCategory) ?? [];
      list.push(f);
      map.set(f.category as FeatureCategory, list);
    }
    return map;
  }, [features]);

  const updateMutation = useMutation({
    mutationFn: ({ key, body }: { key: string; body: any }) =>
      adminService.updateFeature(key, body),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['admin-features'] });
      qc.invalidateQueries({ queryKey: ['admin-feature-history'] });
      refreshFlags();
      setEditingFlag(null);
      if (res?.warnings?.message) {
        Alert.alert('Updated (Dependency Notice)', res.warnings.message);
      }
    },
    onError: (err: any) => {
      Alert.alert('Update Failed', err?.response?.data?.message || 'Could not update feature flag');
    },
  });

  const presetMutation = useMutation({
    mutationFn: (preset: 'MINIMAL' | 'STANDARD' | 'FULL') =>
      adminService.applyFeaturePreset(preset),
    onSuccess: (_res, preset) => {
      qc.invalidateQueries({ queryKey: ['admin-features'] });
      refreshFlags();
      setLocalPreviewFlags(null);
      Alert.alert('Preset Applied', `"${preset}" preset is now active.`);
    },
    onError: (err: any) => {
      Alert.alert('Error', err?.response?.data?.message || 'Could not apply preset');
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => adminService.resetFeatures(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-features'] });
      refreshFlags();
      setLocalPreviewFlags(null);
      Alert.alert('Reset Complete', 'All flags restored to registry defaults.');
    },
    onError: (err: any) => {
      Alert.alert('Error', err?.response?.data?.message || 'Could not reset flags');
    },
  });

  if (user?.role !== 'SUPER_ADMIN') {
    return (
      <SafeAreaView style={styles.centered}>
        <Ionicons name="lock-closed" size={44} color={theme.colors.error} />
        <Text style={styles.title}>Admin Access Required</Text>
      </SafeAreaView>
    );
  }

  const confirmToggle = (flag: any, nextEnabled: boolean) => {
    if (flag.lockedOn) {
      Alert.alert('Locked Feature', `${flag.label.en} cannot be disabled.`);
      return;
    }
    const deps: string[] = [];
    if (!nextEnabled && flag.hardDependents?.length) {
      deps.push(`Hard dependents also disabled: ${flag.hardDependents.join(', ')}`);
    }
    if (!nextEnabled && flag.softDependents?.length) {
      deps.push(`Soft dependents hide sub-sections: ${flag.softDependents.join(', ')}`);
    }
    Alert.alert(
      `${nextEnabled ? 'Enable' : 'Disable'} ${flag.label.en}?`,
      deps.length ? deps.join('\n') : 'This takes effect immediately for all users.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: nextEnabled ? 'Enable' : 'Disable',
          style: nextEnabled ? 'default' : 'destructive',
          onPress: () => updateMutation.mutate({ key: flag.key, body: { enabled: nextEnabled } }),
        },
      ]
    );
  };

  const confirmPreset = (preset: 'MINIMAL' | 'STANDARD' | 'FULL') => {
    const map = presets?.[preset];
    if (!map) return;
    const changes = features
      .filter((f) => !f.lockedOn && Boolean(map[f.key]) !== Boolean(f.enabled))
      .map((f) => `• ${f.key}: ${f.enabled ? 'ON' : 'OFF'} → ${map[f.key] ? 'ON' : 'OFF'}`);

    Alert.alert(
      `Apply ${preset} Preset?`,
      changes.length
        ? `${changes.length} flag(s) will change:\n${changes.slice(0, 12).join('\n')}${changes.length > 12 ? `\n...and ${changes.length - 12} more` : ''}`
        : 'All flags already match this preset.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Apply', onPress: () => presetMutation.mutate(preset) },
      ]
    );
  };

  const openEditor = (flag: any) => {
    setEditingFlag(flag);
    setDraftRollout(flag.rolloutPercent ?? 100);
    setDraftAllow((flag.allowUserIds ?? []).join(', '));
    setDraftDeny((flag.denyUserIds ?? []).join(', '));
    setDraftNote(flag.note ?? '');
  };

  const saveEditor = () => {
    if (!editingFlag) return;
    const allowUserIds = draftAllow
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const denyUserIds = draftDeny
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    Alert.alert('Save Flag Settings?', `Update rollout and overrides for "${editingFlag.key}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Save',
        onPress: () =>
          updateMutation.mutate({
            key: editingFlag.key,
            body: {
              rolloutPercent: draftRollout,
              allowUserIds,
              denyUserIds,
              note: draftNote.trim() || null,
            },
          }),
      },
    ]);
  };

  const historyRows = (auditData?.items ?? auditData ?? []).filter(
    (entry: any) => !historyKey || entry.targetId === historyKey || entry.targetId === 'ALL'
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Feature Flags</Text>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => {
            Alert.alert('Reset All Flags?', 'Restore every feature flag to registry defaults?', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Reset', style: 'destructive', onPress: () => resetMutation.mutate() },
            ]);
          }}
        >
          <Ionicons name="refresh" size={20} color={theme.colors.textMuted} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => { void refetch(); }}
            tintColor={theme.colors.primary}
          />
        }
      >
        {/* Presets & Preview */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Launch Presets</Text>
          <View style={styles.presetRow}>
            {(['MINIMAL', 'STANDARD', 'FULL'] as const).map((preset) => (
              <TouchableOpacity
                key={preset}
                style={styles.presetBtn}
                onPress={() => confirmPreset(preset)}
              >
                <Text style={styles.presetBtnText}>{preset}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>Preview MINIMAL preset locally</Text>
            <Switch
              value={Boolean(previewOverrides)}
              onValueChange={(val) => {
                if (val && presets?.MINIMAL) {
                  setLocalPreviewFlags(presets.MINIMAL as Partial<Record<FeatureKey, boolean>>);
                } else {
                  setLocalPreviewFlags(null);
                }
              }}
              trackColor={{ false: '#333', true: theme.colors.primary }}
            />
          </View>
        </View>

        {isLoading ? (
          <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 24 }} />
        ) : (
          FEATURE_CATEGORIES.map((category) => {
            const list = grouped.get(category) ?? [];
            if (list.length === 0) return null;
            return (
              <View key={category} style={styles.group}>
                <Text style={styles.groupTitle}>{CATEGORY_LABELS[category]}</Text>
                {list.map((flag) => (
                  <View key={flag.key} style={styles.flagCard}>
                    <View style={styles.flagTop}>
                      <View style={{ flex: 1, marginRight: 10 }}>
                        <View style={styles.flagTitleRow}>
                          <Text style={styles.flagName}>{flag.label.en}</Text>
                          {flag.lockedOn && (
                            <View style={styles.lockedBadge}>
                              <Ionicons name="lock-closed" size={10} color="#FBBF24" />
                              <Text style={styles.lockedText}>LOCKED</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.flagDesc}>{flag.description}</Text>
                        <Text style={styles.flagMeta}>
                          Key: {flag.key} · Rollout: {flag.rolloutPercent}%
                          {flag.usageCount !== null ? ` · Records: ${flag.usageCount}` : ''}
                        </Text>
                        {(flag.hardDependents?.length > 0 || flag.softDependents?.length > 0) && (
                          <Text style={styles.depWarn}>
                            {flag.hardDependents?.length > 0
                              ? `Hard deps: ${flag.hardDependents.join(', ')} `
                              : ''}
                            {flag.softDependents?.length > 0
                              ? `Soft deps: ${flag.softDependents.join(', ')}`
                              : ''}
                          </Text>
                        )}
                      </View>
                      <Switch
                        value={Boolean(flag.enabled)}
                        disabled={Boolean(flag.lockedOn)}
                        onValueChange={(next) => confirmToggle(flag, next)}
                        trackColor={{ false: '#333', true: theme.colors.primary }}
                      />
                    </View>

                    <View style={styles.flagActions}>
                      <TouchableOpacity style={styles.smallBtn} onPress={() => openEditor(flag)}>
                        <Ionicons name="options-outline" size={14} color={theme.colors.secondary} />
                        <Text style={styles.smallBtnText}>Rollout & Overrides</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() => setHistoryKey(flag.key)}
                      >
                        <Ionicons name="time-outline" size={14} color={theme.colors.textMuted} />
                        <Text style={styles.smallBtnText}>History</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Edit Rollout / Allow / Deny / Note Modal */}
      <Modal
        visible={Boolean(editingFlag)}
        animationType="slide"
        transparent
        onRequestClose={() => setEditingFlag(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editingFlag?.label?.en}</Text>
            <Text style={styles.modalSub}>Rollout percentage</Text>
            <View style={styles.rolloutRow}>
              {ROLLOUT_STEPS.map((pct) => (
                <TouchableOpacity
                  key={pct}
                  style={[styles.pctChip, draftRollout === pct && styles.pctChipActive]}
                  onPress={() => setDraftRollout(pct)}
                  disabled={editingFlag?.lockedOn}
                >
                  <Text style={[styles.pctText, draftRollout === pct && { color: '#fff' }]}>
                    {pct}%
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <AppTextInput
              label="Allow user IDs (comma-separated)"
              value={draftAllow}
              onChangeText={setDraftAllow}
              placeholder="user1, user2"
            />
            <AppTextInput
              label="Deny user IDs (comma-separated)"
              value={draftDeny}
              onChangeText={setDraftDeny}
              placeholder="user3"
              editable={!editingFlag?.lockedOn}
            />
            <AppTextInput
              label="Admin note"
              value={draftNote}
              onChangeText={setDraftNote}
              placeholder="Reason for change"
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity
                style={[styles.presetBtn, { flex: 1 }]}
                onPress={() => setEditingFlag(null)}
              >
                <Text style={styles.presetBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.presetBtn, { flex: 1, backgroundColor: theme.colors.primary }]}
                onPress={saveEditor}
              >
                <Text style={[styles.presetBtnText, { color: '#fff' }]}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Change History Modal */}
      <Modal
        visible={Boolean(historyKey)}
        animationType="slide"
        transparent
        onRequestClose={() => setHistoryKey(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>History: {historyKey}</Text>
            {historyLoading ? (
              <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 16 }} />
            ) : historyRows.length === 0 ? (
              <Text style={styles.flagDesc}>No recorded changes yet.</Text>
            ) : (
              <ScrollView style={{ maxHeight: 280 }}>
                {historyRows.slice(0, 15).map((item: any) => (
                  <View key={item.id} style={styles.historyItem}>
                    <Text style={styles.flagName}>{item.action}</Text>
                    <Text style={styles.flagMeta}>
                      {new Date(item.createdAt).toLocaleString()} · {item.admin?.email || item.adminId}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            )}
            <TouchableOpacity
              style={[styles.presetBtn, { marginTop: 12 }]}
              onPress={() => setHistoryKey(null)}
            >
              <Text style={styles.presetBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  centered: { flex: 1, backgroundColor: theme.colors.background, alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.colors.text, fontSize: 18, fontWeight: '700', marginTop: 12 },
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
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  cardTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '700', marginBottom: 10 },
  presetRow: { flexDirection: 'row', gap: 8 },
  presetBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: theme.colors.surfaceElevated,
    alignItems: 'center',
  },
  presetBtnText: { color: theme.colors.text, fontSize: 12, fontWeight: '700' },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  previewLabel: { color: theme.colors.textMuted, fontSize: 12 },
  group: { gap: 8 },
  groupTitle: {
    color: theme.colors.primary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: 6,
  },
  flagCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  flagTop: { flexDirection: 'row', alignItems: 'center' },
  flagTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  flagName: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(251,191,36,0.15)',
  },
  lockedText: { color: '#FBBF24', fontSize: 10, fontWeight: '800' },
  flagDesc: { color: theme.colors.textMuted, fontSize: 12, marginTop: 4 },
  flagMeta: { color: theme.colors.textMuted, fontSize: 11, marginTop: 6 },
  depWarn: { color: '#F59E0B', fontSize: 11, marginTop: 4 },
  flagActions: { flexDirection: 'row', gap: 12, marginTop: 10 },
  smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  smallBtnText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '600' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 10,
  },
  modalTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '800' },
  modalSub: { color: theme.colors.textMuted, fontSize: 12 },
  rolloutRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pctChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: theme.colors.surfaceElevated,
  },
  pctChipActive: { backgroundColor: theme.colors.primary },
  pctText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '700' },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 8 },
  historyItem: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
});
