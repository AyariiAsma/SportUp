import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { chatService, type ConversationItem } from '../../../src/services/chat.service';
import { useAuthStore } from '../../../src/stores/auth.store';
import { Button } from '../../../src/components/common/Button';

export default function ChatListScreen() {
  const router = useRouter();
  const { user } = useAuthStore();

  const { data: conversations = [], isLoading, error, refetch } = useQuery({
    queryKey: ['conversations'],
    queryFn: () => chatService.listConversations(),
    refetchInterval: 10000,
  });

  const getDisplayTitle = (conv: ConversationItem) => {
    if (conv.title) return conv.title;
    const other = conv.members.find((m) => m.userId !== user?.id);
    return other?.user.name || 'Direct Chat';
  };

  const renderItem = ({ item }: { item: ConversationItem }) => {
    const title = getDisplayTitle(item);
    const preview = item.lastMessage
      ? `${item.lastMessage.sender.name.split(' ')[0]}: ${
          item.lastMessage.text || (item.lastMessage.imageUrl ? 'Photo' : 'Shared item')
        }`
      : 'No messages yet';

    return (
      <TouchableOpacity
        style={styles.row}
        onPress={() => router.push(`/(app)/chat/${item.id}` as any)}
        activeOpacity={0.85}
      >
        <View style={styles.avatar}>
          <Ionicons
            name={
              item.type === 'EVENT'
                ? 'calendar'
                : item.type === 'GROUP'
                ? 'people'
                : 'person'
            }
            size={20}
            color="#fff"
          />
        </View>

        <View style={{ flex: 1 }}>
          <View style={styles.rowTop}>
            <Text style={styles.name} numberOfLines={1}>
              {title}
            </Text>
            {item.muted && (
              <Ionicons name="volume-mute" size={14} color={theme.colors.textMuted} />
            )}
            <Text style={styles.time}>
              {formatDistanceToNow(new Date(item.updatedAt), { addSuffix: false })}
            </Text>
          </View>
          <View style={styles.rowBottom}>
            <Text style={styles.preview} numberOfLines={1}>
              {preview}
            </Text>
            {item.unreadCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {item.unreadCount > 99 ? '99+' : item.unreadCount}
                </Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Messages</Text>
        <TouchableOpacity
          onPress={() => router.push('/(app)/chat/new-group' as any)}
          style={styles.addBtn}
        >
          <Ionicons name="people-outline" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={44} color={theme.colors.textMuted} />
          <Text style={styles.emptyText}>Could not load conversations.</Text>
          <Button title="Retry" variant="outline" onPress={() => refetch()} />
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(c) => c.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={refetch}
              tintColor={theme.colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="chatbubbles-outline" size={48} color={theme.colors.textMuted} />
              <Text style={styles.emptyText}>
                No conversations yet. Find a training partner or join an event!
              </Text>
              <Button
                title="Create Group Chat"
                onPress={() => router.push('/(app)/chat/new-group' as any)}
              />
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: theme.colors.text, fontSize: 19, fontWeight: '700' },
  list: { paddingHorizontal: 16, gap: 10, paddingBottom: 32 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    padding: 12,
    borderRadius: 14,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flex: 1, color: theme.colors.text, fontSize: 15, fontWeight: '700' },
  time: { color: theme.colors.textMuted, fontSize: 11 },
  rowBottom: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 8 },
  preview: { flex: 1, color: theme.colors.textSecondary, fontSize: 13 },
  badge: {
    backgroundColor: theme.colors.primary,
    borderRadius: 9999,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emptyText: { color: theme.colors.textMuted, fontSize: 14, textAlign: 'center' },
});
