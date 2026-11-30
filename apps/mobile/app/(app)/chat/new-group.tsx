import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  FlatList,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { TextInput } from '../../../src/components/common/TextInput';
import { Button } from '../../../src/components/common/Button';
import { userSearchService } from '../../../src/services/user.service';
import { chatService } from '../../../src/services/chat.service';

export default function NewGroupChatScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const { data: users = [] } = useQuery({
    queryKey: ['user-search', query],
    queryFn: () => userSearchService.searchUsers(query),
    enabled: query.trim().length >= 2,
  });

  const createMutation = useMutation({
    mutationFn: () => chatService.createGroup(title.trim(), selectedIds),
    onSuccess: (conv) => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      router.replace(`/(app)/chat/${conv.id}` as any);
    },
    onError: (err: any) => {
      Alert.alert('Error', err?.response?.data?.message || 'Could not create group');
    },
  });

  const toggleUser = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New Group Chat</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.body}>
        <TextInput
          label="Group Name"
          placeholder="e.g. Sunday Morning Runners"
          value={title}
          onChangeText={setTitle}
        />
        <TextInput
          label="Search Members"
          placeholder="Type a name or username..."
          value={query}
          onChangeText={setQuery}
        />

        <Text style={styles.selectedCount}>{selectedIds.length} member(s) selected</Text>

        <FlatList
          data={users}
          keyExtractor={(u) => u.id}
          renderItem={({ item }) => {
            const active = selectedIds.includes(item.id);
            return (
              <TouchableOpacity style={styles.userRow} onPress={() => toggleUser(item.id)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.userName}>{item.name}</Text>
                  <Text style={styles.userHandle}>@{item.username}</Text>
                </View>
                <Ionicons
                  name={active ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={active ? theme.colors.primary : theme.colors.textMuted}
                />
              </TouchableOpacity>
            );
          }}
        />

        <Button
          title={createMutation.isPending ? 'Creating...' : 'Create Group'}
          disabled={title.trim().length < 2 || selectedIds.length === 0 || createMutation.isPending}
          onPress={() => createMutation.mutate()}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.colors.surface, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '700' },
  body: { flex: 1, padding: 16, gap: 10 },
  selectedCount: { color: theme.colors.primary, fontSize: 12, fontWeight: '700' },
  userRow: { flexDirection: 'row', alignItems: 'center', padding: 12, backgroundColor: theme.colors.surface, borderRadius: 12, marginBottom: 8 },
  userName: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  userHandle: { color: theme.colors.textMuted, fontSize: 12 },
});
