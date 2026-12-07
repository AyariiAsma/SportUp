import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { theme } from '../../../src/theme';
import { adminService } from '../../../src/services/admin.service';
import { AppTextInput, FormScreen, StickyActionBar } from '../../../src/components/common';

export default function AdminSportsScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [label, setLabel] = useState('');
  const [icon, setIcon] = useState('fitness');
  const [color, setColor] = useState('#FF6B35');
  const [trackingMode, setTrackingMode] = useState<'GPS' | 'TIMER' | 'MANUAL_SCORE'>('GPS');

  const { data: sports = [], isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['admin-sports'],
    queryFn: () => adminService.listSports(),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      editingId
        ? adminService.updateSport(editingId, { label, icon, color, trackingMode })
        : adminService.createSport({ name, label, icon, color, trackingMode, isActive: true }),
    onSuccess: () => {
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['admin-sports'] });
      qc.invalidateQueries({ queryKey: ['sports'] });
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Save failed'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      adminService.updateSport(id, { isActive }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-sports'] });
      qc.invalidateQueries({ queryKey: ['sports'] });
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Update failed'),
  });

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setLabel('');
    setIcon('fitness');
    setColor('#FF6B35');
    setTrackingMode('GPS');
    setModalOpen(true);
  };

  const openEdit = (sp: any) => {
    setEditingId(sp.id);
    setName(sp.name);
    setLabel(sp.label);
    setIcon(sp.icon);
    setColor(sp.color);
    setTrackingMode(sp.trackingMode || 'GPS');
    setModalOpen(true);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Sports Registry</Text>
        <TouchableOpacity onPress={openCreate} style={styles.addBtn}>
          <Ionicons name="add" size={22} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={sports}
          keyExtractor={(item: any) => item.id}
          refreshing={isRefetching}
          onRefresh={refetch}
          contentContainerStyle={styles.list}
          renderItem={({ item }: { item: any }) => (
            <View style={styles.card}>
              <View style={[styles.colorDot, { backgroundColor: item.color }]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.sportLabel}>{item.label}</Text>
                <Text style={styles.metaText}>
                  {item.name} · {item.trackingMode}
                </Text>
              </View>
              <TouchableOpacity style={styles.editBtn} onPress={() => openEdit(item)}>
                <Ionicons name="pencil" size={16} color={theme.colors.textMuted} />
              </TouchableOpacity>
              <Switch
                value={item.isActive}
                onValueChange={(nextVal) => {
                  if (!nextVal) {
                    Alert.alert('Disable Sport?', `Disable ${item.label} for new posts/events?`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Disable',
                        style: 'destructive',
                        onPress: () => toggleMutation.mutate({ id: item.id, isActive: false }),
                      },
                    ]);
                  } else {
                    toggleMutation.mutate({ id: item.id, isActive: true });
                  }
                }}
                trackColor={{ true: theme.colors.primary }}
              />
            </View>
          )}
        />
      )}

      <Modal visible={modalOpen} animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <KeyboardProvider>
          <FormScreen
            header={
              <View style={styles.header}>
                <TouchableOpacity onPress={() => setModalOpen(false)} style={styles.backBtn}>
                  <Ionicons name="close" size={22} color={theme.colors.text} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>{editingId ? 'Edit Sport' : 'New Sport'}</Text>
                <View style={{ width: 36 }} />
              </View>
            }
            footer={
              <StickyActionBar
                secondaryButton={{
                  title: 'Cancel',
                  variant: 'outline',
                  onPress: () => setModalOpen(false),
                }}
                primaryButton={{
                  title: editingId ? 'Save Changes' : 'Create Sport',
                  isLoading: saveMutation.isPending,
                  disabled: !label.trim() || (!editingId && !name.trim()) || saveMutation.isPending,
                  onPress: () => saveMutation.mutate(),
                }}
              />
            }
          >
            {!editingId ? (
              <AppTextInput
                label="Slug *"
                value={name}
                onChangeText={(t) => setName(t.toLowerCase())}
                placeholder="e.g. rowing"
                autoCapitalize="none"
              />
            ) : null}
            <AppTextInput label="Label *" value={label} onChangeText={setLabel} placeholder="Rowing" />
            <AppTextInput label="Ionicon Name" value={icon} onChangeText={setIcon} autoCapitalize="none" />
            <AppTextInput label="Hex Color" value={color} onChangeText={setColor} autoCapitalize="none" />
            <Text style={styles.fieldLabel}>Tracking Mode</Text>
            <View style={styles.chipRow}>
              {(['GPS', 'TIMER', 'MANUAL_SCORE'] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.chip, trackingMode === m && styles.chipActive]}
                  onPress={() => setTrackingMode(m)}
                >
                  <Text style={[styles.chipText, trackingMode === m && styles.chipTextActive]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </FormScreen>
        </KeyboardProvider>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  addBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: theme.typography.size.lg, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: theme.spacing.md, gap: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: 14,
  },
  colorDot: { width: 14, height: 14, borderRadius: 7 },
  sportLabel: { color: theme.colors.text, fontSize: 15, fontWeight: '700' },
  metaText: { color: theme.colors.textMuted, fontSize: 12 },
  editBtn: { padding: 8 },
  fieldLabel: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '700', marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: theme.colors.surface },
  chipActive: { backgroundColor: theme.colors.primary },
  chipText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: '#fff' },
});
