import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Image,
} from 'react-native';
import { KeyboardAvoidingView, KeyboardToolbar } from 'react-native-keyboard-controller';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { AppTextInput } from '../../../src/components/common';
import { userSearchService } from '../../../src/services/user.service';
import { chatService } from '../../../src/services/chat.service';
import { resolveMediaUrl } from '../../../src/services/post.service';
import { useAuthStore } from '../../../src/stores/auth.store';

export default function NewDirectChatScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuthStore();
  const [query, setQuery] = useState('');

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['user-search-dm', query],
    queryFn: () => userSearchService.searchUsers(query),
    enabled: query.trim().length >= 1,
  });

  const startDirectMutation = useMutation({
    mutationFn: (targetUserId: string) => chatService.getOrCreateDirect(targetUserId),
    onSuccess: (conv) => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      router.replace(`/(app)/chat/${conv.id}` as any);
    },
    onError: (err: any) => {
      Alert.alert('Cannot Start Chat', err?.response?.data?.message || 'Unable to message this user');
    },
  });

  const filteredUsers = users.filter((u) => u.id !== currentUser?.id);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New Message</Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
      >
        <View style={styles.body}>
          <AppTextInput
            label="Find an Athlete"
            placeholder="Search by name or @username..."
            value={query}
            onChangeText={setQuery}
            autoFocus
            returnKeyType="search"
            leftIcon={<Ionicons name="search-outline" size={18} color="#94A3B8" />}
          />

          {isLoading ? (
            <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 24 }} />
          ) : (
            <FlatList
              data={filteredUsers}
              keyExtractor={(u) => u.id}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 24 }}
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Ionicons name="person-add-outline" size={40} color={theme.colors.textMuted} />
                  <Text style={styles.emptyText}>
                    {query.trim().length === 0
                      ? 'Type a name or username to start a private conversation.'
                      : 'No matching athletes found.'}
                  </Text>
                </View>
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.userRow}
                  disabled={startDirectMutation.isPending}
                  onPress={() => startDirectMutation.mutate(item.id)}
                >
                  <View style={styles.avatar}>
                    {item.avatar ? (
                      <Image source={{ uri: resolveMediaUrl(item.avatar) }} style={styles.avatarImg} />
                    ) : (
                      <Text style={styles.avatarLetter}>{item.name.charAt(0).toUpperCase()}</Text>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.userName}>{item.name}</Text>
                    <Text style={styles.userHandle}>@{item.username}</Text>
                  </View>
                  <View style={styles.msgPill}>
                    <Ionicons name="chatbubble-outline" size={14} color="#fff" />
                    <Text style={styles.msgPillText}>Message</Text>
                  </View>
                </TouchableOpacity>
              )}
            />
          )}
        </View>
      </KeyboardAvoidingView>
      <KeyboardToolbar doneText="Done" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '700' },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 4 },
  emptyWrap: { alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10 },
  emptyText: { color: theme.colors.textMuted, fontSize: 13, textAlign: 'center' },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    marginBottom: 8,
    gap: 12,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: 42, height: 42 },
  avatarLetter: { color: '#fff', fontSize: 16, fontWeight: '700' },
  userName: { color: theme.colors.text, fontSize: 15, fontWeight: '700' },
  userHandle: { color: theme.colors.textMuted, fontSize: 12 },
  msgPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9999,
  },
  msgPillText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
