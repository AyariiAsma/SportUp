import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Image,
  Alert,
  I18nManager,
} from 'react-native';
import { KeyboardAvoidingView, KeyboardToolbar } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { format } from 'date-fns';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { chatService, getChatWsUrl, type ChatMessage } from '../../../src/services/chat.service';
import { mediaService } from '../../../src/services/media.service';
import { resolveMediaUrl } from '../../../src/services/post.service';
import { useAuthStore } from '../../../src/stores/auth.store';
import { storage } from '../../../src/utils/storage';
import { Button } from '../../../src/components/common/Button';

export default function ChatRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const insets = useSafeAreaInsets();

  const [text, setText] = useState('');
  const [wsConnected, setWsConnected] = useState(false);
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const [extraMessages, setExtraMessages] = useState<ChatMessage[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: conversation, refetch: refetchConv } = useQuery({
    queryKey: ['chat-conversation', id],
    queryFn: () => chatService.getConversation(id),
    enabled: !!id,
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['chat-messages', id],
    queryFn: () => chatService.getMessages(id),
    enabled: !!id,
    // Polling fallback when WebSocket is disconnected
    refetchInterval: wsConnected ? false : 4000,
  });

  useEffect(() => {
    if (!id) return;
    chatService.markRead(id).catch(() => {});
  }, [id, data?.messages.length]);

  // Real-time WebSocket connection with fallback to polling
  useEffect(() => {
    if (!id) return;
    let closed = false;

    (async () => {
      const token = await storage.getItem('access_token');
      if (!token || closed) return;
      try {
        const ws = new WebSocket(getChatWsUrl(token));
        wsRef.current = ws;

        ws.onopen = () => {
          if (!closed) setWsConnected(true);
        };
        ws.onclose = () => {
          if (!closed) setWsConnected(false);
        };
        ws.onerror = () => {
          if (!closed) setWsConnected(false);
        };
        ws.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data);
            if (payload.conversationId !== id) return;
            if (payload.type === 'message:new' && payload.message) {
              queryClient.invalidateQueries({ queryKey: ['chat-messages', id] });
              queryClient.invalidateQueries({ queryKey: ['conversations'] });
              chatService.markRead(id).catch(() => {});
            } else if (payload.type === 'typing') {
              setTypingUserIds((prev) =>
                payload.isTyping
                  ? Array.from(new Set([...prev, payload.userId]))
                  : prev.filter((u) => u !== payload.userId)
              );
            } else if (payload.type === 'read') {
              queryClient.invalidateQueries({ queryKey: ['chat-messages', id] });
            }
          } catch {
            // ignore
          }
        };
      } catch {
        setWsConnected(false);
      }
    })();

    return () => {
      closed = true;
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [id, queryClient]);

  const sendMutation = useMutation({
    mutationFn: (payload: { text?: string; imageUrl?: string }) =>
      chatService.sendMessage(id, payload),
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey: ['chat-messages', id] });
      const prev = queryClient.getQueryData<any>(['chat-messages', id]);
      if (user && prev) {
        const optimistic: ChatMessage = {
          id: `temp-${Date.now()}`,
          conversationId: id,
          senderId: user.id,
          text: payload.text ?? null,
          imageUrl: payload.imageUrl ?? null,
          createdAt: new Date().toISOString(),
          sender: { id: user.id, name: user.name, username: user.username, avatar: user.avatar },
        };
        queryClient.setQueryData(['chat-messages', id], {
          ...prev,
          messages: [optimistic, ...(prev.messages ?? [])],
        });
      }
      setText('');
      return { prev };
    },
    onError: (err: any, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['chat-messages', id], ctx.prev);
      Alert.alert('Error', err?.response?.data?.message || 'Failed to send message');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['chat-messages', id] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });

  const handleTextChange = (val: string) => {
    setText(val);
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'typing', conversationId: id, isTyping: true }));
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        if (wsRef.current?.readyState === 1) {
          wsRef.current.send(JSON.stringify({ type: 'typing', conversationId: id, isTyping: false }));
        }
      }, 1500);
    }
  };

  const handlePickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
    });
    if (res.canceled || !res.assets[0]?.uri) return;
    try {
      const uploaded = await mediaService.uploadMedia(res.assets[0].uri);
      sendMutation.mutate({ imageUrl: uploaded.url });
    } catch {
      Alert.alert('Error', 'Could not upload image');
    }
  };

  const handleLoadOlder = async () => {
    const cursor = data?.nextCursor;
    if (!cursor) return;
    const older = await chatService.getMessages(id, cursor);
    setExtraMessages((prev) => [...prev, ...older.messages]);
  };

  const otherDirectMember =
    conversation?.type === 'DIRECT'
      ? conversation.members.find((m) => m.userId !== user?.id)?.user
      : undefined;

  const headerTitle =
    conversation?.title || otherDirectMember?.name || 'Chat';

  const handleOptions = () => {
    const actions: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }> = [
      {
        text: conversation?.muted ? 'Unmute Notifications' : 'Mute Notifications',
        onPress: async () => {
          const res = await chatService.toggleMute(id);
          queryClient.invalidateQueries({ queryKey: ['chat-conversation', id] });
          queryClient.invalidateQueries({ queryKey: ['conversations'] });
          Alert.alert(res.muted ? 'Muted' : 'Unmuted');
        },
      },
      {
        text: 'Delete Chat (My View)',
        style: 'destructive',
        onPress: async () => {
          await chatService.deleteOwnView(id);
          queryClient.invalidateQueries({ queryKey: ['conversations'] });
          router.back();
        },
      },
      {
        text: 'Report Conversation',
        onPress: async () => {
          await chatService.reportConversation(id, 'Inappropriate messages');
          Alert.alert('Reported', 'Thank you. Our moderation team will review this conversation.');
        },
      },
    ];

    if (conversation?.type === 'DIRECT' && otherDirectMember) {
      const blockedByMe = Boolean(conversation.isBlockedByMe);
      actions.push({
        text: blockedByMe ? `Unblock ${otherDirectMember.name}` : `Block ${otherDirectMember.name}`,
        style: blockedByMe ? 'default' : 'destructive',
        onPress: async () => {
          if (blockedByMe) {
            await chatService.unblockUser(otherDirectMember.id);
            Alert.alert('Unblocked', `${otherDirectMember.name} can message you again.`);
          } else {
            await chatService.blockUser(otherDirectMember.id);
            Alert.alert('Blocked', `You blocked ${otherDirectMember.name}.`);
          }
          refetchConv();
        },
      });
    } else if (conversation?.type === 'GROUP') {
      actions.push({
        text: 'Leave Group',
        style: 'destructive',
        onPress: async () => {
          if (!user?.id) return;
          await chatService.leaveGroup(id, user.id);
          queryClient.invalidateQueries({ queryKey: ['conversations'] });
          router.back();
        },
      });
    }

    actions.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Chat Options', undefined, actions);
  };

  const messages = [...(data?.messages ?? []), ...extraMessages];
  const otherMembers = (data?.members ?? []).filter((m) => m.userId !== user?.id);
  const latestReadMs = Math.max(0, ...otherMembers.map((m) => new Date(m.lastReadAt).getTime()));

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          style={{ alignItems: 'center', flex: 1, paddingHorizontal: 8 }}
          disabled={!otherDirectMember}
          onPress={() => {
            if (otherDirectMember) {
              router.push(`/(app)/user/${otherDirectMember.id}` as any);
            }
          }}
        >
          <Text style={styles.headerTitle} numberOfLines={1}>
            {headerTitle}
          </Text>
          <Text style={styles.connStatus}>
            {otherDirectMember?.isOnline
              ? 'Online'
              : wsConnected
              ? 'Live'
              : 'Polling'}
            {conversation?.muted ? ' · Muted' : ''}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleOptions} style={styles.iconBtn}>
          <Ionicons name="ellipsis-vertical" size={20} color={theme.colors.text} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={0}
      >
        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Text style={styles.emptyText}>Could not load messages.</Text>
            <Button title="Retry" variant="outline" onPress={() => refetch()} />
          </View>
        ) : (
          <FlashList
            data={messages}
            inverted
            keyExtractor={(m) => m.id}
            contentContainerStyle={styles.msgList}
            ListFooterComponent={
              data?.nextCursor ? (
                <TouchableOpacity onPress={handleLoadOlder} style={styles.loadOlderBtn}>
                  <Text style={styles.loadOlderText}>Load older messages</Text>
                </TouchableOpacity>
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.center}>
                <Text style={styles.emptyText}>Say hello!</Text>
              </View>
            }
            renderItem={({ item }) => {
              const isMine = item.senderId === user?.id;
              const isRead = isMine && new Date(item.createdAt).getTime() <= latestReadMs;
              return (
                <View style={[styles.bubbleWrap, isMine ? styles.bubbleMine : styles.bubbleOther]}>
                  {!isMine && <Text style={styles.senderName}>{item.sender.name}</Text>}
                  {item.imageUrl && (
                    <Image
                      source={{ uri: resolveMediaUrl(item.imageUrl) }}
                      style={styles.msgImage}
                      resizeMode="cover"
                    />
                  )}
                  {item.text ? <Text style={styles.msgText}>{item.text}</Text> : null}
                  {item.sharedEventId && (
                    <TouchableOpacity onPress={() => router.push(`/(app)/event/${item.sharedEventId}`)}>
                      <Text style={styles.sharedLink}>View shared event →</Text>
                    </TouchableOpacity>
                  )}
                  <Text style={styles.msgTime}>
                    {format(new Date(item.createdAt), 'HH:mm')}
                    {isRead ? ' • Read' : ''}
                  </Text>
                </View>
              );
            }}
          />
        )}

        {typingUserIds.length > 0 && (
          <Text style={styles.typingBar}>Someone is typing...</Text>
        )}

        <View style={[styles.inputRow, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <TouchableOpacity
            onPress={handlePickImage}
            style={styles.attachBtn}
            accessibilityLabel="Attach photo"
            accessibilityRole="button"
          >
            <Ionicons name="image-outline" size={22} color={theme.colors.textSecondary} />
          </TouchableOpacity>
          <TextInput
            style={[
              styles.input,
              { textAlign: I18nManager.isRTL ? 'right' : 'left' },
            ]}
            placeholder="Write a message..."
            placeholderTextColor="#94A3B8"
            value={text}
            onChangeText={handleTextChange}
            multiline
            maxFontSizeMultiplier={1.3}
          />
          <TouchableOpacity
            style={[styles.sendBtn, !text.trim() && styles.sendBtnDisabled]}
            disabled={!text.trim() || sendMutation.isPending}
            onPress={() => sendMutation.mutate({ text: text.trim() })}
            accessibilityLabel="Send message"
            accessibilityRole="button"
          >
            {sendMutation.isPending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Ionicons name="send" size={18} color="#fff" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      <KeyboardToolbar doneText="Done" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderBottomColor: theme.colors.surface },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.colors.surface, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 16, fontWeight: '700' },
  connStatus: { color: theme.colors.textMuted, fontSize: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  emptyText: { color: theme.colors.textMuted, fontSize: 14 },
  msgList: { padding: 14, gap: 8 },
  bubbleWrap: { maxWidth: '80%', borderRadius: 16, padding: 10, gap: 4 },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: theme.colors.primary },
  bubbleOther: { alignSelf: 'flex-start', backgroundColor: theme.colors.surface },
  senderName: { color: theme.colors.secondary, fontSize: 11, fontWeight: '700' },
  msgText: { color: '#fff', fontSize: 14, lineHeight: 19 },
  msgImage: { width: 200, height: 150, borderRadius: 10 },
  sharedLink: { color: theme.colors.tertiary, fontSize: 12, fontWeight: '700', marginTop: 4 },
  msgTime: { color: 'rgba(255,255,255,0.65)', fontSize: 10, alignSelf: 'flex-end' },
  typingBar: { color: theme.colors.textMuted, fontSize: 12, paddingHorizontal: 16, paddingBottom: 4 },
  loadOlderBtn: { alignSelf: 'center', padding: 8 },
  loadOlderText: { color: theme.colors.secondary, fontSize: 12, fontWeight: '600' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: '#1B263B',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  attachBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#202F48',
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    backgroundColor: '#0D1B2A',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 12 : 10,
    paddingBottom: Platform.OS === 'ios' ? 12 : 10,
    color: '#FFFFFF',
    fontSize: 15,
    borderWidth: 1,
    borderColor: '#2E3A52',
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.4,
    backgroundColor: '#3E4C5E',
  },
});
