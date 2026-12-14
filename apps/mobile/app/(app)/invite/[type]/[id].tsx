import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { InviteTargetType } from '@sportup/shared';
import { theme } from '../../../../src/theme';
import { growthService } from '../../../../src/services/growth.service';
import { clubService } from '../../../../src/services/club.service';
import { eventService } from '../../../../src/services/event.service';
import { chatService } from '../../../../src/services/chat.service';
import { StickyActionBar } from '../../../../src/components/common';

export default function InviteDeepLinkScreen() {
  const { type, id } = useLocalSearchParams<{ type: string; id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const validType = (type === 'club' || type === 'event' || type === 'run'
    ? type
    : 'event') as InviteTargetType;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['invite-preview', validType, id],
    queryFn: () => growthService.getInvitePreview(validType, id!),
    enabled: Boolean(id),
  });

  const acceptMutation = useMutation({
    mutationFn: async () => {
      if (!data) return;
      if (data.type === 'club') {
        await clubService.joinClub(data.target.id);
        qc.invalidateQueries({ queryKey: ['clubs'] });
        qc.invalidateQueries({ queryKey: ['club', data.target.id] });
        router.replace(`/(app)/club/${data.target.id}` as any);
      } else if (data.type === 'event') {
        await eventService.joinEvent(data.target.id);
        qc.invalidateQueries({ queryKey: ['events'] });
        qc.invalidateQueries({ queryKey: ['event', data.target.id] });
        router.replace(`/(app)/event/${data.target.id}` as any);
      } else {
        setBusy(true);
        const conv = await chatService.getOrCreateDirect(data.target.id);
        router.replace(`/(app)/chat/${conv.id}` as any);
      }
    },
    onError: (err: any) => {
      setBusy(false);
      Alert.alert('Invite Error', err?.response?.data?.message || 'Could not accept invite');
    },
  });

  const handleShareForward = async () => {
    if (!data) return;
    await Share.share({
      message: data.links.shareMessage,
      url: data.links.deepLink,
    });
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={styles.loadingText}>Loading invitation…</Text>
      </SafeAreaView>
    );
  }

  if (isError || !data) {
    return (
      <SafeAreaView style={styles.centered}>
        <Ionicons name="link-outline" size={52} color={theme.colors.textMuted} />
        <Text style={styles.errorTitle}>Invite Unavailable</Text>
        <Text style={styles.errorSub}>This invite link may have expired or been removed.</Text>
        <TouchableOpacity style={styles.retryBtn} onPress={() => refetch()}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.backLink} onPress={() => router.replace('/(app)/(tabs)/home' as any)}>
          <Text style={styles.backLinkText}>Go Home</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const target = data.target;
  const heading =
    data.type === 'club'
      ? 'Join My Club'
      : data.type === 'event'
      ? 'Join This Event'
      : 'Run With Me';
  const iconName =
    data.type === 'club'
      ? 'shield-half-outline'
      : data.type === 'event'
      ? 'calendar-outline'
      : 'walk-outline';
  const title = data.type === 'event' ? target.title : target.name;
  const subtext =
    data.type === 'club'
      ? `${target.city || 'Community'} · ${target.memberCount} members · ${target.privacy}`
      : data.type === 'event'
      ? `${target.locationName || 'Meetup'} · ${target._count?.participants ?? 0} going`
      : `@${target.username}${target.city ? ` · ${target.city}` : ''}`;

  const primaryTitle =
    data.type === 'club'
      ? target.privacy === 'APPROVAL'
        ? 'Request to Join Club'
        : 'Join Club'
      : data.type === 'event'
      ? 'Join Event'
      : 'Message to Run Together';

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="close" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>SportUp Invite</Text>
        <TouchableOpacity onPress={handleShareForward} style={styles.iconBtn}>
          <Ionicons name="share-outline" size={22} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name={iconName as any} size={36} color={theme.colors.primary} />
          </View>
          <Text style={styles.inviteTag}>{heading.toUpperCase()}</Text>
          <Text style={styles.targetTitle}>{title}</Text>
          <Text style={styles.targetSub}>{subtext}</Text>
          {Boolean(target.description) && (
            <Text style={styles.targetDesc} numberOfLines={4}>
              {target.description}
            </Text>
          )}
          <View style={styles.linkBox}>
            <Text style={styles.linkLabel}>Deep link</Text>
            <Text style={styles.linkVal} numberOfLines={1}>
              {data.links.deepLink}
            </Text>
          </View>
        </View>
      </View>

      <StickyActionBar
        secondaryButton={{
          title:
            data.type === 'club'
              ? 'View Club'
              : data.type === 'event'
              ? 'View Event'
              : 'View Profile',
          variant: 'outline',
          onPress: () => {
            if (data.type === 'club') router.replace(`/(app)/club/${target.id}` as any);
            else if (data.type === 'event') router.replace(`/(app)/event/${target.id}` as any);
            else router.replace(`/(app)/user/${target.id}` as any);
          },
        }}
        primaryButton={{
          title: primaryTitle,
          isLoading: acceptMutation.isPending || busy,
          disabled: acceptMutation.isPending || busy,
          onPress: () => acceptMutation.mutate(),
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  centered: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 10,
  },
  loadingText: { color: theme.colors.textMuted, marginTop: 8 },
  errorTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '800' },
  errorSub: { color: theme.colors.textMuted, fontSize: 13, textAlign: 'center' },
  retryBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
    marginTop: 6,
  },
  retryText: { color: '#fff', fontWeight: '700' },
  backLink: { marginTop: 8, padding: 8 },
  backLinkText: { color: theme.colors.textSecondary, fontWeight: '600' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  iconBtn: { width: 38, height: 38, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '800' },
  body: { flex: 1, justifyContent: 'center', padding: 20 },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 90, 54, 0.25)',
    gap: 10,
  },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(255, 90, 54, 0.14)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  inviteTag: {
    color: theme.colors.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  targetTitle: { color: theme.colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  targetSub: { color: theme.colors.textSecondary, fontSize: 13, textAlign: 'center' },
  targetDesc: {
    color: theme.colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 4,
  },
  linkBox: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 12,
    padding: 10,
    marginTop: 8,
  },
  linkLabel: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  linkVal: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 },
});
