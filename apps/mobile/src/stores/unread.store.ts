import { create } from 'zustand';
import * as Notifications from 'expo-notifications';
import { chatService } from '../services/chat.service';

interface UnreadState {
  totalUnread: number;
  byConversation: Record<string, number>;
  refreshUnread: () => Promise<number>;
  setTotalUnread: (total: number) => void;
  markConversationReadOptimistic: (conversationId: string) => void;
  resetUnread: () => void;
}

async function syncAppIconBadge(count: number) {
  try {
    await Notifications.setBadgeCountAsync(Math.max(0, count));
  } catch {
    // Web / unsupported runtime
  }
}

export const useUnreadStore = create<UnreadState>((set, get) => ({
  totalUnread: 0,
  byConversation: {},

  refreshUnread: async () => {
    try {
      const summary = await chatService.getUnreadCount();
      const map: Record<string, number> = {};
      for (const c of summary.conversations || []) {
        map[c.conversationId] = c.unread;
      }
      const total = Math.max(0, summary.totalUnread || 0);
      set({ totalUnread: total, byConversation: map });
      syncAppIconBadge(total);
      return total;
    } catch {
      return get().totalUnread;
    }
  },

  setTotalUnread: (total) => {
    const safe = Math.max(0, total);
    set({ totalUnread: safe });
    syncAppIconBadge(safe);
  },

  markConversationReadOptimistic: (conversationId) => {
    const prevMap = get().byConversation;
    const convUnread = prevMap[conversationId] ?? 0;
    const nextMap = { ...prevMap };
    delete nextMap[conversationId];
    const nextTotal = Math.max(0, get().totalUnread - convUnread);
    set({ totalUnread: nextTotal, byConversation: nextMap });
    syncAppIconBadge(nextTotal);
  },

  resetUnread: () => {
    set({ totalUnread: 0, byConversation: {} });
    syncAppIconBadge(0);
  },
}));
