import { api } from './api';
import type {
  ApiResponse,
  CreatePartnerRequestInput,
  PartnerLevel,
} from '@sportup/shared';

export interface PartnerUser {
  id: string;
  name: string;
  username: string;
  avatar?: string | null;
  runningLevel?: string;
}

export interface PartnerSport {
  id: string;
  name: string;
  label: string;
  icon: string;
  color: string;
}

export interface PartnerJoinRequestItem {
  id: string;
  partnerRequestId: string;
  requesterId: string;
  message?: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  createdAt: string;
  requester: PartnerUser;
}

export interface PartnerRequestItem {
  id: string;
  authorId: string;
  sportId: string;
  title: string;
  description?: string | null;
  scheduledAt: string;
  locationName: string;
  city?: string | null;
  lat: number;
  lng: number;
  level: PartnerLevel;
  maxPartners: number;
  acceptedCount: number;
  status: 'OPEN' | 'FULL' | 'CLOSED';
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  author: PartnerUser;
  sport: PartnerSport;
  distanceKm?: number | null;
  matchScore?: number;
  requestsCount?: number;
  joinRequests?: PartnerJoinRequestItem[];
  myJoinRequest?: PartnerJoinRequestItem | null;
}

export const partnerService = {
  async list(params?: {
    sportId?: string | null;
    level?: PartnerLevel | null;
    lat?: number | null;
    lng?: number | null;
    radiusKm?: number;
    page?: number;
    limit?: number;
  }): Promise<{ items: PartnerRequestItem[]; total: number; totalPages: number }> {
    const res = await api.get<any>('/partners', {
      params: {
        ...(params?.sportId ? { sportId: params.sportId } : {}),
        ...(params?.level ? { level: params.level } : {}),
        ...(params?.lat != null && params?.lng != null
          ? { lat: params.lat, lng: params.lng, radiusKm: params.radiusKm ?? 50 }
          : {}),
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
      },
    });
    return {
      items: res.data.data || [],
      total: res.data.pagination?.total || 0,
      totalPages: res.data.pagination?.totalPages || 1,
    };
  },

  async getSuggestions(): Promise<PartnerRequestItem[]> {
    const res = await api.get<ApiResponse<PartnerRequestItem[]>>('/partners/suggestions');
    return res.data.data || [];
  },

  async getById(id: string): Promise<PartnerRequestItem> {
    const res = await api.get<ApiResponse<PartnerRequestItem>>(`/partners/${id}`);
    return res.data.data;
  },

  async create(input: CreatePartnerRequestInput): Promise<PartnerRequestItem> {
    const res = await api.post<ApiResponse<PartnerRequestItem>>('/partners', input);
    return res.data.data;
  },

  async join(id: string, message?: string): Promise<PartnerJoinRequestItem> {
    const res = await api.post<ApiResponse<PartnerJoinRequestItem>>(`/partners/${id}/join`, {
      message,
    });
    return res.data.data;
  },

  async respond(
    id: string,
    requestId: string,
    status: 'ACCEPTED' | 'DECLINED'
  ): Promise<{
    joinRequest: PartnerJoinRequestItem;
    partnerRequest: PartnerRequestItem;
    chatPartnerId: string | null;
  }> {
    const res = await api.patch<any>(`/partners/${id}/requests/${requestId}`, { status });
    return res.data.data;
  },

  async close(id: string): Promise<void> {
    await api.patch(`/partners/${id}/close`);
  },
};
