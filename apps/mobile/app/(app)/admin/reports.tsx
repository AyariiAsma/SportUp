import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { ReportStatus } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { adminService } from '../../../src/services/admin.service';

export default function AdminReportsScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<ReportStatus | undefined>(
    ReportStatus.PENDING
  );

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['admin-reports', statusFilter],
    queryFn: () => adminService.listReports({ status: statusFilter }),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ReportStatus }) =>
      adminService.reviewReport(id, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-reports'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (err: any) =>
      Alert.alert('Error', err?.response?.data?.message || 'Could not update report'),
  });

  const deleteContentMutation = useMutation({
    mutationFn: ({ targetType, targetId }: { targetType: string; targetId: string }) =>
      adminService.deleteContent(targetType, targetId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-reports'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
      Alert.alert('Removed', 'Reported content was deleted and logged.');
    },
    onError: (err: any) =>
      Alert.alert('Error', err?.response?.data?.message || 'Could not delete target content'),
  });

  const deleteReportMutation = useMutation({
    mutationFn: (id: string) => adminService.deleteReport(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-reports'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
  });

  const confirmDeleteTarget = (report: any) => {
    Alert.alert(
      'Delete Reported Content?',
      `Permanently delete ${report.targetType} (${report.targetId})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Content',
          style: 'destructive',
          onPress: () =>
            deleteContentMutation.mutate({
              targetType: report.targetType,
              targetId: report.targetId,
            }),
        },
      ]
    );
  };

  const confirmDeleteReport = (id: string) => {
    Alert.alert('Remove Report?', 'Remove this report entry permanently?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => deleteReportMutation.mutate(id),
      },
    ]);
  };

  const reports = data?.reports || [];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Moderation & Reports</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.filterRow}>
        {[undefined, ReportStatus.PENDING, ReportStatus.RESOLVED, ReportStatus.DISMISSED].map(
          (st) => {
            const active = statusFilter === st;
            return (
              <TouchableOpacity
                key={st || 'ALL'}
                onPress={() => setStatusFilter(st)}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {st || 'ALL'}
                </Text>
              </TouchableOpacity>
            );
          }
        )}
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={reports}
          keyExtractor={(item: any) => item.id}
          refreshing={isRefetching}
          onRefresh={refetch}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No reports matching this filter.</Text>
          }
          renderItem={({ item }: { item: any }) => {
            const canDeleteTarget = ['POST', 'COMMENT', 'EVENT', 'MESSAGE'].includes(
              item.targetType
            );
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.targetBadge}>
                    {item.targetType} · {item.status}
                  </Text>
                  <Text style={styles.timeText}>
                    {new Date(item.createdAt).toLocaleDateString()}
                  </Text>
                </View>
                <Text style={styles.reasonText}>{item.reason}</Text>
                <Text style={styles.metaText}>
                  Target ID: {item.targetId} · By: @{item.reporter?.username || 'user'}
                </Text>
                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() =>
                      reviewMutation.mutate({ id: item.id, status: ReportStatus.DISMISSED })
                    }
                  >
                    <Text style={styles.actionBtnText}>Dismiss</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() =>
                      reviewMutation.mutate({ id: item.id, status: ReportStatus.RESOLVED })
                    }
                  >
                    <Text style={styles.actionBtnText}>Resolve</Text>
                  </TouchableOpacity>
                  {canDeleteTarget ? (
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.dangerBtn]}
                      onPress={() => confirmDeleteTarget(item)}
                    >
                      <Text style={styles.dangerBtnText}>Delete Target</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={[styles.actionBtn, styles.dangerBtn]}
                    onPress={() => confirmDeleteReport(item.id)}
                  >
                    <Text style={styles.dangerBtnText}>Remove Report</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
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
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: theme.typography.size.lg, fontWeight: '700' },
  filterRow: { flexDirection: 'row', padding: theme.spacing.md, gap: 8 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
  },
  filterChipActive: { backgroundColor: theme.colors.primary },
  filterText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '600' },
  filterTextActive: { color: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: theme.spacing.md, gap: 10, paddingTop: 0 },
  emptyText: { color: theme.colors.textMuted, textAlign: 'center', marginTop: 40 },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: 14,
    gap: 6,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  targetBadge: { color: theme.colors.primary, fontSize: 11, fontWeight: '800' },
  timeText: { color: theme.colors.textMuted, fontSize: 11 },
  reasonText: { color: theme.colors.text, fontSize: 14 },
  metaText: { color: theme.colors.textMuted, fontSize: 11 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  actionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  actionBtnText: { color: theme.colors.text, fontSize: 12, fontWeight: '600' },
  dangerBtn: { backgroundColor: 'rgba(239, 68, 68, 0.16)' },
  dangerBtnText: { color: '#FCA5A5', fontSize: 12, fontWeight: '700' },
});
