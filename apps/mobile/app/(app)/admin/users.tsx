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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { UserRole } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { adminService } from '../../../src/services/admin.service';
import { AppTextInput, FormScreen, StickyActionBar } from '../../../src/components/common';

export default function AdminUsersScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [voidTargetTxId, setVoidTargetTxId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['admin-users', search],
    queryFn: () => adminService.listUsers({ search: search.trim() || undefined }),
  });

  const { data: ledgerData, isLoading: loadingLedger } = useQuery({
    queryKey: ['admin-user-points', selectedUserId],
    queryFn: () => adminService.getUserPointsLedger(selectedUserId!),
    enabled: Boolean(selectedUserId),
  });

  const suspendMutation = useMutation({
    mutationFn: ({ id, suspend }: { id: string; suspend: boolean }) =>
      suspend ? adminService.suspendUser(id, 'Admin action') : adminService.unsuspendUser(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Action failed'),
  });

  const roleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: UserRole }) =>
      adminService.changeUserRole(id, role),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Role update failed'),
  });

  const forceResetMutation = useMutation({
    mutationFn: (id: string) => adminService.forcePasswordReset(id, true),
    onSuccess: (res: any) =>
      Alert.alert(
        'Reset Triggered',
        `All sessions invalidated.${res.emailSent ? ' Reset code emailed.' : ''}`
      ),
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Reset failed'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminService.deleteUser(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
      Alert.alert('Deleted', 'User deleted and logged.');
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Delete failed'),
  });

  const voidTxMutation = useMutation({
    mutationFn: ({ txId, reason }: { txId: string; reason: string }) =>
      adminService.voidPointsTransaction(txId, reason),
    onSuccess: () => {
      setVoidTargetTxId(null);
      setVoidReason('');
      qc.invalidateQueries({ queryKey: ['admin-user-points', selectedUserId] });
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      Alert.alert('Voided', 'Transaction voided and rank score recalculated.');
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Void failed'),
  });

  const dryRunMutation = useMutation({
    mutationFn: (userId: string) => adminService.recalculatePointsDryRun(userId),
    onSuccess: (res: any) => {
      const d = res.previewDeltas?.[0];
      Alert.alert(
        'Recalculation Dry-Run',
        d
          ? `Current: ${d.currentPoints} pts\nSimulated: ${d.simulatedActivityPoints} pts\nDelta: ${d.delta >= 0 ? '+' : ''}${d.delta} pts`
          : 'No differences detected for this user.'
      );
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Dry-run failed'),
  });

  const confirmSuspend = (u: any) => {
    const suspend = u.isActive;
    Alert.alert(
      suspend ? 'Suspend User?' : 'Unsuspend User?',
      suspend
        ? `Suspend @${u.username}? They will be logged out immediately and blocked from logging in.`
        : `Restore active status for @${u.username}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: suspend ? 'Suspend' : 'Unsuspend',
          style: suspend ? 'destructive' : 'default',
          onPress: () => suspendMutation.mutate({ id: u.id, suspend }),
        },
      ]
    );
  };

  const confirmDeleteUser = (u: any) => {
    Alert.alert(
      'Delete User Permanently?',
      `Delete @${u.username} (${u.email}) and all their content? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete User',
          style: 'destructive',
          onPress: () => deleteMutation.mutate(u.id),
        },
      ]
    );
  };

  const users = data?.users || [];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Users & Points</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.searchWrap}>
        <AppTextInput
          placeholder="Search name, @username, or email..."
          value={search}
          onChangeText={setSearch}
          containerStyle={{ marginBottom: 0 }}
        />
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={users}
          keyExtractor={(item: any) => item.id}
          refreshing={isRefetching}
          onRefresh={refetch}
          contentContainerStyle={styles.list}
          renderItem={({ item }: { item: any }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.userName}>
                    {item.name} (@{item.username})
                  </Text>
                  <Text style={styles.userEmail}>{item.email}</Text>
                </View>
                <View
                  style={[
                    styles.statusPill,
                    !item.isActive && styles.suspendedPill,
                    item.role === 'SUPER_ADMIN' && styles.adminPill,
                  ]}
                >
                  <Text style={styles.statusText}>
                    {!item.isActive ? 'SUSPENDED' : item.role}
                  </Text>
                </View>
              </View>

              <Text style={styles.metaText}>
                Points: {item.rankScore} · Distance: {item.totalDistanceKm.toFixed(1)} km
              </Text>

              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={styles.btn}
                  onPress={() => confirmSuspend(item)}
                >
                  <Text style={styles.btnText}>
                    {item.isActive ? 'Suspend' : 'Unsuspend'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.btn}
                  onPress={() =>
                    Alert.alert('Change Role?', `Toggle role for @${item.username}?`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Confirm',
                        onPress: () =>
                          roleMutation.mutate({
                            id: item.id,
                            role:
                              item.role === UserRole.SUPER_ADMIN
                                ? UserRole.USER
                                : UserRole.SUPER_ADMIN,
                          }),
                      },
                    ])
                  }
                >
                  <Text style={styles.btnText}>
                    {item.role === 'SUPER_ADMIN' ? 'Demote' : 'Make Admin'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.btn}
                  onPress={() =>
                    Alert.alert(
                      'Force Password Reset?',
                      `Invalidate all sessions and issue reset code for ${item.email}?`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Force Reset', onPress: () => forceResetMutation.mutate(item.id) },
                      ]
                    )
                  }
                >
                  <Text style={styles.btnText}>Reset Pwd</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.btn}
                  onPress={() => setSelectedUserId(item.id)}
                >
                  <Text style={styles.btnText}>Points Ledger</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, styles.dangerBtn]}
                  onPress={() => confirmDeleteUser(item)}
                >
                  <Text style={styles.dangerText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}

      {/* User Points Ledger & Void Modal */}
      <Modal
        visible={Boolean(selectedUserId)}
        animationType="slide"
        onRequestClose={() => setSelectedUserId(null)}
      >
        <KeyboardProvider>
          <FormScreen
            header={
              <View style={styles.header}>
                <TouchableOpacity
                  onPress={() => {
                    setSelectedUserId(null);
                    setVoidTargetTxId(null);
                  }}
                  style={styles.backBtn}
                >
                  <Ionicons name="close" size={22} color={theme.colors.text} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>
                  Points Ledger ({ledgerData?.user?.rankScore ?? 0} pts)
                </Text>
                <View style={{ width: 36 }} />
              </View>
            }
            footer={
              voidTargetTxId ? (
                <StickyActionBar
                  secondaryButton={{
                    title: 'Cancel Void',
                    variant: 'outline',
                    onPress: () => {
                      setVoidTargetTxId(null);
                      setVoidReason('');
                    },
                  }}
                  primaryButton={{
                    title: 'Confirm Void',
                    isLoading: voidTxMutation.isPending,
                    disabled: voidReason.trim().length < 3 || voidTxMutation.isPending,
                    onPress: () =>
                      Alert.alert(
                        'Void Points Transaction?',
                        'This will void the selected points and update rankScore.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Void',
                            style: 'destructive',
                            onPress: () =>
                              voidTxMutation.mutate({
                                txId: voidTargetTxId,
                                reason: voidReason.trim(),
                              }),
                          },
                        ]
                      ),
                  }}
                />
              ) : (
                <StickyActionBar
                  primaryButton={{
                    title: 'Run Recalculation Dry-Run',
                    isLoading: dryRunMutation.isPending,
                    onPress: () => selectedUserId && dryRunMutation.mutate(selectedUserId),
                  }}
                />
              )
            }
          >
            {voidTargetTxId ? (
              <AppTextInput
                label="Void Reason *"
                placeholder="Reason for voiding this transaction..."
                value={voidReason}
                onChangeText={setVoidReason}
              />
            ) : null}

            {loadingLedger ? (
              <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 24 }} />
            ) : (ledgerData?.transactions || []).length === 0 ? (
              <Text style={styles.emptyText}>No points transactions for this user.</Text>
            ) : (
              (ledgerData?.transactions || []).map((tx: any) => (
                <View key={tx.id} style={[styles.txCard, tx.voidedAt && { opacity: 0.55 }]}>
                  <View style={styles.cardTop}>
                    <Text style={styles.userName}>{tx.label}</Text>
                    <Text style={styles.txPoints}>
                      {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                    </Text>
                  </View>
                  <Text style={styles.metaText}>
                    {tx.sport?.label} · {tx.ruleKey} ·{' '}
                    {new Date(tx.createdAt).toLocaleDateString()}
                  </Text>
                  {!tx.voidedAt ? (
                    <TouchableOpacity
                      onPress={() => setVoidTargetTxId(tx.id)}
                      style={[styles.btn, styles.dangerBtn, { alignSelf: 'flex-start', marginTop: 6 }]}
                    >
                      <Text style={styles.dangerText}>Void Transaction</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={styles.dangerText}>VOIDED</Text>
                  )}
                </View>
              ))
            )}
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
  headerTitle: { color: theme.colors.text, fontSize: theme.typography.size.lg, fontWeight: '700' },
  searchWrap: { padding: theme.spacing.md, paddingBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: theme.spacing.md, gap: 10 },
  card: { backgroundColor: theme.colors.surface, borderRadius: theme.border.radius.lg, padding: 14, gap: 6 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  userName: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  userEmail: { color: theme.colors.textMuted, fontSize: 12 },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  adminPill: { backgroundColor: 'rgba(255, 107, 53, 0.2)' },
  suspendedPill: { backgroundColor: 'rgba(239, 68, 68, 0.2)' },
  statusText: { color: theme.colors.text, fontSize: 10, fontWeight: '800' },
  metaText: { color: theme.colors.textMuted, fontSize: 12 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  btn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  btnText: { color: theme.colors.text, fontSize: 11, fontWeight: '600' },
  dangerBtn: { backgroundColor: 'rgba(239, 68, 68, 0.16)' },
  dangerText: { color: '#FCA5A5', fontSize: 11, fontWeight: '700' },
  txCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.md,
    padding: 12,
    marginBottom: 10,
    gap: 4,
  },
  txPoints: { color: theme.colors.primary, fontWeight: '800', fontSize: 14 },
  emptyText: { color: theme.colors.textMuted, textAlign: 'center', marginTop: 24 },
});
