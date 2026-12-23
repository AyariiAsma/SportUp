import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { ClubPrivacy, ClubType } from '@sportup/shared';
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
  const params = useLocalSearchParams<{ defaultSportId?: string; defaultCity?: string }>();
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sportId, setSportId] = useState<string>(params.defaultSportId || '');
  const [city, setCity] = useState(params.defaultCity || user?.city || '');
  const [region, setRegion] = useState('');
  const [privacy, setPrivacy] = useState<ClubPrivacy>(ClubPrivacy.OPEN);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');

  const { data: sports = [] } = useQuery({
    queryKey: ['sports'],
    queryFn: () => sportService.getSports(),
  });

  const { data: policyData } = useQuery({
    queryKey: ['clubs', 'policy-check'],
    queryFn: () => clubService.exploreClubs({ limit: 1 }),
  });
  const policy = policyData?.clubCreationPolicy ?? 'LOCAL_CLUBS_OPEN';
  const canCreateDirectly = isSuperAdmin || policy === 'LOCAL_CLUBS_OPEN';

  const { data: suggestion } = useQuery({
    queryKey: ['clubs', 'suggest', sportId, city.trim()],
    queryFn: () => clubService.suggestLocalClub(sportId, city.trim()),
    enabled: Boolean(sportId && city.trim().length >= 2),
  });

  const { data: myRequests = [], refetch: refetchMyRequests } = useQuery({
    queryKey: ['clubs', 'my-requests'],
    queryFn: () => clubService.getMyClubRequests(),
    enabled: !canCreateDirectly,
  });

  useEffect(() => {
    if (suggestion && !suggestion.exists && !name.trim()) {
      setName(suggestion.suggestedName);
    }
  }, [suggestion?.suggestedName, suggestion?.exists]);

  const submitMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        type: ClubType.LOCAL_CLUB,
        name: name.trim(),
        description: description.trim() || undefined,
        sportId: sportId || undefined,
        city: city.trim() || undefined,
        region: region.trim() || undefined,
        privacy,
        avatarUrl: avatarUrl.trim() || undefined,
        coverUrl: coverUrl.trim() || undefined,
      };
      if (canCreateDirectly) {
        return clubService.createClub(payload);
      }
      return clubService.requestClub(payload);
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['clubs'] });
      qc.invalidateQueries({ queryKey: ['clubs', 'my-requests'] });
      const requiresApproval = Boolean(res?.requiresApproval) || !canCreateDirectly;
      if (!requiresApproval && res?.data?.id) {
        Alert.alert('Club Created', `"${name.trim()}" is now live.`, [
          { text: 'View Club', onPress: () => router.replace(`/(app)/club/${res.data.id}` as any) },
        ]);
      } else {
        setName('');
        setDescription('');
        setCity('');
        setRegion('');
        refetchMyRequests();
        Alert.alert(
          'Pending Approval',
          'Your club request was sent to app administrators for approval. You can track it in My clubs.',
          [{ text: 'OK', onPress: () => router.replace('/(app)/club' as any) }]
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
            {canCreateDirectly ? 'Create Local Club' : 'Request a Club'}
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
            title: canCreateDirectly ? 'Create Club' : 'Submit Request',
            isLoading: submitMutation.isPending,
            disabled:
              name.trim().length < 3 ||
              (canCreateDirectly && !isSuperAdmin && (!sportId || !city.trim())) ||
              submitMutation.isPending,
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
            : canCreateDirectly
              ? 'Create a local club for your sport & city (limit 3 local clubs per user). You become the Club Admin.'
              : 'Club creation is moderated by admins. Submit details below and we will notify you once approved.'}
        </Text>
      </View>

      {suggestion && !suggestion.exists && (
        <TouchableOpacity
          style={styles.suggestBanner}
          onPress={() => setName(suggestion.suggestedName)}
          activeOpacity={0.85}
        >
          <Ionicons name="sparkles" size={16} color={theme.colors.primary} />
          <Text style={styles.suggestText}>
            Be the first in {suggestion.city}! Tap to use "{suggestion.suggestedName}"
          </Text>
        </TouchableOpacity>
      )}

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
  suggestBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,107,53,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,53,0.3)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  suggestText: { flex: 1, color: theme.colors.text, fontSize: 12, fontWeight: '600' },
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
