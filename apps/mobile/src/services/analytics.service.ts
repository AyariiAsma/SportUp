import { api } from './api';
import {
  SportActivityType,
  CreateGoalInput,
  CreateSegmentInput,
  PersonalRecordItem,
  StreakSummary,
  WeeklyRecapData,
} from '@sportup/shared';

export interface DashboardResponse {
  period: 'week' | 'month' | 'year';
  isPremium?: boolean;
  heatmapLocked?: boolean;
  summary: {
    totalDistanceKm: number;
    totalDurationSec: number;
    totalElevationGainM: number;
    totalCalories: number;
    totalWorkouts: number;
    avgPaceSec: number;
  };
  trainingLoad: {
    score: number;
    level: 'RECOVERY' | 'MAINTENANCE' | 'OPTIMAL' | 'OVERREACHING';
    totalDurationMin: number;
    totalDistanceKm: number;
  };
  timeline: Array<{
    date: string;
    distanceKm: number;
    durationMin: number;
    elevationGainM: number;
  }>;
  heatmapPoints: Array<{ lat: number; lng: number }>;
}

export interface AthleteGoalItem {
  id: string;
  sportType: SportActivityType;
  period: 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  targetType: 'DISTANCE_KM' | 'DURATION_MIN' | 'ACTIVITIES_COUNT';
  targetValue: number;
  currentValue: number;
  progressPercentage: number;
  isCompleted: boolean;
  startDate: string;
  endDate: string;
}

export interface SegmentItem {
  id: string;
  name: string;
  sportType: SportActivityType;
  distanceM: number;
  elevationGainM: number;
  distanceFromUserKm?: number | null;
  totalEffortsCount: number;
  creator: {
    id: string;
    name: string;
    username: string;
    avatar?: string | null;
  };
}

export interface SegmentLeaderboardEntry {
  rank: number;
  effortId: string;
  elapsedTimeSec: number;
  formattedTime: string;
  avgSpeedKmh: number;
  avgPaceSec: number;
  startDate: string;
  user: {
    id: string;
    name: string;
    username: string;
    avatar?: string | null;
  };
}

export interface PremiumInsightsResponse {
  acuteLoad: number;
  chronicWeeklyAvg: number;
  acwrRatio: number;
  acwrZone: 'IDLE' | 'DETRAINING' | 'SWEET_SPOT' | 'HIGH_STRAIN';
  analyzedActivities: number;
  heatmapPoints: Array<{ lat: number; lng: number }>;
}

export const analyticsService = {
  async getDashboard(period: 'week' | 'month' | 'year' = 'week', sportType?: SportActivityType): Promise<DashboardResponse> {
    const res = await api.get('/analytics/dashboard', {
      params: { period, sportType },
    });
    return res.data.data;
  },

  async getPremiumInsights(sportType?: SportActivityType): Promise<PremiumInsightsResponse> {
    const res = await api.get('/analytics/premium-insights', {
      params: sportType ? { sportType } : undefined,
    });
    return res.data.data;
  },

  async getPersonalRecords(): Promise<PersonalRecordItem[]> {
    const res = await api.get('/analytics/personal-records');
    return res.data.data;
  },

  async getGoals(sportType?: SportActivityType): Promise<AthleteGoalItem[]> {
    const res = await api.get('/analytics/goals', { params: sportType ? { sportType } : undefined });
    return res.data.data;
  },

  async getGoalsWithStreaks(
    sportType?: SportActivityType
  ): Promise<{ goals: AthleteGoalItem[]; streaks: StreakSummary }> {
    const res = await api.get('/analytics/goals', { params: sportType ? { sportType } : undefined });
    return { goals: res.data.data, streaks: res.data.streaks };
  },

  async createGoal(data: CreateGoalInput): Promise<AthleteGoalItem> {
    const res = await api.post('/analytics/goals', data);
    return res.data.data;
  },

  async deleteGoal(id: string): Promise<void> {
    await api.delete(`/analytics/goals/${id}`);
  },

  async getStreaks(sportType?: SportActivityType): Promise<StreakSummary> {
    const res = await api.get('/analytics/streaks', { params: sportType ? { sportType } : undefined });
    return res.data.data;
  },

  async getWeeklyRecap(sportType?: SportActivityType): Promise<WeeklyRecapData> {
    const res = await api.get('/analytics/weekly-recap', { params: sportType ? { sportType } : undefined });
    return res.data.data;
  },

  async dispatchWeeklyRecap(): Promise<{ dispatched: boolean; pushSent?: boolean; data: WeeklyRecapData }> {
    const res = await api.post('/analytics/weekly-recap/dispatch');
    return res.data;
  },

  async exploreSegments(params?: { lat?: number; lng?: number; radiusKm?: number; sportType?: SportActivityType }): Promise<SegmentItem[]> {
    const res = await api.get('/segments/explore', { params });
    return res.data.data;
  },

  async getSegmentLeaderboard(segmentId: string, timeframe: 'all_time' | 'this_month' = 'all_time'): Promise<SegmentLeaderboardEntry[]> {
    const res = await api.get(`/segments/${segmentId}/leaderboard`, {
      params: { timeframe },
    });
    return res.data.data;
  },

  async createSegment(data: CreateSegmentInput): Promise<SegmentItem> {
    const res = await api.post('/segments', data);
    return res.data.data;
  },
};
