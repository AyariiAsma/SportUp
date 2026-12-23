import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { chatService, type ConversationItem } from '../../../src/services/chat.service';
import { resolveMediaUrl } from '../../../src/services/post.service';
import { useAuthStore } from '../../../src/stores/auth.store';
import { Button } from '../../../src/components/common/Button';
import { AppTextInput } from '../../../src/components/common/AppTextInput';
import { UnreadBadge } from '../../../src/components/common/UnreadBadge';
import { useUnreadStore } from '../../../src/stores/unread.store';

export default function ChatListScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const [search, setSearch] = useState('');

  const { data: conversations = [], isLoading, error, refetch } = useQuery({
    queryKey: ['conversations', search],
    queryFn: () => chatService.listConversations(search),
    refetchInterval: 10000,
  });

  const getOtherMember = (conv: ConversationItem) =>
    conv.members.find((m) => m.userId !== user?.id)?.user;

  const getDisplayTitle = (conv: ConversationItem) => {
    if (conv.title) return conv.title;
    const other = getOtherMember(conv);
    return other?.name || 'Direct Chat';
  };

  const renderItem = ({ item }: { item: ConversationItem }) => {
    const title = getDisplayTitle(item);
    const other = item.type === 'DIRECT' ? getOtherMember(item) : undefined;
    const preview = item.lastMessage
      ? `${item.lastMessage.sender.name.split(' ')[0]}: ${
          item.lastMessage.text || (item.lastMessage.imageUrl ? 'Photo' : 'Shared item')
        }`
      : 'No messages yet';

    const markConversationReadOptimistic = useUnreadStore.getState().markConversationReadOptimistic;
    const isUnread = item.unreadCount > 0;

    return (
      <TouchableOpacity
        style={styles.row}
        onPress={() => {
          if (isUnread) markConversationReadOptimistic(item.id);
          router.push(`/(app)/chat/${item.id}` as any);
        }}
        activeOpacity={0.85}
      >
        <View style={styles.avatar}>
          {other?.avatar ? (
            <Image source={{ uri: resolveMediaUrl(other.avatar) }} style={styles.avatarImg} />
          ) : (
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
          )}
          {other?.isOnline ? <View style={styles.onlineDot} /> : null}
        </View>

        <View style={{ flex: 1 }}>
          <View style={styles.rowTop}>
            <Text style={styles.name} numberOfLines={1}>
              {title}
            </Text>
            {item.muted && (
              <Ionicons name="volume-mute" size={14} color={theme.colors.textMuted} />
            )}
            <Text style={[styles.time, isUnread && { color: theme.colors.primary, fontWeight: '800' }]}>
              {formatDistanceToNow(new Date(item.updatedAt), { addSuffix: false })}
            </Text>
          </View>
          <View style={styles.rowBottom}>
            <Text style={[styles.preview, isUnread && { color: theme.colors.text, fontWeight: '700' }]} numberOfLines={1}>
              {preview}
            </Text>
            <UnreadBadge
              count={item.unreadCount}
              style={{ position: 'relative', top: 0, right: 0, left: 0 }}
            />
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
        <View style={styles.headerRight}>
          <TouchableOpacity
            onPress={() => router.push('/(app)/chat/new-group' as any)}
            style={styles.iconBtn}
            accessibilityLabel="New Group Chat"
          >
            <Ionicons name="people-outline" size={20} color={theme.colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push('/(app)/chat/new-direct' as any)}
            style={styles.addBtn}
            accessibilityLabel="New Direct Message"
          >
            <Ionicons name="create-outline" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <AppTextInput
          placeholder="Search conversations or athletes..."
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          leftIcon={<Ionicons name="search-outline" size={18} color="#94A3B8" />}
          containerStyle={{ marginBottom: 8 }}
        />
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
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={() => { void refetch(); }}
              tintColor={theme.colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="chatbubbles-outline" size={48} color={theme.colors.textMuted} />
              <Text style={styles.emptyText}>
                {search.trim()
                  ? 'No conversations match your search.'
                  : 'No conversations yet. Start a direct message or join a group run!'}
              </Text>
              <Button
                title="New Message"
                onPress={() => router.push('/(app)/chat/new-direct' as any)}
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
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  searchWrap: { paddingHorizontal: 16 },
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
    position: 'relative',
  },
  avatarImg: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  onlineDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#4ADE80',
    borderWidth: 2,
    borderColor: theme.colors.surface,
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
