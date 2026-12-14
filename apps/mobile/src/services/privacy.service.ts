import { api } from './api';
import {
  CreatePrivacyZoneInput,
  PrivacySettingsInput,
  ActivityVisibility,
} from '@sportup/shared';

export interface PrivacyZoneItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  createdAt: string;
}

export interface PrivacySettingsItem {
  userId: string;
  defaultActivityVisibility: ActivityVisibility;
  autoPrivacyZone: boolean;
  showOnlineStatus: boolean;
  locationSharingMode: string;
  showOnLeaderboard?: boolean;
  leaderboardAlias?: string | null;
}

export const privacyService = {
  async getPrivacyZones(): Promise<PrivacyZoneItem[]> {
    const res = await api.get('/privacy/zones');
    return res.data.data;
  },

  async createPrivacyZone(data: CreatePrivacyZoneInput): Promise<PrivacyZoneItem> {
    const res = await api.post('/privacy/zones', data);
    return res.data.data;
  },

  async deletePrivacyZone(id: string): Promise<{ message: string }> {
    const res = await api.delete(`/privacy/zones/${id}`);
    return res.data.data;
  },

  async getPrivacySettings(): Promise<PrivacySettingsItem> {
    const res = await api.get('/privacy/settings');
    return res.data.data;
  },

  async updatePrivacySettings(data: PrivacySettingsInput): Promise<PrivacySettingsItem> {
    const res = await api.patch('/privacy/settings', data);
    return res.data.data;
  },
};
