import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { adminService } from '../../../src/services/admin.service';
import { AppTextInput } from '../../../src/components/common';

export default function AdminAuditLogScreen() {
  const router = useRouter();
  const [actionFilter, setActionFilter] = useState('');

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['admin-audit-logs', actionFilter],
    queryFn: () =>
      adminService.listAuditLogs({
        action: actionFilter.trim() || undefined,
      }),
  });

  const logs = data?.logs || [];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Audit Log</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.searchWrap}>
        <AppTextInput
          placeholder="Filter by action (e.g. SUSPEND_USER, DELETE_POST)..."
          value={actionFilter}
          onChangeText={setActionFilter}
          containerStyle={{ marginBottom: 0 }}
        />
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(item: any) => item.id}
          refreshing={isRefetching}
          onRefresh={refetch}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No audit log entries found.</Text>
          }
          renderItem={({ item }: { item: any }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.actionPill}>
                  <Text style={styles.actionText}>{item.action}</Text>
                </View>
                <Text style={styles.timeText}>
                  {new Date(item.createdAt).toLocaleString()}
                </Text>
              </View>
              <Text style={styles.metaText}>
                Admin: {item.admin?.name || item.admin?.email || item.adminId}
              </Text>
              <Text style={styles.metaText}>
                Target: {item.targetType} · {item.targetId}
              </Text>
              {item.after ? (
                <Text style={styles.jsonText} numberOfLines={3}>
                  After: {JSON.stringify(item.after)}
                </Text>
              ) : null}
            </View>
          )}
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
  searchWrap: { padding: theme.spacing.md, paddingBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: theme.spacing.md, gap: 10 },
  emptyText: { color: theme.colors.textMuted, textAlign: 'center', marginTop: 40 },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: 14,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  actionPill: {
    backgroundColor: 'rgba(255,107,53,0.16)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  actionText: { color: theme.colors.primary, fontSize: 11, fontWeight: '800' },
  timeText: { color: theme.colors.textMuted, fontSize: 11 },
  metaText: { color: theme.colors.textSecondary, fontSize: 12 },
  jsonText: {
    color: theme.colors.textMuted,
    fontSize: 11,
    backgroundColor: 'rgba(0,0,0,0.2)',
    padding: 6,
    borderRadius: 6,
    marginTop: 4,
  },
});
