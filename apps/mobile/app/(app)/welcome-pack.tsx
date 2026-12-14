import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { theme } from '../../src/theme';
import { api } from '../../src/services/api';
import { eventService } from '../../src/services/event.service';
import { clubService } from '../../src/services/club.service';
import { chatService } from '../../src/services/chat.service';
import { StickyActionBar, ListSkeleton } from '../../src/components/common';
import { useLocationStore } from '../../src/stores/location.store';

export default function WelcomePackScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { city } = useLocationStore();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['welcome-suggestions', city],
    queryFn: async () => {
      const res = await api.get('/users/me/welcome-suggestions', {
        params: city ? { city } : undefined,
      });
      return res.data.data as {
        city: string | null;
        partners: any[];
        events: any[];
        clubs: any[];
      };
    },
  });

  const joinEventMutation = useMutation({
    mutationFn: (eventId: string) => eventService.joinEvent(eventId),
    onSuccess: (res) => {
      refetch();
      qc.invalidateQueries({ queryKey: ['events'] });
      Alert.alert(
        res.waitlisted ? 'Added to Waitlist' : 'Joined!',
        res.waitlisted ? 'This run was full so you are on the waitlist.' : 'You are registered!'
      );
    },
  });

  const joinClubMutation = useMutation({
    mutationFn: (clubId: string) => clubService.joinClub(clubId),
    onSuccess: () => {
      refetch();
      qc.invalidateQueries({ queryKey: ['clubs'] });
    },
  });

  const messagePartner = async (authorId: string) => {
    try {
      const conv = await chatService.getOrCreateDirect(authorId);
      router.push(`/(app)/chat/${conv.id}` as any);
    } catch {
      Alert.alert('Error', 'Could not start chat.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.kicker}>READY IN 60 SECONDS</Text>
        <Text style={styles.title}>
          Your {data?.city ? `${data.city} ` : ''}Community Starter Pack
        </Text>
        <Text style={styles.subtitle}>
          Meet nearby partners, jump into upcoming sessions, and connect with your sport communities.
        </Text>

        {isLoading ? (
          <ListSkeleton count={4} />
        ) : (
          <>
            {/* ── Suggested Partners (up to 3) ── */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Suggested Partners</Text>
              {data?.partners?.length ? (
                data.partners.map((p) => (
                  <View key={p.id} style={styles.card}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{p.title}</Text>
                      <Text style={styles.cardMeta}>
                        {p.author?.name} · {p.sport?.label} · {p.matchScore}% match
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.pillBtn}
                      onPress={() => messagePartner(p.authorId)}
                    >
                      <Text style={styles.pillBtnText}>Message</Text>
                    </TouchableOpacity>
                  </View>
                ))
              ) : (
                <TouchableOpacity
                  style={styles.emptyCard}
                  onPress={() => router.push('/(app)/partners/create' as any)}
                >
                  <Ionicons name="people-outline" size={20} color={theme.colors.primary} />
                  <Text style={styles.emptyText}>Post your first partner request</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* ── Upcoming Events (up to 3) ── */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Events Nearby</Text>
              {data?.events?.length ? (
                data.events.map((ev) => (
                  <View key={ev.id} style={styles.card}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{ev.title}</Text>
                      <Text style={styles.cardMeta}>
                        {format(new Date(ev.startAt), 'EEE d MMM · HH:mm')} · {ev.sport?.label}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.pillBtn}
                      onPress={() => joinEventMutation.mutate(ev.id)}
                    >
                      <Text style={styles.pillBtnText}>Join</Text>
                    </TouchableOpacity>
                  </View>
                ))
              ) : (
                <TouchableOpacity
                  style={[styles.emptyCard, styles.highlightCard]}
                  onPress={() =>
                    router.push({
                      pathname: '/(app)/event/create',
                      params: { templateTitle: `Weekend Group Run · ${data?.city || 'City'}` },
                    } as any)
                  }
                >
                  <Ionicons name="add-circle" size={22} color={theme.colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.emptyTitle}>Be the first: create an event</Text>
                    <Text style={styles.emptySub}>
                      Start a pre-filled Saturday morning community session in {data?.city || 'your city'}.
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
            </View>

            {/* ── Recommended Clubs (up to 2) ── */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Clubs & Communities</Text>
              {data?.clubs?.length ? (
                data.clubs.map((c) => (
                  <View key={c.id} style={styles.card}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{c.name}</Text>
                      <Text style={styles.cardMeta}>
                        {c.sport?.label} · {c.memberCount} members
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.pillBtn, c.isMember && styles.pillBtnJoined]}
                      disabled={c.isMember}
                      onPress={() => joinClubMutation.mutate(c.id)}
                    >
                      <Text style={styles.pillBtnText}>{c.isMember ? 'Joined' : 'Join'}</Text>
                    </TouchableOpacity>
                  </View>
                ))
              ) : null}
            </View>
          </>
        )}
      </ScrollView>

      <StickyActionBar
        primaryButton={{
          label: 'Explore SportUp →',
          onPress: () => router.replace('/(app)/(tabs)/home'),
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scroll: { padding: 20, gap: 18, paddingBottom: 30 },
  kicker: { color: theme.colors.primary, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: theme.colors.text, fontSize: 24, fontWeight: '800' },
  subtitle: { color: theme.colors.textMuted, fontSize: 13, lineHeight: 19 },
  section: { gap: 10 },
  sectionTitle: { color: theme.colors.textSecondary, fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
  },
  cardTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  cardMeta: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  pillBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  pillBtnJoined: { backgroundColor: 'rgba(34,197,94,0.22)' },
  pillBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  emptyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  highlightCard: {
    backgroundColor: 'rgba(255,107,53,0.1)',
    borderColor: 'rgba(255,107,53,0.35)',
  },
  emptyTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  emptySub: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  emptyText: { color: theme.colors.textSecondary, fontSize: 13, fontWeight: '600' },
});
