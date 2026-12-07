import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { ClubPrivacy } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { useAuthStore } from '../../../src/stores/auth.store';
import { clubService } from '../../../src/services/club.service';
import { sportService } from '../../../src/services/sport.service';
import { AppTextInput, FormScreen, StickyActionBar } from '../../../src/components/common';

const PRIVACY_OPTIONS: { value: ClubPrivacy; label: string; hint: string }[] = [
  { value: ClubPrivacy.OPEN, label: 'Open', hint: 'Anyone can join immediately' },
  { value: ClubPrivacy.APPROVAL, label: 'Approval', hint: 'Admins approve join requests' },
  { value: ClubPrivacy.INVITE_ONLY, label: 'Invite Only', hint: 'Members invited by admins' },
];

export default function CreateOrRequestClubScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sportId, setSportId] = useState<string>('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [privacy, setPrivacy] = useState<ClubPrivacy>(ClubPrivacy.OPEN);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');

  const { data: sports = [] } = useQuery({
    queryKey: ['sports'],
    queryFn: () => sportService.getSports(),
  });

  const { data: myRequests = [], refetch: refetchMyRequests } = useQuery({
    queryKey: ['clubs', 'my-requests'],
    queryFn: () => clubService.getMyClubRequests(),
    enabled: !isSuperAdmin,
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        description: description.trim() || undefined,
        sportId: sportId || undefined,
        city: city.trim() || undefined,
        region: region.trim() || undefined,
        privacy,
        avatarUrl: avatarUrl.trim() || undefined,
        coverUrl: coverUrl.trim() || undefined,
      };
      if (isSuperAdmin) {
        return clubService.createClub(payload);
      }
      return clubService.requestClub(payload);
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['clubs'] });
      if (isSuperAdmin) {
        Alert.alert('Club Created', `"${name.trim()}" is now live.`, [
          { text: 'View Club', onPress: () => router.replace(`/(app)/club/${res.data?.id || ''}` as any) },
        ]);
      } else {
        setName('');
        setDescription('');
        setCity('');
        setRegion('');
        refetchMyRequests();
        Alert.alert(
          'Request Submitted',
          'Your club request was sent to app administrators for approval.'
        );
      }
    },
    onError: (err: any) => {
      Alert.alert('Error', err?.response?.data?.message || 'Unable to submit club form');
    },
  });

  return (
    <FormScreen
      header={
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {isSuperAdmin ? 'Create Club' : 'Request a Club'}
          </Text>
          <View style={{ width: 38 }} />
        </View>
      }
      footer={
        <StickyActionBar
          secondaryButton={{
            title: 'Cancel',
            variant: 'outline',
            onPress: () => router.back(),
          }}
          primaryButton={{
            title: isSuperAdmin ? 'Create Club' : 'Submit Request',
            isLoading: submitMutation.isPending,
            disabled: name.trim().length < 3 || submitMutation.isPending,
            onPress: () => submitMutation.mutate(),
          }}
        />
      }
    >
      <View style={styles.policyNotice}>
        <Ionicons name="information-circle-outline" size={18} color={theme.colors.primary} />
        <Text style={styles.policyText}>
          {isSuperAdmin
            ? 'As SUPER_ADMIN, this club will be created immediately and you will be its Owner.'
            : 'Club creation is moderated by admins. Submit details below and we will notify you once approved.'}
        </Text>
      </View>

      <AppTextInput
        label="Club Name *"
        placeholder="e.g. Carthage Trail Striders"
        value={name}
        onChangeText={setName}
      />

      <AppTextInput
        label="Description"
        placeholder="Tell members about schedule, pace, and focus..."
        value={description}
        onChangeText={setDescription}
        multiline
        minHeight={88}
        maxHeight={160}
      />

      <Text style={styles.sectionLabel}>Sport</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        {sports.map((s) => (
          <TouchableOpacity
            key={s.id}
            style={[styles.chip, sportId === s.id && styles.chipActive]}
            onPress={() => setSportId(sportId === s.id ? '' : s.id)}
          >
            <Text style={[styles.chipText, sportId === s.id && styles.chipTextActive]}>
              {s.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.row2}>
        <View style={{ flex: 1 }}>
          <AppTextInput label="City" placeholder="Tunis" value={city} onChangeText={setCity} />
        </View>
        <View style={{ flex: 1 }}>
          <AppTextInput
            label="Governorate / Region"
            placeholder="Ariana"
            value={region}
            onChangeText={setRegion}
          />
        </View>
      </View>

      <Text style={styles.sectionLabel}>Privacy Mode</Text>
      <View style={styles.privacyList}>
        {PRIVACY_OPTIONS.map((opt) => (
          <TouchableOpacity
            key={opt.value}
            style={[styles.privacyCard, privacy === opt.value && styles.privacyCardActive]}
            onPress={() => setPrivacy(opt.value)}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.privacyTitle}>{opt.label}</Text>
              <Text style={styles.privacyHint}>{opt.hint}</Text>
            </View>
            <Ionicons
              name={privacy === opt.value ? 'radio-button-on' : 'radio-button-off'}
              size={20}
              color={privacy === opt.value ? theme.colors.primary : theme.colors.textMuted}
            />
          </TouchableOpacity>
        ))}
      </View>

      <AppTextInput
        label="Avatar Image URL (optional)"
        placeholder="https://..."
        value={avatarUrl}
        onChangeText={setAvatarUrl}
        autoCapitalize="none"
        keyboardType="url"
      />

      <AppTextInput
        label="Cover Banner URL (optional)"
        placeholder="https://..."
        value={coverUrl}
        onChangeText={setCoverUrl}
        autoCapitalize="none"
        keyboardType="url"
      />

      {!isSuperAdmin && myRequests.length > 0 && (
        <View style={styles.requestsSection}>
          <Text style={styles.sectionLabel}>Your Submitted Requests</Text>
          {myRequests.map((req: any) => (
            <View key={req.id} style={styles.requestCard}>
              <View style={styles.requestTop}>
                <Text style={styles.requestName}>{req.name}</Text>
                <Text style={[styles.requestStatus, req.status === 'APPROVED' && { color: theme.colors.success }, req.status === 'REJECTED' && { color: '#EF4444' }]}>
                  {req.status}
                </Text>
              </View>
              {req.reviewNote ? <Text style={styles.requestNote}>Note: {req.reviewNote}</Text> : null}
            </View>
          ))}
        </View>
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 19, fontWeight: '800', color: theme.colors.text },
  policyNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.primary + '15',
    borderWidth: 1,
    borderColor: theme.colors.primary + '35',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  policyText: { flex: 1, color: theme.colors.textSecondary, fontSize: 12, lineHeight: 17 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.textSecondary,
    marginBottom: 8,
    marginTop: 4,
  },
  chipsRow: { gap: 8, marginBottom: 14 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  row2: { flexDirection: 'row', gap: 10 },
  privacyList: { gap: 8, marginBottom: 16 },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    padding: 12,
  },
  privacyCardActive: { borderColor: theme.colors.primary },
  privacyTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  privacyHint: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },
  requestsSection: { marginTop: 12, gap: 8 },
  requestCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  requestTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  requestName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  requestStatus: { fontSize: 12, fontWeight: '800', color: '#F59E0B' },
  requestNote: { fontSize: 12, color: theme.colors.textMuted, marginTop: 4 },
});
