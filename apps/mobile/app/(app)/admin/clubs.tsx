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
import { ClubPrivacy, SportActivityType } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { adminService } from '../../../src/services/admin.service';
import { AppTextInput, FormScreen, StickyActionBar } from '../../../src/components/common';

export default function AdminClubsScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClubId, setEditingClubId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [city, setCity] = useState('');
  const [sportType, setSportType] = useState<SportActivityType>(SportActivityType.RUN);
  const [privacy, setPrivacy] = useState<ClubPrivacy>(ClubPrivacy.OPEN);

  const [assignModalClubId, setAssignModalClubId] = useState<string | null>(null);
  const [adminUserIdInput, setAdminUserIdInput] = useState('');

  const { data: policyData, refetch: refetchPolicy } = useQuery({
    queryKey: ['admin-club-policy'],
    queryFn: () => adminService.getClubPolicy(),
  });

  const { data: clubRequests = [], refetch: refetchClubRequests } = useQuery({
    queryKey: ['admin-club-requests'],
    queryFn: () => adminService.listClubRequests('PENDING'),
  });

  const policyMutation = useMutation({
    mutationFn: (policy: 'ADMIN_ONLY' | 'ANY_USER_WITH_APPROVAL') =>
      adminService.updateClubPolicy(policy),
    onSuccess: () => {
      refetchPolicy();
      Alert.alert('Policy Updated', 'Club creation policy updated.');
    },
  });

  const approveReqMutation = useMutation({
    mutationFn: (id: string) => adminService.approveClubRequest(id),
    onSuccess: () => {
      refetchClubRequests();
      qc.invalidateQueries({ queryKey: ['admin-clubs'] });
      qc.invalidateQueries({ queryKey: ['clubs'] });
    },
  });

  const rejectReqMutation = useMutation({
    mutationFn: (id: string) => adminService.rejectClubRequest(id, 'Declined by administrator'),
    onSuccess: () => refetchClubRequests(),
  });

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['admin-clubs', search],
    queryFn: () => adminService.listClubs({ search: search.trim() || undefined }),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        description: description.trim() || undefined,
        city: city.trim() || undefined,
        sportType,
        privacy,
        isPrivate: privacy !== ClubPrivacy.OPEN,
      };
      return editingClubId
        ? adminService.updateClub(editingClubId, payload)
        : adminService.createClub(payload);
    },
    onSuccess: () => {
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['admin-clubs'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Save failed'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminService.deleteClub(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-clubs'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Delete failed'),
  });

  const assignAdminMutation = useMutation({
    mutationFn: () => adminService.assignClubAdmin(assignModalClubId!, adminUserIdInput.trim()),
    onSuccess: () => {
      setAssignModalClubId(null);
      setAdminUserIdInput('');
      qc.invalidateQueries({ queryKey: ['admin-clubs'] });
      Alert.alert('Updated', 'Club admin assigned.');
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Assign failed'),
  });

  const removeAdminMutation = useMutation({
    mutationFn: ({ clubId, userId }: { clubId: string; userId: string }) =>
      adminService.removeClubAdmin(clubId, userId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-clubs'] }),
  });

  const openCreate = () => {
    setEditingClubId(null);
    setName('');
    setDescription('');
    setCity('');
    setSportType(SportActivityType.RUN);
    setPrivacy(ClubPrivacy.OPEN);
    setModalOpen(true);
  };

  const openEdit = (club: any) => {
    setEditingClubId(club.id);
    setName(club.name || '');
    setDescription(club.description || '');
    setCity(club.city || '');
    setSportType(club.sportType || SportActivityType.RUN);
    setPrivacy(club.privacy || (club.isPrivate ? ClubPrivacy.APPROVAL : ClubPrivacy.OPEN));
    setModalOpen(true);
  };

  const clubs = data?.clubs || [];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Admin Clubs</Text>
        <TouchableOpacity onPress={openCreate} style={styles.addBtn}>
          <Ionicons name="add" size={22} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.searchWrap}>
        <AppTextInput
          placeholder="Search clubs by name or city..."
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
          data={clubs}
          keyExtractor={(item: any) => item.id}
          refreshing={isRefetching}
          onRefresh={() => {
            refetch();
            refetchPolicy();
            refetchClubRequests();
          }}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={{ gap: 10, marginBottom: 6 }}>
              <View style={styles.card}>
                <Text style={styles.fieldLabel}>Club Creation Policy</Text>
                <View style={styles.chipRow}>
                  {(['ADMIN_ONLY', 'ANY_USER_WITH_APPROVAL'] as const).map((pol) => (
                    <TouchableOpacity
                      key={pol}
                      style={[
                        styles.chip,
                        policyData?.clubCreationPolicy === pol && styles.chipActive,
                      ]}
                      onPress={() => policyMutation.mutate(pol)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          policyData?.clubCreationPolicy === pol && styles.chipTextActive,
                        ]}
                      >
                        {pol === 'ADMIN_ONLY' ? 'Admin Only' : 'Users Request Approval'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
              {clubRequests.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.fieldLabel}>
                    Pending Club Requests ({clubRequests.length})
                  </Text>
                  {clubRequests.map((req: any) => (
                    <View key={req.id} style={{ gap: 4, paddingVertical: 6 }}>
                      <Text style={styles.clubName}>{req.name}</Text>
                      <Text style={styles.metaText}>
                        by @{req.requester?.username} · {req.city || 'No city'} · {req.privacy}
                      </Text>
                      <View style={styles.actionsRow}>
                        <TouchableOpacity
                          style={[styles.btn, { backgroundColor: theme.colors.success }]}
                          onPress={() => approveReqMutation.mutate(req.id)}
                        >
                          <Text style={styles.btnText}>Approve</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.btn, styles.dangerBtn]}
                          onPress={() => rejectReqMutation.mutate(req.id)}
                        >
                          <Text style={styles.dangerText}>Reject</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <View style={styles.card}>
              <Text style={styles.clubName}>{item.name}</Text>
              <Text style={styles.metaText}>
                {item.sportType} · {item.city || 'No city'} · {item._count?.members || 0} members
              </Text>
              {(item.members || []).length > 0 ? (
                <View style={styles.adminChipsRow}>
                  {item.members.map((m: any) => (
                    <TouchableOpacity
                      key={m.userId}
                      style={styles.adminChip}
                      onPress={() =>
                        Alert.alert(
                          'Remove Club Admin?',
                          `Downgrade @${m.user?.username} to MEMBER?`,
                          [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Remove',
                              style: 'destructive',
                              onPress: () =>
                                removeAdminMutation.mutate({ clubId: item.id, userId: m.userId }),
                            },
                          ]
                        )
                      }
                    >
                      <Text style={styles.adminChipText}>
                        @{m.user?.username} ({m.role}) ✕
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              <View style={styles.actionsRow}>
                <TouchableOpacity style={styles.btn} onPress={() => openEdit(item)}>
                  <Text style={styles.btnText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.btn}
                  onPress={() => setAssignModalClubId(item.id)}
                >
                  <Text style={styles.btnText}>Assign Admin</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, styles.dangerBtn]}
                  onPress={() =>
                    Alert.alert('Delete Club?', `Delete "${item.name}" permanently?`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () => deleteMutation.mutate(item.id),
                      },
                    ])
                  }
                >
                  <Text style={styles.dangerText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}

      {/* Create/Edit Club Modal */}
      <Modal visible={modalOpen} animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <KeyboardProvider>
          <FormScreen
            header={
              <View style={styles.header}>
                <TouchableOpacity onPress={() => setModalOpen(false)} style={styles.backBtn}>
                  <Ionicons name="close" size={22} color={theme.colors.text} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>{editingClubId ? 'Edit Club' : 'New Club'}</Text>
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
                  title: editingClubId ? 'Save Club' : 'Create Club',
                  isLoading: saveMutation.isPending,
                  disabled: name.trim().length < 3 || saveMutation.isPending,
                  onPress: () => saveMutation.mutate(),
                }}
              />
            }
          >
            <AppTextInput label="Club Name *" value={name} onChangeText={setName} placeholder="Tunis Road Runners" />
            <AppTextInput label="City" value={city} onChangeText={setCity} placeholder="Tunis" />
            <AppTextInput
              label="Description"
              value={description}
              onChangeText={setDescription}
              multiline
              minHeight={80}
              maxHeight={140}
            />
            <Text style={styles.fieldLabel}>Sport Type</Text>
            <View style={styles.chipRow}>
              {[SportActivityType.RUN, SportActivityType.RIDE, SportActivityType.HIKE, SportActivityType.TRAIL_RUN].map((st) => (
                <TouchableOpacity
                  key={st}
                  style={[styles.chip, sportType === st && styles.chipActive]}
                  onPress={() => setSportType(st)}
                >
                  <Text style={[styles.chipText, sportType === st && styles.chipTextActive]}>{st}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.fieldLabel}>Privacy Mode</Text>
            <View style={styles.chipRow}>
              {[ClubPrivacy.OPEN, ClubPrivacy.APPROVAL, ClubPrivacy.INVITE_ONLY].map((pv) => (
                <TouchableOpacity
                  key={pv}
                  style={[styles.chip, privacy === pv && styles.chipActive]}
                  onPress={() => setPrivacy(pv)}
                >
                  <Text style={[styles.chipText, privacy === pv && styles.chipTextActive]}>{pv}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </FormScreen>
        </KeyboardProvider>
      </Modal>

      {/* Assign Club Admin Modal */}
      <Modal
        visible={Boolean(assignModalClubId)}
        animationType="slide"
        onRequestClose={() => setAssignModalClubId(null)}
      >
        <KeyboardProvider>
          <FormScreen
            header={
              <View style={styles.header}>
                <TouchableOpacity onPress={() => setAssignModalClubId(null)} style={styles.backBtn}>
                  <Ionicons name="close" size={22} color={theme.colors.text} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Assign Club Admin</Text>
                <View style={{ width: 36 }} />
              </View>
            }
            footer={
              <StickyActionBar
                secondaryButton={{
                  title: 'Cancel',
                  variant: 'outline',
                  onPress: () => setAssignModalClubId(null),
                }}
                primaryButton={{
                  title: 'Assign Admin',
                  isLoading: assignAdminMutation.isPending,
                  disabled: !adminUserIdInput.trim() || assignAdminMutation.isPending,
                  onPress: () => assignAdminMutation.mutate(),
                }}
              />
            }
          >
            <AppTextInput
              label="User ID *"
              placeholder="Paste user ID..."
              value={adminUserIdInput}
              onChangeText={setAdminUserIdInput}
              autoCapitalize="none"
            />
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
  searchWrap: { padding: theme.spacing.md, paddingBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: theme.spacing.md, gap: 10 },
  card: { backgroundColor: theme.colors.surface, borderRadius: theme.border.radius.lg, padding: 14, gap: 6 },
  clubName: { color: theme.colors.text, fontSize: 15, fontWeight: '700' },
  metaText: { color: theme.colors.textMuted, fontSize: 12 },
  adminChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  adminChip: {
    backgroundColor: 'rgba(255, 107, 53, 0.14)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  adminChipText: { color: theme.colors.primary, fontSize: 11, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  btn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  btnText: { color: theme.colors.text, fontSize: 12, fontWeight: '600' },
  dangerBtn: { backgroundColor: 'rgba(239, 68, 68, 0.16)' },
  dangerText: { color: '#FCA5A5', fontSize: 12, fontWeight: '700' },
  fieldLabel: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '700', marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: theme.colors.surface },
  chipActive: { backgroundColor: theme.colors.primary },
  chipText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
});
