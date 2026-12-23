import { api } from './api';
import {
  ClubMemberStatus,
  ClubPrivacy,
  ClubRole,
  ClubType,
  SportActivityType,
} from '@sportup/shared';

export interface ClubSportSummary {
  id: string;
  name: string;
  label: string;
  icon: string;
  color: string;
}

export interface ClubItem {
  id: string;
  name: string;
  slug: string;
  type?: ClubType | `${ClubType}`;
  isOfficial?: boolean;
  description?: string | null;
  coverUrl?: string | null;
  avatarUrl?: string | null;
  sportId?: string | null;
  sport?: ClubSportSummary | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  sportType: SportActivityType;
  privacy: ClubPrivacy | `${ClubPrivacy}`;
  isPrivate: boolean;
  memberCount: number;
  membersCount: number;
  eventsCount?: number;
  challengesCount: number;
  isMember: boolean;
  myStatus?: ClubMemberStatus | `${ClubMemberStatus}` | null;
  myRole?: ClubRole | `${ClubRole}` | null;
  canManage?: boolean;
  restricted?: boolean;
  pendingRequestsCount?: number;
}

export interface ClubLeaderboardEntry {
  rank: number;
  role?: string;
  user: {
    id: string;
    name: string;
    username: string;
    avatar?: string | null;
    rankScore?: number;
  };
  points: number;
  sportPoints: number;
  totalDistanceKm: number;
  activitiesCount: number;
  totalDurationSec: number;
}

export const clubService = {
  async exploreClubs(params?: {
    search?: string;
    type?: ClubType | `${ClubType}`;
    sportId?: string;
    sportType?: SportActivityType;
    city?: string;
    region?: string;
    privacy?: string;
    cursor?: string;
    page?: number;
    limit?: number;
  }) {
    const res = await api.get('/clubs', { params });
    return res.data.data as {
      clubs: ClubItem[];
      total: number;
      nextCursor: string | null;
      hasMore: boolean;
      clubCreationPolicy: 'LOCAL_CLUBS_OPEN' | 'ADMIN_ONLY' | 'ANY_USER_WITH_APPROVAL';
    };
  },

  async getMyClubs() {
    const res = await api.get('/me/clubs');
    return res.data.data as {
      clubs: ClubItem[];
      activeClubs: ClubItem[];
      pendingClubs: ClubItem[];
    };
  },

  async getClub(id: string) {
    const res = await api.get(`/clubs/${id}`);
    return res.data.data as ClubItem & {
      members: any[];
      upcomingEvents: any[];
      challenges: any[];
    };
  },

  async suggestLocalClub(sportId: string, city: string) {
    const res = await api.get('/clubs/suggest', { params: { sportId, city } });
    return res.data.data as {
      exists: boolean;
      existingCount: number;
      existingClubs: Array<{ id: string; name: string; slug: string; memberCount: number }>;
      suggestedName: string;
      sport: { id: string; name: string; label: string };
      city: string;
    };
  },

  async createClub(data: {
    type?: ClubType | `${ClubType}`;
    name: string;
    description?: string;
    sportId?: string;
    city?: string;
    region?: string;
    country?: string;
    sportType?: SportActivityType;
    privacy?: string;
    avatarUrl?: string;
    coverUrl?: string;
  }) {
    const res = await api.post('/clubs', data);
    return res.data;
  },

  async updateClub(
    id: string,
    data: {
      name?: string;
      description?: string;
      sportId?: string;
      city?: string;
      region?: string;
      privacy?: string;
      avatarUrl?: string;
      coverUrl?: string;
    }
  ) {
    const res = await api.patch(`/clubs/${id}`, data);
    return res.data.data;
  },

  async requestClub(data: {
    name: string;
    description?: string;
    sportId?: string;
    city?: string;
    region?: string;
    privacy?: string;
    avatarUrl?: string;
    coverUrl?: string;
  }) {
    const res = await api.post('/clubs/requests', data);
    return res.data.data;
  },

  async getMyClubRequests() {
    const res = await api.get('/clubs/requests/mine');
    return res.data.data as any[];
  },

  async joinClub(id: string) {
    const res = await api.post(`/clubs/${id}/join`);
    return res.data.data;
  },

  async leaveClub(id: string) {
    const res = await api.delete(`/clubs/${id}/leave`);
    return res.data.data;
  },

  async getJoinRequests(clubId: string) {
    const res = await api.get(`/clubs/${clubId}/requests`);
    return res.data.data as any[];
  },

  async approveJoinRequest(clubId: string, userId: string) {
    const res = await api.post(`/clubs/${clubId}/requests/${userId}/approve`);
    return res.data.data;
  },

  async rejectJoinRequest(clubId: string, userId: string) {
    const res = await api.post(`/clubs/${clubId}/requests/${userId}/reject`);
    return res.data;
  },

  async getMembers(clubId: string, params?: { search?: string; page?: number; limit?: number }) {
    const res = await api.get(`/clubs/${clubId}/members`, { params });
    return res.data.data as any[];
  },

  async getMembersPaginated(
    clubId: string,
    params?: { search?: string; page?: number; limit?: number }
  ) {
    const res = await api.get(`/clubs/${clubId}/members`, { params });
    return {
      members: (res.data.data || []) as any[],
      meta: (res.data.meta || { total: (res.data.data || []).length, page: 1, limit: 50, totalPages: 1, hasMore: false }) as {
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        hasMore: boolean;
      },
    };
  },

  async inviteMember(clubId: string, userId: string) {
    const res = await api.post(`/clubs/${clubId}/invite`, { userId });
    return res.data.data;
  },

  async updateMemberRole(clubId: string, userId: string, role: string) {
    const res = await api.patch(`/clubs/${clubId}/members/${userId}/role`, { role });
    return res.data.data;
  },

  async removeMember(clubId: string, userId: string) {
    const res = await api.delete(`/clubs/${clubId}/members/${userId}`);
    return res.data;
  },

  async banMember(clubId: string, userId: string, reason?: string) {
    const res = await api.post(`/clubs/${clubId}/members/${userId}/ban`, { reason });
    return res.data.data;
  },

  async unbanMember(clubId: string, userId: string) {
    const res = await api.post(`/clubs/${clubId}/members/${userId}/unban`);
    return res.data;
  },

  async getClubEvents(clubId: string) {
    const res = await api.get(`/clubs/${clubId}/events`);
    return res.data.data as any[];
  },

  async createClubEvent(
    clubId: string,
    payload: {
      title: string;
      description: string;
      startAt: string;
      locationName?: string;
      city?: string;
      distanceKm?: number;
      maxParticipants?: number;
    }
  ) {
    const res = await api.post(`/clubs/${clubId}/events`, payload);
    return res.data.data;
  },

  async getClubPosts(clubId: string) {
    const res = await api.get(`/clubs/${clubId}/posts`);
    return res.data.data as any[];
  },

  async createClubPost(
    clubId: string,
    content: string,
    mediaUrls: string[] = [],
    isAnnouncement = false
  ) {
    const res = await api.post(`/clubs/${clubId}/posts`, {
      content,
      mediaUrls,
      isAnnouncement,
    });
    return res.data.data;
  },

  async getLeaderboard(clubId: string): Promise<ClubLeaderboardEntry[]> {
    const res = await api.get(`/clubs/${clubId}/leaderboard`);
    return res.data.data;
  },
};
