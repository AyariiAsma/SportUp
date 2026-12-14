import { CreateCustomRouteInput, SportActivityType } from '@sportup/shared';
import { api } from './api';

export interface CustomRouteItem {
  id: string;
  name: string;
  sportType: SportActivityType;
  distanceKm: number;
  estimatedElevationGainM: number;
  targetPaceSec?: number | null;
  waypoints: Array<{ latitude: number; longitude: number; altitude?: number | null }>;
  createdAt: string;
}

export const routeBuilderService = {
  async listRoutes(): Promise<{ routes: CustomRouteItem[]; isPremium: boolean }> {
    const res = await api.get('/custom-routes');
    return { routes: res.data.data || [], isPremium: Boolean(res.data.isPremium) };
  },

  async createRoute(input: CreateCustomRouteInput): Promise<CustomRouteItem> {
    const res = await api.post('/custom-routes', input);
    return res.data.data;
  },

  async exportGpx(id: string): Promise<string> {
    const res = await api.get(`/custom-routes/${id}/gpx`, { responseType: 'text' });
    return res.data;
  },

  async deleteRoute(id: string): Promise<void> {
    await api.delete(`/custom-routes/${id}`);
  },
};
