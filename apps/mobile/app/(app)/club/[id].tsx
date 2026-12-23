import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Switch,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { ClubPrivacy, buildInviteLinks } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { clubService } from '../../../src/services/club.service';
import { AppTextInput, FormScreen, StickyActionBar } from '../../../src/components/common';

type ClubTab = 'feed' | 'events' | 'leaderboard' | 'admin';

export default function ClubDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  const [tab, setTab] = useState<ClubTab>('feed');
  const [postText, setPostText] = useState('');
  const [isAnnouncement, setIsAnnouncement] = useState(false);

  // Admin modals
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<ClubPrivacy>(ClubPrivacy.OPEN);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventDistanceKm, setEventDistanceKm] = useState('');
  const [eventHoursFromNow, setEventHoursFromNow] = useState('24');

  const [inviteUserId, setInviteUserId] = useState('');

  const invalidateClub = () => {
    qc.invalidateQueries({ queryKey: ['club', id] });
    qc.invalidateQueries({ queryKey: ['clubs'] });
  };

  const { data: club, isLoading } = useQuery({
    queryKey: ['club', id],
    queryFn: () => clubService.getClub(id!),
    enabled: Boolean(id),
  });

  const canViewContent = club && !club.restricted;
  const canManage = Boolean(club?.canManage);

  const { data: posts = [], refetch: refetchPosts } = useQuery({
    queryKey: ['club-posts', id],
    queryFn: () => clubService.getClubPosts(id!),
    enabled: Boolean(id && canViewContent),
  });

  const { data: events = [], refetch: refetchEvents } = useQuery({
    queryKey: ['club-events', id],
    queryFn: () => clubService.getClubEvents(id!),
    enabled: Boolean(id && canViewContent),
  });

  const { data: leaderboard = [] } = useQuery({
    queryKey: ['club-leaderboard', id],
    queryFn: () => clubService.getLeaderboard(id!),
    enabled: Boolean(id && canViewContent),
  });

  const { data: requests = [], refetch: refetchRequests } = useQuery({
    queryKey: ['club-requests', id],
    queryFn: () => clubService.getJoinRequests(id!),
    enabled: Boolean(id && canManage && tab === 'admin'),
  });

  const { data: members = [], refetch: refetchMembers } = useQuery({
    queryKey: ['club-members', id],
    queryFn: () => clubService.getMembers(id!),
    enabled: Boolean(id && canViewContent && tab === 'admin'),
  });

  const joinMutation = useMutation({
    mutationFn: () => clubService.joinClub(id!),
    onSuccess: (res) => {
      invalidateClub();
      Alert.alert('Clubs', res?.message || 'Updated');
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Unable to join'),
  });

  const leaveMutation = useMutation({
    mutationFn: () => clubService.leaveClub(id!),
    onSuccess: (res) => {
      invalidateClub();
      Alert.alert('Clubs', res?.message || 'Left club');
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Unable to leave'),
  });

  const postMutation = useMutation({
    mutationFn: () => clubService.createClubPost(id!, postText.trim(), [], isAnnouncement),
    onSuccess: () => {
      setPostText('');
      setIsAnnouncement(false);
      refetchPosts();
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Failed to post'),
  });

  const editClubMutation = useMutation({
    mutationFn: () =>
      clubService.updateClub(id!, {
        name: editName.trim(),
        description: editDesc.trim(),
        city: editCity.trim(),
        privacy: editPrivacy,
      }),
    onSuccess: () => {
      setEditModalOpen(false);
      invalidateClub();
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Update failed'),
  });

  const createEventMutation = useMutation({
    mutationFn: () => {
      const hrs = Math.max(1, parseInt(eventHoursFromNow || '24', 10) || 24);
      const startAt = new Date(Date.now() + hrs * 3600 * 1000).toISOString();
      const dist = parseFloat(eventDistanceKm);
      return clubService.createClubEvent(id!, {
        title: eventTitle.trim(),
        description: eventDesc.trim(),
        locationName: eventLocation.trim() || undefined,
        distanceKm: Number.isFinite(dist) ? dist : undefined,
        startAt,
      });
    },
    onSuccess: () => {
      setEventModalOpen(false);
      setEventTitle('');
      setEventDesc('');
      setEventLocation('');
      setEventDistanceKm('');
      refetchEvents();
      invalidateClub();
      Alert.alert('Created', 'Club event published and members notified.');
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Create event failed'),
  });

  const approveReqMutation = useMutation({
    mutationFn: (userId: string) => clubService.approveJoinRequest(id!, userId),
    onSuccess: () => {
      refetchRequests();
      refetchMembers();
      invalidateClub();
    },
  });

  const rejectReqMutation = useMutation({
    mutationFn: (userId: string) => clubService.rejectJoinRequest(id!, userId),
    onSuccess: () => {
      refetchRequests();
      invalidateClub();
    },
  });

  const inviteMutation = useMutation({
    mutationFn: () => clubService.inviteMember(id!, inviteUserId.trim()),
    onSuccess: () => {
      setInviteUserId('');
      refetchMembers();
      invalidateClub();
      Alert.alert('Invited', 'User added to club.');
    },
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Invite failed'),
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      clubService.updateMemberRole(id!, userId, role),
    onSuccess: () => refetchMembers(),
    onError: (err: any) => Alert.alert('Error', err?.response?.data?.message || 'Role update failed'),
  });

  const banMutation = useMutation({
    mutationFn: (userId: string) => clubService.banMember(id!, userId, 'Banned by club admin'),
    onSuccess: () => {
      refetchMembers();
      invalidateClub();
    },
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => clubService.removeMember(id!, userId),
    onSuccess: () => {
      refetchMembers();
      invalidateClub();
    },
  });

  const openEditModal = () => {
    if (!club) return;
    setEditName(club.name || '');
    setEditDesc(club.description || '');
    setEditCity(club.city || '');
    setEditPrivacy((club.privacy as ClubPrivacy) || ClubPrivacy.OPEN);
    setEditModalOpen(true);
  };

  if (isLoading || !club) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </SafeAreaView>
    );
  }

  const stickyActionConfig = (() => {
    if (club.myStatus === 'BANNED') {
      return {
        title: 'Banned from Club',
        disabled: true,
        variant: 'outline' as const,
        onPress: () => {},
      };
    }
    if (club.myStatus === 'PENDING') {
      return {
        title: 'Cancel Join Request',
        variant: 'outline' as const,
        isLoading: leaveMutation.isPending,
        onPress: () => leaveMutation.mutate(),
      };
    }
    if (club.isMember) {
      if (club.myRole === 'OWNER') {
        return {
          title: tab === 'admin' ? 'Back to Feed' : 'Manage Club Tools',
          variant: 'primary' as const,
          onPress: () => setTab(tab === 'admin' ? 'feed' : 'admin'),
        };
      }
      return {
        title: 'Leave Club',
        variant: 'outline' as const,
        isLoading: leaveMutation.isPending,
        onPress: () =>
          Alert.alert('Leave Club?', `Are you sure you want to leave "${club.name}"?`, [
            { text: 'Stay', style: 'cancel' },
            { text: 'Leave', style: 'destructive', onPress: () => leaveMutation.mutate() },
          ]),
      };
    }
    if (club.privacy === 'INVITE_ONLY') {
      return {
        title: 'Invite Only Club',
        disabled: true,
        variant: 'outline' as const,
        onPress: () => {},
      };
    }
    return {
      title: club.privacy === 'APPROVAL' ? 'Request to Join' : 'Join Club',
      variant: 'primary' as const,
      isLoading: joinMutation.isPending,
      onPress: () => joinMutation.mutate(),
    };
  })();

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {club.name}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <TouchableOpacity
            onPress={() => {
              const link = buildInviteLinks({ type: 'club', id: club.id, label: club.name });
              Share.share({ message: link.shareMessage, url: link.deepLink });
            }}
            style={styles.iconBtn}
            accessibilityLabel="Invite to club"
          >
            <Ionicons name="share-social-outline" size={20} color={theme.colors.primary} />
          </TouchableOpacity>
          {canManage && (
            <TouchableOpacity onPress={openEditModal} style={styles.iconBtn}>
              <Ionicons name="create-outline" size={20} color={theme.colors.primary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 110 }}>
        {/* Cover & Avatar Hero */}
        <View style={styles.heroWrap}>
          {club.coverUrl ? (
            <Image source={{ uri: club.coverUrl }} style={styles.coverImg} />
          ) : (
            <View style={styles.coverFallback} />
          )}
          <View style={styles.clubSummaryCard}>
            <View style={styles.avatarRow}>
              {club.avatarUrl ? (
                <Image source={{ uri: club.avatarUrl }} style={styles.clubAvatar} />
              ) : (
                <View style={[styles.clubAvatar, styles.clubAvatarFallback]}>
                  <Ionicons name="people" size={26} color={theme.colors.primary} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.heroName}>{club.name}</Text>
                <Text style={styles.heroMeta}>
                  {club.sport?.label || club.sportType} · {club.city || club.region || 'Tunisia'} ·{' '}
                  {club.memberCount ?? club.membersCount} members · {club.privacy}
                </Text>
                {!club.restricted && (
                  <TouchableOpacity
                    onPress={() => router.push(`/(app)/club/members?id=${club.id}` as any)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}
                  >
                    <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>
                      See all members
                    </Text>
                    <Ionicons name="chevron-forward" size={14} color={theme.colors.primary} />
                  </TouchableOpacity>
                )}
              </View>
            </View>
            {club.description ? <Text style={styles.heroDesc}>{club.description}</Text> : null}
          </View>
        </View>

        {club.restricted ? (
          <View style={styles.restrictedBox}>
            <Ionicons name="lock-closed" size={38} color={theme.colors.primary} />
            <Text style={styles.restrictedTitle}>Private Club</Text>
            <Text style={styles.restrictedSub}>
              {club.myStatus === 'PENDING'
                ? 'Your join request is awaiting approval from a club admin.'
                : 'Become an active member to unlock club feed, upcoming events, and the per-sport club leaderboard.'}
            </Text>
          </View>
        ) : (
          <>
            {/* Tabs */}
            <View style={styles.tabsRow}>
              {(
                [
                  { id: 'feed', label: 'Feed' },
                  { id: 'events', label: `Events (${events.length})` },
                  { id: 'leaderboard', label: 'Ranking' },
                  ...(canManage
                    ? [{ id: 'admin', label: `Admin${club.pendingRequestsCount ? ` (${club.pendingRequestsCount})` : ''}` }]
                    : []),
                ] as { id: ClubTab; label: string }[]
              ).map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.subTab, tab === t.id && styles.subTabActive]}
                  onPress={() => setTab(t.id)}
                >
                  <Text style={[styles.subTabText, tab === t.id && styles.subTabTextActive]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* FEED TAB */}
            {tab === 'feed' && (
              <View style={styles.tabBody}>
                {club.isMember && (
                  <View style={styles.composerBox}>
                    <AppTextInput
                      placeholder="Share an update with the club..."
                      value={postText}
                      onChangeText={setPostText}
                      multiline
                      minHeight={64}
                      maxHeight={120}
                      containerStyle={{ marginBottom: 8 }}
                    />
                    <View style={styles.composerActions}>
                      {canManage ? (
                        <TouchableOpacity
                          style={styles.announceToggle}
                          onPress={() => setIsAnnouncement((v) => !v)}
                        >
                          <Ionicons
                            name={isAnnouncement ? 'megaphone' : 'megaphone-outline'}
                            size={16}
                            color={isAnnouncement ? theme.colors.primary : theme.colors.textMuted}
                          />
                          <Text style={styles.announceText}>
                            {isAnnouncement ? 'Announcement' : 'Post'}
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <View />
                      )}
                      <TouchableOpacity
                        style={[styles.postBtn, (!postText.trim() || postMutation.isPending) && { opacity: 0.5 }]}
                        disabled={!postText.trim() || postMutation.isPending}
                        onPress={() => postMutation.mutate()}
                      >
                        <Text style={styles.postBtnText}>Publish</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {posts.length === 0 ? (
                  <Text style={styles.emptyTabText}>No club updates yet.</Text>
                ) : (
                  posts.map((p: any) => (
                    <View
                      key={p.id}
                      style={[styles.postCard, p.isAnnouncement && styles.announcementCard]}
                    >
                      <View style={styles.postHeader}>
                        <Text style={styles.postAuthor}>{p.author?.name || 'Member'}</Text>
                        {p.isAnnouncement && (
                          <View style={styles.announceBadge}>
                            <Text style={styles.announceBadgeText}>ANNOUNCEMENT</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.postContent}>{p.content}</Text>
                    </View>
                  ))
                )}
              </View>
            )}

            {/* EVENTS TAB */}
            {tab === 'events' && (
              <View style={styles.tabBody}>
                {canManage && (
                  <TouchableOpacity
                    style={styles.createEventBtn}
                    onPress={() => setEventModalOpen(true)}
                  >
                    <Ionicons name="calendar-outline" size={18} color="#fff" />
                    <Text style={styles.createEventText}>Create Club Event</Text>
                  </TouchableOpacity>
                )}
                {events.length === 0 ? (
                  <Text style={styles.emptyTabText}>No club events scheduled yet.</Text>
                ) : (
                  events.map((ev: any) => (
                    <TouchableOpacity
                      key={ev.id}
                      style={styles.eventCard}
                      onPress={() => router.push(`/(app)/event/${ev.id}` as any)}
                    >
                      <Text style={styles.eventTitle}>{ev.title}</Text>
                      <Text style={styles.eventMeta}>
                        {new Date(ev.startAt).toLocaleString()} · {ev.locationName || ev.city || 'TBD'}
                      </Text>
                    </TouchableOpacity>
                  ))
                )}
              </View>
            )}

            {/* LEADERBOARD TAB (Per-Sport Points) */}
            {tab === 'leaderboard' && (
              <View style={styles.tabBody}>
                {leaderboard.map((row) => (
                  <View key={row.user.id} style={styles.rankCard}>
                    <Text style={styles.rankNum}>#{row.rank}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rankName}>{row.user.name}</Text>
                      <Text style={styles.rankMeta}>
                        @{row.user.username} · {row.totalDistanceKm.toFixed(1)} km this week
                      </Text>
                    </View>
                    <Text style={styles.rankPoints}>{row.points} pts</Text>
                  </View>
                ))}
              </View>
            )}

            {/* ADMIN TAB */}
            {tab === 'admin' && canManage && (
              <View style={styles.tabBody}>
                <TouchableOpacity style={styles.adminActionTile} onPress={openEditModal}>
                  <Ionicons name="settings-outline" size={18} color={theme.colors.primary} />
                  <Text style={styles.adminActionText}>Edit Club Details & Privacy</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.adminActionTile} onPress={() => setEventModalOpen(true)}>
                  <Ionicons name="add-circle-outline" size={18} color={theme.colors.primary} />
                  <Text style={styles.adminActionText}>Schedule Club Event</Text>
                </TouchableOpacity>

                {/* Invite Member */}
                <View style={styles.adminPanel}>
                  <Text style={styles.panelTitle}>Invite Member by User ID</Text>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <View style={{ flex: 1 }}>
                      <AppTextInput
                        placeholder="Paste userId..."
                        value={inviteUserId}
                        onChangeText={setInviteUserId}
                        autoCapitalize="none"
                        containerStyle={{ marginBottom: 0 }}
                      />
                    </View>
                    <TouchableOpacity
                      style={styles.postBtn}
                      disabled={!inviteUserId.trim() || inviteMutation.isPending}
                      onPress={() => inviteMutation.mutate()}
                    >
                      <Text style={styles.postBtnText}>Invite</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Pending Requests */}
                <View style={styles.adminPanel}>
                  <Text style={styles.panelTitle}>Join Requests ({requests.length})</Text>
                  {requests.length === 0 ? (
                    <Text style={styles.emptyTabText}>No pending join requests.</Text>
                  ) : (
                    requests.map((r: any) => (
                      <View key={r.userId} style={styles.memberRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rankName}>{r.user?.name}</Text>
                          <Text style={styles.rankMeta}>@{r.user?.username}</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.approveBtn}
                          onPress={() => approveReqMutation.mutate(r.userId)}
                        >
                          <Text style={styles.smallBtnText}>Approve</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.rejectBtn}
                          onPress={() => rejectReqMutation.mutate(r.userId)}
                        >
                          <Text style={styles.smallBtnText}>Reject</Text>
                        </TouchableOpacity>
                      </View>
                    ))
                  )}
                </View>

                {/* Manage Members */}
                <View style={styles.adminPanel}>
                  <Text style={styles.panelTitle}>Manage Members ({members.length})</Text>
                  {members.map((m: any) => (
                    <View key={m.userId} style={styles.memberRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rankName}>{m.user?.name}</Text>
                        <Text style={styles.rankMeta}>
                          @{m.user?.username} · {m.role} · {m.status}
                        </Text>
                      </View>
                      {m.role !== 'OWNER' && (
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          <TouchableOpacity
                            style={styles.roleBtn}
                            onPress={() =>
                              roleMutation.mutate({
                                userId: m.userId,
                                role: m.role === 'CLUB_ADMIN' ? 'MEMBER' : 'CLUB_ADMIN',
                              })
                            }
                          >
                            <Text style={styles.smallBtnText}>
                              {m.role === 'CLUB_ADMIN' ? 'Demote' : 'Admin'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.rejectBtn}
                            onPress={() =>
                              Alert.alert('Remove Member?', `Remove @${m.user?.username}?`, [
                                { text: 'Cancel', style: 'cancel' },
                                { text: 'Remove', style: 'destructive', onPress: () => removeMutation.mutate(m.userId) },
                                { text: 'Ban', style: 'destructive', onPress: () => banMutation.mutate(m.userId) },
                              ])
                            }
                          >
                            <Text style={styles.smallBtnText}>Manage</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  ))}
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Sticky Join / Request / Leave Action Bar */}
      <StickyActionBar primaryButton={stickyActionConfig} />

      {/* Edit Club Modal */}
      <Modal visible={editModalOpen} animationType="slide" onRequestClose={() => setEditModalOpen(false)}>
        <KeyboardProvider>
          <FormScreen
            header={
              <View style={styles.header}>
                <TouchableOpacity onPress={() => setEditModalOpen(false)} style={styles.iconBtn}>
                  <Ionicons name="close" size={22} color={theme.colors.text} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Edit Club</Text>
                <View style={{ width: 38 }} />
              </View>
            }
            footer={
              <StickyActionBar
                secondaryButton={{ title: 'Cancel', variant: 'outline', onPress: () => setEditModalOpen(false) }}
                primaryButton={{
                  title: 'Save Changes',
                  isLoading: editClubMutation.isPending,
                  onPress: () => editClubMutation.mutate(),
                }}
              />
            }
          >
            <AppTextInput label="Club Name" value={editName} onChangeText={setEditName} />
            <AppTextInput label="City" value={editCity} onChangeText={setEditCity} />
            <AppTextInput
              label="Description"
              value={editDesc}
              onChangeText={setEditDesc}
              multiline
              minHeight={80}
            />
            <Text style={styles.panelTitle}>Privacy Mode</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([ClubPrivacy.OPEN, ClubPrivacy.APPROVAL, ClubPrivacy.INVITE_ONLY] as ClubPrivacy[]).map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[styles.subTab, editPrivacy === p && styles.subTabActive]}
                  onPress={() => setEditPrivacy(p)}
                >
                  <Text style={[styles.subTabText, editPrivacy === p && styles.subTabTextActive]}>{p}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </FormScreen>
        </KeyboardProvider>
      </Modal>

      {/* Create Club Event Modal */}
      <Modal visible={eventModalOpen} animationType="slide" onRequestClose={() => setEventModalOpen(false)}>
        <KeyboardProvider>
          <FormScreen
            header={
              <View style={styles.header}>
                <TouchableOpacity onPress={() => setEventModalOpen(false)} style={styles.iconBtn}>
                  <Ionicons name="close" size={22} color={theme.colors.text} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>New Club Event</Text>
                <View style={{ width: 38 }} />
              </View>
            }
            footer={
              <StickyActionBar
                secondaryButton={{ title: 'Cancel', variant: 'outline', onPress: () => setEventModalOpen(false) }}
                primaryButton={{
                  title: 'Publish Event',
                  isLoading: createEventMutation.isPending,
                  disabled: eventTitle.trim().length < 3 || eventDesc.trim().length < 5,
                  onPress: () => createEventMutation.mutate(),
                }}
              />
            }
          >
            <AppTextInput label="Title *" value={eventTitle} onChangeText={setEventTitle} placeholder="Saturday Long Run" />
            <AppTextInput
              label="Description *"
              value={eventDesc}
              onChangeText={setEventDesc}
              multiline
              minHeight={80}
              placeholder="Pace groups, meeting point..."
            />
            <AppTextInput label="Location" value={eventLocation} onChangeText={setEventLocation} placeholder="Lac 1 Corniche" />
            <AppTextInput
              label="Distance (km)"
              value={eventDistanceKm}
              onChangeText={setEventDistanceKm}
              keyboardType="numeric"
              placeholder="10"
            />
            <AppTextInput
              label="Starts In (hours)"
              value={eventHoursFromNow}
              onChangeText={setEventHoursFromNow}
              keyboardType="numeric"
              placeholder="24"
            />
          </FormScreen>
        </KeyboardProvider>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  center: { justifyContent: 'center', alignItems: 'center' },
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
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '800', color: theme.colors.text, marginHorizontal: 8 },
  heroWrap: { paddingHorizontal: 16 },
  coverImg: { width: '100%', height: 140, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  coverFallback: {
    width: '100%',
    height: 90,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    backgroundColor: theme.colors.primary + '25',
  },
  clubSummaryCard: {
    backgroundColor: theme.colors.surface,
    padding: 14,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  clubAvatar: { width: 54, height: 54, borderRadius: 14 },
  clubAvatarFallback: {
    backgroundColor: theme.colors.primary + '20',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroName: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  heroMeta: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },
  heroDesc: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 10, lineHeight: 18 },
  restrictedBox: {
    margin: 16,
    padding: 28,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    gap: 8,
  },
  restrictedTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  restrictedSub: { fontSize: 13, color: theme.colors.textMuted, textAlign: 'center', lineHeight: 19 },
  tabsRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 16,
    marginTop: 14,
  },
  subTab: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  subTabActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  subTabText: { fontSize: 12, fontWeight: '700', color: theme.colors.textMuted },
  subTabTextActive: { color: '#fff' },
  tabBody: { padding: 16, gap: 10 },
  composerBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  composerActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  announceToggle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  announceText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  postBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  postBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  postCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  announcementCard: { borderColor: theme.colors.primary + '55', backgroundColor: theme.colors.primary + '12' },
  postHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  postAuthor: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  announceBadge: { backgroundColor: theme.colors.primary, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  announceBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  postContent: { fontSize: 14, color: theme.colors.textSecondary, lineHeight: 20 },
  createEventBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    borderRadius: 12,
  },
  createEventText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  eventCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  eventTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  eventMeta: { fontSize: 12, color: theme.colors.textMuted, marginTop: 4 },
  rankCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  rankNum: { fontSize: 16, fontWeight: '900', color: theme.colors.primary, width: 32 },
  rankName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  rankMeta: { fontSize: 12, color: theme.colors.textMuted },
  rankPoints: { fontSize: 14, fontWeight: '800', color: theme.colors.primary },
  adminActionTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  adminActionText: { color: theme.colors.text, fontWeight: '700', fontSize: 14 },
  adminPanel: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 10,
  },
  panelTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  approveBtn: { backgroundColor: theme.colors.success, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  rejectBtn: { backgroundColor: '#EF4444', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  roleBtn: { backgroundColor: '#0EA5E9', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  smallBtnText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  emptyTabText: { color: theme.colors.textMuted, fontSize: 13, textAlign: 'center', paddingVertical: 16 },
});
