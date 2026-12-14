import { api } from './api';
import type { ApiResponse, SportLevel, SportScoringId, SportScoringRule } from '@sportup/shared';

export interface SportPointsSummary {
  sportId: string;
  sportName: string;
  sportLabel: string;
  sportIcon: string;
  sportColor: string;
  canonicalId: SportScoringId;
  points: number;
  level: SportLevel;
  nextLevel: SportLevel | null;
  pointsToNextLevel: number;
  progressPercent: number;
  thresholds: Record<SportLevel, number>;
}

export interface PointsTransactionItem {
  id: string;
  userId: string;
  sportId: string;
  activityId?: string | null;
  eventId?: string | null;
  ruleKey: string;
  points: number;
  quantity: number;
  unitValue: number;
  label: string;
  createdAt: string;
  sport?: {
    id: string;
    name: string;
    label: string;
    icon: string;
    color: string;
  };
  activity?: {
    id: string;
    title: string;
    distanceKm?: number;
    durationSec?: number;
  } | null;
  event?: {
    id: string;
    title: string;
  } | null;
}

export interface MyPointsResponse {
  totalPoints: number;
  selectedSport?: SportPointsSummary;
  sports: SportPointsSummary[];
  recentHistory?: PointsTransactionItem[];
}

export interface ActivityPointsBreakdown {
  activityId: string;
  sport?: { id: string; name: string; label: string; icon: string; color: string } | null;
  totalPoints: number;
  lineItems: Array<{
    id: string;
    ruleKey: string;
    label: string;
    quantity: number;
    unitValue: number;
    points: number;
    createdAt: string;
  }>;
}

export interface SportLeaderboardEntry {
  rank: number;
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  city: string | null;
  region: string | null;
  points: number;
  level: SportLevel;
  progressPercent: number;
  isAnonymous?: boolean;
  isHidden?: boolean;
}

export interface SportLeaderboardResponse {
  data: SportLeaderboardEntry[];
  myRank: SportLeaderboardEntry | null;
  meta: {
    total: number;
    limit: number;
    offset: number;
    nextCursor?: string | null;
    hasMore?: boolean;
    nearMe?: boolean;
    period: 'week' | 'month' | 'all';
    scope: 'global' | 'city' | 'friends' | 'following' | 'club';
    city?: string | null;
    sportId: string;
  };
}

export interface PublicAthletePointsBreakdown {
  user: {
    id: string;
    name: string;
    username: string;
    avatar: string | null;
    city: string | null;
    region: string | null;
  };
  totalPoints: number;
  sports: SportPointsSummary[];
  recentLineItems: PointsTransactionItem[];
}

export const pointsService = {
  async getMyPoints(sportId?: string): Promise<MyPointsResponse> {
    const res = await api.get<ApiResponse<MyPointsResponse>>('/me/points', {
      params: sportId ? { sportId } : undefined,
    });
    return res.data.data;
  },

  async getMyPointsHistory(params?: { sportId?: string; limit?: number; offset?: number }): Promise<{
    data: PointsTransactionItem[];
    meta: { total: number; limit: number; offset: number };
  }> {
    const res = await api.get<ApiResponse<PointsTransactionItem[]> & { meta: any }>('/me/points/history', {
      params,
    });
    return { data: res.data.data, meta: (res.data as any).meta };
  },

  async getActivityPoints(activityId: string): Promise<ActivityPointsBreakdown> {
    const res = await api.get<ApiResponse<ActivityPointsBreakdown>>(`/activities/${activityId}/points`);
    return res.data.data;
  },

  async getScoringRules(): Promise<Record<SportScoringId, SportScoringRule>> {
    const res = await api.get<ApiResponse<Record<SportScoringId, SportScoringRule>>>('/points/rules');
    return res.data.data;
  },

  async getUserPointsBreakdown(userId: string): Promise<PublicAthletePointsBreakdown> {
    const res = await api.get<ApiResponse<PublicAthletePointsBreakdown>>(`/points/users/${userId}/points`);
    return res.data.data;
  },

  async getLeaderboard(params?: {
    sportId?: string;
    period?: 'week' | 'month' | 'all';
    scope?: 'global' | 'city' | 'friends' | 'following' | 'club';
    city?: string;
    clubId?: string;
    nearMe?: boolean;
    cursor?: string;
    limit?: number;
    offset?: number;
  }): Promise<SportLeaderboardResponse> {
    const res = await api.get<any>('/leaderboard', { params });
    return {
      data: res.data.data,
      myRank: res.data.myRank ?? null,
      meta: res.data.meta,
    };
  },
};
