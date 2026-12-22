import type { ReportStatus, ReportTarget, UserRole } from '@sportup/shared';

export type AdminRoleValue = `${UserRole}`;
export type ReportStatusValue = `${ReportStatus}`;
export type ReportTargetValue = `${ReportTarget}`;

const TOKEN_STORAGE_KEY = 'sportup_web_admin_token';
const API_URL_STORAGE_KEY = 'sportup_web_admin_api_url';

function getEnvApiUrl(): string {
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_URL;
  return (envUrl || 'http://localhost:3000/api/v1').replace(/\/+$/, '');
}

export function getAdminApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(API_URL_STORAGE_KEY);
    if (saved && saved.trim()) {
      return saved.trim().replace(/\/+$/, '');
    }
  }
  return getEnvApiUrl();
}

export function setAdminApiBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const cleaned = url.trim().replace(/\/+$/, '');
  if (cleaned) {
    window.localStorage.setItem(API_URL_STORAGE_KEY, cleaned);
  } else {
    window.localStorage.removeItem(API_URL_STORAGE_KEY);
  }
}

export function getStoredAdminToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredAdminToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class AdminApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'AdminApiError';
  }
}

async function request<T = any>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    query?: Record<string, string | number | boolean | undefined>;
    auth?: boolean;
  } = {}
): Promise<T> {
  const baseUrl = getAdminApiBaseUrl();
  const url = new URL(`${baseUrl}${path.startsWith('/') ? path : `/${path}`}`);
  if (options.query) {
    for (const [key, val] of Object.entries(options.query)) {
      if (val !== undefined && val !== '') {
        url.searchParams.set(key, String(val));
      }
    }
  }

  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.auth !== false) {
    const token = getStoredAdminToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const res = await fetch(url.toString(), {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = payload?.message || `Request failed (${res.status})`;
    if (res.status === 401) {
      setStoredAdminToken(null);
    }
    throw new AdminApiError(res.status, message);
  }

  return (payload?.data !== undefined ? payload.data : payload) as T;
}

export interface AdminSessionUser {
  id: string;
  email: string;
  name: string;
  username: string;
  role: AdminRoleValue;
  isActive: boolean;
}

export interface AdminStats {
  usersCount: number;
  activeUsersCount: number;
  suspendedUsersCount: number;
  activitiesCount: number;
  eventsCount: number;
  clubsCount: number;
  pendingReportsCount: number;
  postsCount: number;
}

export interface MailDiagnostics {
  configured: boolean;
  mode: 'smtp' | 'brevo' | 'resend' | 'none';
  from: string;
  sandboxSender: boolean;
}

export const adminApi = {
  async login(email: string, password: string): Promise<{ accessToken: string; user: AdminSessionUser }> {
    const data = await request<{
      user: AdminSessionUser;
      tokens?: { accessToken: string; refreshToken?: string };
      accessToken?: string;
    }>('/auth/login', {
      method: 'POST',
      body: { email, password },
      auth: false,
    });
    const accessToken = data.tokens?.accessToken || data.accessToken || '';
    setStoredAdminToken(accessToken);
    return { accessToken, user: data.user };
  },

  logout() {
    setStoredAdminToken(null);
  },

  async getMe(): Promise<AdminSessionUser> {
    return request<AdminSessionUser>('/users/me');
  },

  async getMailDiagnostics(): Promise<MailDiagnostics> {
    return request<MailDiagnostics>('/admin/diagnostics/mail');
  },

  async getStats(): Promise<AdminStats> {
    return request<AdminStats>('/admin/stats');
  },

  async listUsers(params?: {
    search?: string;
    role?: AdminRoleValue;
    isActive?: 'true' | 'false';
    page?: number;
    limit?: number;
  }) {
    return request('/admin/users', { query: params });
  },

  async getUser(id: string) {
    return request(`/admin/users/${id}`);
  },

  async suspendUser(id: string, reason?: string) {
    return request(`/admin/users/${id}/suspend`, {
      method: 'POST',
      body: { reason: reason || undefined },
    });
  },

  async unsuspendUser(id: string) {
    return request(`/admin/users/${id}/unsuspend`, {
      method: 'POST',
      body: {},
    });
  },

  async changeUserRole(id: string, role: AdminRoleValue) {
    return request(`/admin/users/${id}/role`, {
      method: 'PATCH',
      body: { role },
    });
  },

  async forcePasswordReset(id: string, sendEmail = true) {
    return request(`/admin/users/${id}/force-password-reset`, {
      method: 'POST',
      body: { sendEmail },
    });
  },

  async deleteUser(id: string) {
    return request(`/admin/users/${id}`, { method: 'DELETE' });
  },

  async getUserPointsLedger(id: string) {
    return request(`/admin/users/${id}/points`);
  },

  async voidPointsTransaction(txId: string, reason: string) {
    return request(`/admin/points/transactions/${txId}/void`, {
      method: 'POST',
      body: { reason },
    });
  },

  async recalculatePointsDryRun(userId?: string) {
    return request('/admin/points/recalculate-dry-run', {
      method: 'POST',
      body: userId ? { userId } : {},
    });
  },

  async listClubs(params?: { search?: string; page?: number; limit?: number }) {
    return request('/admin/clubs', { query: params });
  },

  async createClub(payload: {
    name: string;
    description?: string;
    city?: string;
    country?: string;
    isPrivate?: boolean;
  }) {
    return request('/admin/clubs', { method: 'POST', body: payload });
  },

  async updateClub(
    id: string,
    payload: {
      name?: string;
      description?: string;
      city?: string;
      country?: string;
      isPrivate?: boolean;
    }
  ) {
    return request(`/admin/clubs/${id}`, { method: 'PATCH', body: payload });
  },

  async deleteClub(id: string) {
    return request(`/admin/clubs/${id}`, { method: 'DELETE' });
  },

  async assignClubAdmin(clubId: string, userId: string) {
    return request(`/admin/clubs/${clubId}/admins`, {
      method: 'POST',
      body: { userId },
    });
  },

  async removeClubAdmin(clubId: string, userId: string) {
    return request(`/admin/clubs/${clubId}/admins/${userId}`, {
      method: 'DELETE',
    });
  },

  async listSports() {
    return request<any[]>('/admin/sports');
  },

  async createSport(payload: {
    name: string;
    label: string;
    icon: string;
    color: string;
    trackingMode: string;
    isActive: boolean;
  }) {
    return request('/admin/sports', { method: 'POST', body: payload });
  },

  async updateSport(
    id: string,
    payload: {
      label?: string;
      icon?: string;
      color?: string;
      trackingMode?: string;
      isActive?: boolean;
    }
  ) {
    return request(`/admin/sports/${id}`, { method: 'PATCH', body: payload });
  },

  async listReports(params?: {
    status?: ReportStatusValue;
    targetType?: ReportTargetValue;
    page?: number;
    limit?: number;
  }) {
    return request('/admin/reports', { query: params });
  },

  async reviewReport(id: string, status: ReportStatusValue, note?: string) {
    return request(`/admin/reports/${id}`, {
      method: 'PATCH',
      body: { status, note },
    });
  },

  async deleteReport(id: string) {
    return request(`/admin/reports/${id}`, { method: 'DELETE' });
  },

  async deleteContent(targetType: string, targetId: string) {
    const endpoint =
      targetType === 'POST'
        ? `/admin/posts/${targetId}`
        : targetType === 'COMMENT'
          ? `/admin/comments/${targetId}`
          : targetType === 'EVENT'
            ? `/admin/events/${targetId}`
            : targetType === 'MESSAGE'
              ? `/admin/chat/messages/${targetId}`
              : null;
    if (!endpoint) throw new Error(`Unsupported targetType: ${targetType}`);
    return request(endpoint, { method: 'DELETE' });
  },

  async listAuditLogs(params?: { action?: string; targetType?: string; page?: number; limit?: number }) {
    return request('/admin/audit-logs', { query: params });
  },

  async listFeedback(params?: { status?: string; category?: string; page?: number; limit?: number }) {
    return request('/admin/feedback', { query: params });
  },

  async updateFeedback(id: string, body: { status: string; adminNotes?: string }) {
    return request(`/admin/feedback/${id}`, { method: 'PATCH', body });
  },

  async listFeatures() {
    return request('/admin/features');
  },

  async updateFeature(
    key: string,
    body: {
      enabled?: boolean;
      rolloutPercent?: number;
      allowUserIds?: string[];
      denyUserIds?: string[];
      note?: string | null;
    }
  ) {
    return request(`/admin/features/${key}`, { method: 'PATCH', body });
  },

  async applyFeaturePreset(preset: 'MINIMAL' | 'STANDARD' | 'FULL', note?: string) {
    return request('/admin/features/preset', { method: 'POST', body: { preset, note } });
  },

  async resetFeatures() {
    return request('/admin/features/reset', { method: 'POST' });
  },
};
