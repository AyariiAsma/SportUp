import { api } from './api';
import type { StartBeaconInput } from '@sportup/shared';

export interface LiveBeaconSession {
  id: string;
  userId: string;
  shareToken: string;
  runSessionId?: string | null;
  trustedUserIds: string[];
  lat?: number | null;
  lng?: number | null;
  isActive: boolean;
  expiresAt: string;
  lastUpdatedAt: string;
  user?: {
    id: string;
    name: string;
    username: string;
    avatar?: string | null;
  };
}

export const beaconService = {
  async startBeacon(data: StartBeaconInput): Promise<LiveBeaconSession> {
    const res = await api.post('/beacon/start', data);
    return res.data.data;
  },

  async pingBeacon(lat: number, lng: number): Promise<LiveBeaconSession> {
    const res = await api.patch('/beacon/ping', { lat, lng });
    return res.data.data;
  },

  async stopBeacon(): Promise<void> {
    await api.post('/beacon/stop');
  },

  async getActiveBeacon(): Promise<LiveBeaconSession | null> {
    const res = await api.get('/beacon/active');
    return res.data.data;
  },

  async getSharedWithMe(): Promise<LiveBeaconSession[]> {
    const res = await api.get('/beacon/shared-with-me');
    return res.data.data;
  },
};
