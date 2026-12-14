import { api } from './api';
import * as Notifications from 'expo-notifications';
import type { ApiResponse, NotificationSettingsInput } from '@sportup/shared';

export interface Notification {
  id: string;
  title: string;
  body: string;
  type: string;
  read: boolean;
  data?: { eventId?: string; invitationId?: string; [key: string]: any };
  metadata?: { eventId?: string; invitationId?: string; [key: string]: any };
  createdAt: string;
}

export const notificationService = {
  async getNotifications(): Promise<Notification[]> {
    const response = await api.get<ApiResponse<Notification[]>>('/notifications');
    return response.data.data;
  },

  async markAsRead(id: string): Promise<void> {
    await api.patch(`/notifications/${id}/read`);
  },

  async markAllAsRead(): Promise<void> {
    await api.post('/notifications/read-all');
  },

  async registerPushToken(token: string): Promise<void> {
    await api.post('/notifications/push-token', { token });
  },

  async registerExpoPushIfPermitted(): Promise<string | null> {
    try {
      const { status: existing } = await Notifications.getPermissionsAsync();
      let finalStatus = existing;
      if (existing !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') return null;
      const tokenData = await Notifications.getExpoPushTokenAsync();
      if (tokenData.data) {
        await api.post('/notifications/push-token', { token: tokenData.data });
        return tokenData.data;
      }
      return null;
    } catch {
      return null;
    }
  },

  async getSettings(): Promise<Record<string, boolean | string | number>> {
    const res = await api.get<ApiResponse<Record<string, boolean | string | number>>>('/notifications/settings');
    return res.data.data;
  },

  async updateSettings(patch: NotificationSettingsInput): Promise<Record<string, boolean | string | number>> {
    const res = await api.patch<ApiResponse<Record<string, boolean | string | number>>>('/notifications/settings', patch);
    return res.data.data;
  },
};
