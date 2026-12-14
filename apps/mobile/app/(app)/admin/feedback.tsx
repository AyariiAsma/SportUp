import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { adminService } from '../../../src/services/admin.service';
import { AppTextInput, StickyActionBar } from '../../../src/components/common';

const STATUS_FILTERS = ['ALL', 'NEW', 'IN_REVIEW', 'RESOLVED', 'CLOSED'] as const;

export default function AdminFeedbackInboxScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyNotes, setReplyNotes] = useState('');

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-feedback', statusFilter],
    queryFn: () =>
      adminService.listFeedback(
        statusFilter === 'ALL' ? undefined : { status: statusFilter }
      ),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status, adminNotes }: { id: string; status: string; adminNotes?: string }) =>
      adminService.updateFeedback(id, { status, adminNotes }),
    onSuccess: () => {
      setSelectedId(null);
      setReplyNotes('');
      qc.invalidateQueries({ queryKey: ['admin-feedback'] });
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Update failed'),
  });

  const items = data?.items ?? [];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Feedback Inbox</Text>
        <TouchableOpacity onPress={() => refetch()} style={styles.backBtn}>
          <Ionicons name="refresh" size={20} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterBar}
        contentContainerStyle={styles.filterContent}
      >
        {STATUS_FILTERS.map((st) => {
          const active = statusFilter === st;
          return (
            <TouchableOpacity
              key={st}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setStatusFilter(st)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{st}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.centered}>
          <Ionicons name="mail-open-outline" size={50} color={theme.colors.textMuted} />
          <Text style={styles.emptyTitle}>Inbox is empty</Text>
          <Text style={styles.emptySub}>User bug reports and feature suggestions will appear here.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          {items.map((item: any) => (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.catBadge}>{item.category}</Text>
                <Text style={styles.statusBadge}>{item.status}</Text>
              </View>
              <Text style={styles.subject}>{item.subject}</Text>
              <Text style={styles.message}>{item.message}</Text>
              <Text style={styles.meta}>
                From {item.user?.name} (@{item.user?.username}) · v{item.appVersion || '?'}
              </Text>

              {selectedId === item.id ? (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <AppTextInput
                    label="Team Note / Reply"
                    placeholder="Optional response shown to the user"
                    value={replyNotes}
                    onChangeText={setReplyNotes}
                  />
                  <StickyActionBar
                    includeSafeAreaBottom={false}
                    secondaryButton={{
                      title: 'Cancel',
                      variant: 'outline',
                      onPress: () => setSelectedId(null),
                    }}
                    primaryButton={{
                      title: 'Mark Resolved',
                      isLoading: updateMutation.isPending,
                      onPress: () =>
                        updateMutation.mutate({
                          id: item.id,
                          status: 'RESOLVED',
                          adminNotes: replyNotes.trim() || undefined,
                        }),
                    }}
                  />
                </View>
              ) : (
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() =>
                      updateMutation.mutate({ id: item.id, status: 'IN_REVIEW' })
                    }
                  >
                    <Text style={styles.actionBtnText}>Mark In Review</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionBtn, styles.resolveBtn]}
                    onPress={() => {
                      setSelectedId(item.id);
                      setReplyNotes(item.adminNotes || '');
                    }}
                  >
                    <Text style={styles.resolveBtnText}>Reply & Resolve</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))}
        </ScrollView>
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
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '800' },
  filterBar: { maxHeight: 44 },
  filterContent: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
  },
  chipActive: { backgroundColor: theme.colors.primary },
  chipText: { color: theme.colors.textMuted, fontSize: 11, fontWeight: '700' },
  chipTextActive: { color: '#fff' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 8 },
  emptyTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '800' },
  emptySub: { color: theme.colors.textMuted, fontSize: 13, textAlign: 'center' },
  list: { padding: 16, gap: 12 },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between' },
  catBadge: { color: theme.colors.primary, fontSize: 11, fontWeight: '800' },
  statusBadge: { color: theme.colors.secondary, fontSize: 11, fontWeight: '800' },
  subject: { color: theme.colors.text, fontSize: 15, fontWeight: '800' },
  message: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 19 },
  meta: { color: theme.colors.textMuted, fontSize: 11, marginTop: 2 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  actionBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
  },
  actionBtnText: { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '700' },
  resolveBtn: { backgroundColor: theme.colors.primary },
  resolveBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
