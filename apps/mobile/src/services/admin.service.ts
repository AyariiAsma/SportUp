import { api } from './api';
import type { UserRole, ReportStatus, ReportTarget } from '@sportup/shared';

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

export const adminService = {
  async getMailDiagnostics(): Promise<MailDiagnostics> {
    const res = await api.get('/admin/diagnostics/mail');
    return res.data.data;
  },

  async getStats(): Promise<AdminStats> {
    const res = await api.get('/admin/stats');
    return res.data.data;
  },

  async listUsers(params?: {
    search?: string;
    role?: UserRole;
    isActive?: 'true' | 'false';
    page?: number;
  }) {
    const res = await api.get('/admin/users', { params });
    return res.data.data;
  },

  async getUser(id: string) {
    const res = await api.get(`/admin/users/${id}`);
    return res.data.data;
  },

  async suspendUser(id: string, reason?: string) {
    const res = await api.post(`/admin/users/${id}/suspend`, { reason });
    return res.data.data;
  },

  async unsuspendUser(id: string) {
    const res = await api.post(`/admin/users/${id}/unsuspend`);
    return res.data.data;
  },

  async changeUserRole(id: string, role: UserRole) {
    const res = await api.patch(`/admin/users/${id}/role`, { role });
    return res.data.data;
  },

  async forcePasswordReset(id: string, sendEmail = true) {
    const res = await api.post(`/admin/users/${id}/force-password-reset`, { sendEmail });
    return res.data.data;
  },

  async deleteUser(id: string) {
    const res = await api.delete(`/admin/users/${id}`);
    return res.data;
  },

  async getUserPointsLedger(id: string) {
    const res = await api.get(`/admin/users/${id}/points`);
    return res.data.data;
  },

  async voidPointsTransaction(txId: string, reason: string) {
    const res = await api.post(`/admin/points/transactions/${txId}/void`, { reason });
    return res.data.data;
  },

  async recalculatePointsDryRun(userId?: string) {
    const res = await api.post('/admin/points/recalculate-dry-run', userId ? { userId } : {});
    return res.data.data;
  },

  async listClubs(params?: { search?: string; page?: number }) {
    const res = await api.get('/admin/clubs', { params });
    return res.data.data;
  },

  async createClub(payload: any) {
    const res = await api.post('/admin/clubs', payload);
    return res.data.data;
  },

  async updateClub(id: string, payload: any) {
    const res = await api.patch(`/admin/clubs/${id}`, payload);
    return res.data.data;
  },

  async deleteClub(id: string) {
    const res = await api.delete(`/admin/clubs/${id}`);
    return res.data;
  },

  async assignClubAdmin(clubId: string, userId: string) {
    const res = await api.post(`/admin/clubs/${clubId}/admins`, { userId });
    return res.data.data;
  },

  async removeClubAdmin(clubId: string, userId: string) {
    const res = await api.delete(`/admin/clubs/${clubId}/admins/${userId}`);
    return res.data.data;
  },

  async getClubPolicy() {
    const res = await api.get('/admin/club-policy');
    return res.data.data as { clubCreationPolicy: 'ADMIN_ONLY' | 'ANY_USER_WITH_APPROVAL' };
  },

  async updateClubPolicy(clubCreationPolicy: 'ADMIN_ONLY' | 'ANY_USER_WITH_APPROVAL') {
    const res = await api.patch('/admin/club-policy', { clubCreationPolicy });
    return res.data.data;
  },

  async listClubRequests(status?: string) {
    const res = await api.get('/admin/club-requests', { params: status ? { status } : undefined });
    return res.data.data as any[];
  },

  async approveClubRequest(id: string, note?: string) {
    const res = await api.post(`/admin/club-requests/${id}/approve`, { note });
    return res.data.data;
  },

  async rejectClubRequest(id: string, note?: string) {
    const res = await api.post(`/admin/club-requests/${id}/reject`, { note });
    return res.data.data;
  },

  async listSports() {
    const res = await api.get('/admin/sports');
    return res.data.data;
  },

  async createSport(payload: any) {
    const res = await api.post('/admin/sports', payload);
    return res.data.data;
  },

  async updateSport(id: string, payload: any) {
    const res = await api.patch(`/admin/sports/${id}`, payload);
    return res.data.data;
  },

  async listReports(params?: { status?: ReportStatus; targetType?: ReportTarget; page?: number }) {
    const res = await api.get('/admin/reports', { params });
    return res.data.data;
  },

  async reviewReport(id: string, status: ReportStatus, note?: string) {
    const res = await api.patch(`/admin/reports/${id}`, { status, note });
    return res.data.data;
  },

  async deleteReport(id: string) {
    const res = await api.delete(`/admin/reports/${id}`);
    return res.data;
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
    const res = await api.delete(endpoint);
    return res.data;
  },

  async listAuditLogs(params?: { action?: string; targetType?: string; page?: number }) {
    const res = await api.get('/admin/audit-logs', { params });
    return res.data.data;
  },

  async listFeedback(params?: { status?: string; category?: string; page?: number }) {
    const res = await api.get('/admin/feedback', { params });
    return res.data.data;
  },

  async updateFeedback(id: string, body: { status: string; adminNotes?: string }) {
    const res = await api.patch(`/admin/feedback/${id}`, body);
    return res.data.data;
  },

  async listFeatures() {
    const res = await api.get('/admin/features');
    return res.data as {
      success: boolean;
      data: any[];
      presets: Record<'MINIMAL' | 'STANDARD' | 'FULL', Record<string, boolean>>;
    };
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
    const res = await api.patch(`/admin/features/${key}`, body);
    return res.data;
  },

  async applyFeaturePreset(preset: 'MINIMAL' | 'STANDARD' | 'FULL', note?: string) {
    const res = await api.post('/admin/features/preset', { preset, note });
    return res.data;
  },

  async resetFeatures() {
    const res = await api.post('/admin/features/reset');
    return res.data;
  },
};
