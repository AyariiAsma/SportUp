import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import {
  KeyboardAvoidingView,
  KeyboardAwareScrollView,
  KeyboardToolbar,
} from 'react-native-keyboard-controller';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { partnerService } from '../../../src/services/partner.service';
import { chatService } from '../../../src/services/chat.service';
import { useAuthStore } from '../../../src/stores/auth.store';
import { Button } from '../../../src/components/common/Button';
import { AppTextInput } from '../../../src/components/common/AppTextInput';

export default function PartnerRequestDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [joinMessage, setJoinMessage] = useState('');

  const { data: item, isLoading, error, refetch } = useQuery({
    queryKey: ['partner', id],
    queryFn: () => partnerService.getById(id),
    enabled: !!id,
  });

  const joinMutation = useMutation({
    mutationFn: () => partnerService.join(id, joinMessage.trim() || undefined),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['partner', id] });
      Alert.alert("You're in!", 'Your request has been sent to the host.');
    },
    onError: (err: any) => {
      Alert.alert('Error', err?.response?.data?.message || 'Could not send request');
    },
  });

  const respondMutation = useMutation({
    mutationFn: ({ requestId, status }: { requestId: string; status: 'ACCEPTED' | 'DECLINED' }) =>
      partnerService.respond(id, requestId, status),
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['partner', id] });
      queryClient.invalidateQueries({ queryKey: ['partners'] });
      if (vars.status === 'ACCEPTED') {
        const convId = (res as any)?.conversationId;
        if (convId) {
          Alert.alert('Accepted!', 'Opening direct chat with your partner.', [
            { text: 'Open Chat', onPress: () => router.push(`/(app)/chat/${convId}` as any) },
            { text: 'Later', style: 'cancel' },
          ]);
        } else {
          Alert.alert('Accepted!', 'Partner confirmed.');
        }
      }
    },
    onError: () => Alert.alert('Error', 'Could not update request'),
  });

  if (isLoading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  if (error || !item) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.errorText}>Partner request not found.</Text>
        <Button title="Retry" variant="outline" onPress={() => refetch()} />
      </SafeAreaView>
    );
  }

  const isAuthor = user?.id === item.authorId;
  const metaEntries = Object.entries(item.metadata ?? {}).filter(
    ([, v]) => v !== undefined && v !== null && v !== ''
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Partner Request</Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
      >
        <KeyboardAwareScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          bottomOffset={28}
          extraKeyboardSpace={24}
        >
        <View style={styles.badgeRow}>
          <View style={[styles.badge, { borderColor: item.sport.color }]}>
            <Text style={{ color: item.sport.color, fontWeight: '700', fontSize: 12 }}>
              {item.sport.label}
            </Text>
          </View>
          <View style={styles.badge}>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{item.level}</Text>
          </View>
          <View style={styles.badge}>
            <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>
              {item.status} • {item.acceptedCount}/{item.maxPartners}
            </Text>
          </View>
        </View>

        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.author}>Hosted by {item.author.name} (@{item.author.username})</Text>

        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Ionicons name="calendar-outline" size={16} color={theme.colors.primary} />
            <Text style={styles.infoText}>{format(new Date(item.scheduledAt), 'EEEE, MMM d • h:mm a')}</Text>
          </View>
          <View style={styles.infoRow}>
            <Ionicons name="location-outline" size={16} color={theme.colors.secondary} />
            <Text style={styles.infoText}>{item.locationName}</Text>
          </View>
        </View>

        {metaEntries.length > 0 && (
          <View style={styles.metaGrid}>
            {metaEntries.map(([k, v]) => (
              <View key={k} style={styles.metaChip}>
                <Text style={styles.metaKey}>{k}</Text>
                <Text style={styles.metaVal}>{String(v)}</Text>
              </View>
            ))}
          </View>
        )}

        {item.description ? <Text style={styles.desc}>{item.description}</Text> : null}

        {/* Visitor: "I'm in" */}
        {!isAuthor && (
          <View style={styles.actionBox}>
            {item.myJoinRequest ? (
              <View style={{ gap: 10 }}>
                <View style={styles.statusBanner}>
                  <Text style={styles.statusBannerText}>
                    Your status: {item.myJoinRequest.status}
                  </Text>
                </View>
                {item.myJoinRequest.status === 'ACCEPTED' && (
                  <Button
                    title="💬 Message Host"
                    onPress={async () => {
                      try {
                        const conv = await chatService.getOrCreateDirect(item.authorId);
                        router.push(`/(app)/chat/${conv.id}` as any);
                      } catch (err: any) {
                        Alert.alert('Error', err?.response?.data?.message || 'Cannot open chat');
                      }
                    }}
                  />
                )}
              </View>
            ) : item.status === 'OPEN' ? (
              <>
                <AppTextInput
                  label="Message to host (optional)"
                  placeholder="Hey! I run around 5:30/km too..."
                  value={joinMessage}
                  onChangeText={setJoinMessage}
                />
                <Button
                  title={joinMutation.isPending ? 'Sending...' : "I'm in!"}
                  onPress={() => joinMutation.mutate()}
                  disabled={joinMutation.isPending}
                />
              </>
            ) : (
              <Text style={styles.errorText}>This session is {item.status.toLowerCase()}.</Text>
            )}
          </View>
        )}

        {/* Author: Incoming Requests */}
        {isAuthor && (
          <View style={styles.requestsSection}>
            <Text style={styles.sectionTitle}>
              Interested Athletes ({item.joinRequests?.length ?? 0})
            </Text>
            {(item.joinRequests ?? []).length === 0 ? (
              <Text style={styles.emptyText}>No requests yet.</Text>
            ) : (
              (item.joinRequests ?? []).map((req) => (
                <View key={req.id} style={styles.reqCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reqName}>{req.requester.name}</Text>
                    <Text style={styles.reqUser}>@{req.requester.username} • {req.status}</Text>
                    {req.message ? <Text style={styles.reqMsg}>{req.message}</Text> : null}
                  </View>
                  {req.status === 'PENDING' && (
                    <View style={styles.reqBtns}>
                      <TouchableOpacity
                        style={styles.acceptBtn}
                        onPress={() => respondMutation.mutate({ requestId: req.id, status: 'ACCEPTED' })}
                      >
                        <Ionicons name="checkmark" size={18} color="#fff" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.declineBtn}
                        onPress={() => respondMutation.mutate({ requestId: req.id, status: 'DECLINED' })}
                      >
                        <Ionicons name="close" size={18} color="#fff" />
                      </TouchableOpacity>
                    </View>
                  )}
                  {req.status === 'ACCEPTED' && (
                    <TouchableOpacity
                      style={[styles.acceptBtn, { backgroundColor: theme.colors.primary, width: 'auto', paddingHorizontal: 12 }]}
                      onPress={async () => {
                        try {
                          const conv = await chatService.getOrCreateDirect(req.requesterId);
                          router.push(`/(app)/chat/${conv.id}` as any);
                        } catch (err: any) {
                          Alert.alert('Error', err?.response?.data?.message || 'Cannot open chat');
                        }
                      }}
                    >
                      <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Message</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))
            )}
          </View>
        )}
      </KeyboardAwareScrollView>
      </KeyboardAvoidingView>
      <KeyboardToolbar doneText="Done" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  center: { flex: 1, backgroundColor: theme.colors.background, alignItems: 'center', justifyContent: 'center', gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.colors.surface, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '700' },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  badgeRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  badge: { borderWidth: 1, borderColor: theme.colors.surfaceElevated, backgroundColor: theme.colors.surface, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  title: { color: theme.colors.text, fontSize: 22, fontWeight: '700' },
  author: { color: theme.colors.textMuted, fontSize: 13 },
  infoCard: { backgroundColor: theme.colors.surface, borderRadius: 14, padding: 14, gap: 10 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  infoText: { color: theme.colors.textSecondary, fontSize: 14 },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metaChip: { backgroundColor: theme.colors.surface, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  metaKey: { color: theme.colors.textMuted, fontSize: 10 },
  metaVal: { color: theme.colors.text, fontSize: 13, fontWeight: '600' },
  desc: { color: theme.colors.textSecondary, fontSize: 14, lineHeight: 20 },
  actionBox: { marginTop: 8, gap: 10 },
  statusBanner: { backgroundColor: theme.colors.surface, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.colors.secondary },
  statusBannerText: { color: theme.colors.secondary, fontWeight: '700', textAlign: 'center' },
  requestsSection: { marginTop: 10, gap: 10 },
  sectionTitle: { color: theme.colors.text, fontSize: 16, fontWeight: '700' },
  emptyText: { color: theme.colors.textMuted, fontSize: 13 },
  errorText: { color: theme.colors.textMuted, fontSize: 14 },
  reqCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.surface, borderRadius: 12, padding: 12, gap: 10 },
  reqName: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  reqUser: { color: theme.colors.textMuted, fontSize: 12 },
  reqMsg: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 4 },
  reqBtns: { flexDirection: 'row', gap: 8 },
  acceptBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.colors.success, alignItems: 'center', justifyContent: 'center' },
  declineBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.colors.error, alignItems: 'center', justifyContent: 'center' },
});
