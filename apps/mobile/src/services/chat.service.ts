import { api, getApiUrl } from './api';
import type { ApiResponse, SendMessageInput } from '@sportup/shared';

export interface ChatUser {
  id: string;
  name: string;
  username: string;
  avatar?: string | null;
  isOnline?: boolean;
  lastSeenAt?: string | null;
}

export interface ChatMember {
  id: string;
  userId: string;
  role: 'ADMIN' | 'MEMBER';
  lastReadAt: string;
  muted: boolean;
  user: ChatUser;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  text?: string | null;
  imageUrl?: string | null;
  sharedEventId?: string | null;
  sharedRunId?: string | null;
  replyToId?: string | null;
  createdAt: string;
  sender: ChatUser;
  replyTo?: {
    id: string;
    text?: string | null;
    sender: { id: string; name: string };
  } | null;
}

export interface ConversationItem {
  id: string;
  type: 'DIRECT' | 'GROUP' | 'EVENT';
  title?: string | null;
  avatar?: string | null;
  eventId?: string | null;
  updatedAt: string;
  myRole: 'ADMIN' | 'MEMBER';
  muted: boolean;
  isBlockedByMe?: boolean;
  lastReadAt: string;
  unreadCount: number;
  members: ChatMember[];
  lastMessage: ChatMessage | null;
}

export function getChatWsUrl(token: string): string {
  const base = getApiUrl(); // e.g. http://localhost:3000/api/v1
  const wsBase = base.replace(/^http/i, 'ws');
  return `${wsBase}/chat/ws?token=${encodeURIComponent(token)}`;
}

export const chatService = {
  async listConversations(q?: string): Promise<ConversationItem[]> {
    const res = await api.get<ApiResponse<ConversationItem[]>>('/chat/conversations', {
      params: q?.trim() ? { q: q.trim() } : undefined,
    });
    return res.data.data || [];
  },

  async getConversation(conversationId: string): Promise<ConversationItem> {
    const res = await api.get<ApiResponse<ConversationItem>>(
      `/chat/conversations/${conversationId}`
    );
    return res.data.data;
  },

  async getOrCreateDirect(userId: string): Promise<ConversationItem> {
    const res = await api.post<ApiResponse<ConversationItem>>('/conversations/direct', {
      userId,
    });
    return res.data.data;
  },

  async createGroup(title: string, memberIds: string[]): Promise<ConversationItem> {
    const res = await api.post<ApiResponse<ConversationItem>>('/chat/group', { title, memberIds });
    return res.data.data;
  },

  async getMessages(
    conversationId: string,
    cursor?: string | null,
    limit = 30
  ): Promise<{
    messages: ChatMessage[];
    nextCursor: string | null;
    members: Array<{ userId: string; lastReadAt: string }>;
  }> {
    const res = await api.get<any>(`/chat/conversations/${conversationId}/messages`, {
      params: { ...(cursor ? { cursor } : {}), limit },
    });
    return {
      messages: res.data.data || [],
      nextCursor: res.data.nextCursor ?? null,
      members: res.data.members || [],
    };
  },

  async sendMessage(
    conversationId: string,
    payload: SendMessageInput & { clientMessageId?: string }
  ): Promise<ChatMessage> {
    const res = await api.post<ApiResponse<ChatMessage>>(
      `/chat/conversations/${conversationId}/messages`,
      payload
    );
    return res.data.data;
  },

  async getUnreadCount(): Promise<{
    totalUnread: number;
    conversations: Array<{ conversationId: string; unread: number }>;
  }> {
    const res = await api.get<
      ApiResponse<{
        totalUnread: number;
        conversations: Array<{ conversationId: string; unread: number }>;
      }>
    >('/chat/conversations/unread-count');
    return res.data.data;
  },

  async markRead(conversationId: string): Promise<void> {
    await api.post(`/chat/conversations/${conversationId}/read`);
  },

  async toggleMute(conversationId: string): Promise<{ muted: boolean }> {
    const res = await api.patch<ApiResponse<{ muted: boolean }>>(
      `/chat/conversations/${conversationId}/mute`
    );
    return res.data.data;
  },

  async deleteOwnView(conversationId: string): Promise<void> {
    await api.delete(`/chat/conversations/${conversationId}/view`);
  },

  async reportConversation(conversationId: string, reason: string, details?: string): Promise<void> {
    await api.post(`/chat/conversations/${conversationId}/report`, { reason, details });
  },

  async leaveGroup(conversationId: string, userId: string): Promise<void> {
    await api.delete(`/chat/group/${conversationId}/members/${userId}`);
  },

  async blockUser(blockedId: string): Promise<void> {
    await api.post('/chat/block', { blockedId });
  },

  async unblockUser(blockedId: string): Promise<void> {
    await api.delete(`/chat/block/${blockedId}`);
  },
};
