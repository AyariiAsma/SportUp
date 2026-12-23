import React, { useEffect, useState } from 'react';
import {
  Shield,
  Users,
  Flag,
  Activity,
  FileText,
  Award,
  Building2,
  Mail,
  LogOut,
  RefreshCw,
  Trash2,
  Ban,
  CheckCircle2,
  KeyRound,
  AlertTriangle,
  Plus,
  Search,
  Sliders,
} from 'lucide-react';
import { AdminFeaturesPanel } from './AdminFeaturesPanel';
import {
  adminApi,
  AdminApiError,
  AdminRoleValue,
  AdminSessionUser,
  AdminStats,
  getAdminApiBaseUrl,
  getStoredAdminToken,
  MailDiagnostics,
  ReportStatusValue,
  setAdminApiBaseUrl,
} from '../utils/adminApi';

type AdminSection = 'dashboard' | 'users' | 'clubs' | 'sports' | 'reports' | 'feedback' | 'features' | 'audit';

export const AdminView: React.FC = () => {
  const [sessionUser, setSessionUser] = useState<AdminSessionUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(!!getStoredAdminToken());
  const [authError, setAuthError] = useState<string | null>(null);

  // Login form state
  const [apiUrl, setApiUrl] = useState(getAdminApiBaseUrl());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Section & global status
  const [section, setSection] = useState<AdminSection>('dashboard');
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Dashboard
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [mailDiag, setMailDiag] = useState<MailDiagnostics | null>(null);
  const [dryRunResult, setDryRunResult] = useState<any | null>(null);

  // Users & Points
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | AdminRoleValue>('ALL');
  const [userActiveFilter, setUserActiveFilter] = useState<'ALL' | 'true' | 'false'>('ALL');
  const [users, setUsers] = useState<any[]>([]);
  const [selectedUserLedger, setSelectedUserLedger] = useState<any | null>(null);

  // Clubs
  const [clubSearch, setClubSearch] = useState('');
  const [clubs, setClubs] = useState<any[]>([]);
  const [newClub, setNewClub] = useState({
    name: '',
    description: '',
    city: '',
    country: 'Tunisia',
    isPrivate: false,
  });
  const [editingClubId, setEditingClubId] = useState<string | null>(null);
  const [editClubDraft, setEditClubDraft] = useState({
    name: '',
    description: '',
    city: '',
    isPrivate: false,
  });

  // Sports
  const [sports, setSports] = useState<any[]>([]);
  const [newSport, setNewSport] = useState({
    name: '',
    label: '',
    icon: 'activity',
    color: '#FF6B35',
    trackingMode: 'GPS',
    isActive: true,
  });

  // Reports
  const [reportStatusFilter, setReportStatusFilter] = useState<'ALL' | ReportStatusValue>('PENDING');
  const [reports, setReports] = useState<any[]>([]);

  // Audit Log
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Feedback Inbox
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState('ALL');
  const [feedbackItems, setFeedbackItems] = useState<any[]>([]);

  const notify = (msg: string, isError = false) => {
    if (isError) {
      setBannerError(msg);
      setBannerSuccess(null);
    } else {
      setBannerSuccess(msg);
      setBannerError(null);
    }
  };

  const handleApiError = (err: unknown) => {
    if (err instanceof AdminApiError) {
      if (err.status === 401) {
        setSessionUser(null);
      }
      notify(err.message, true);
    } else {
      notify(err instanceof Error ? err.message : 'Unexpected error', true);
    }
  };

  useEffect(() => {
    const token = getStoredAdminToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }
    adminApi
      .getMe()
      .then((me) => setSessionUser(me))
      .catch((err) => {
        setSessionUser(null);
        setAuthError(err?.message || 'Session expired');
      })
      .finally(() => setAuthLoading(false));
  }, []);

  const loadSectionData = async (target: AdminSection) => {
    if (!sessionUser || sessionUser.role !== 'SUPER_ADMIN') return;
    setBusy(true);
    try {
      if (target === 'dashboard') {
        const [s, m] = await Promise.all([adminApi.getStats(), adminApi.getMailDiagnostics()]);
        setStats(s);
        setMailDiag(m);
      } else if (target === 'users') {
        const res = await adminApi.listUsers({
          search: userSearch.trim() || undefined,
          role: userRoleFilter === 'ALL' ? undefined : userRoleFilter,
          isActive: userActiveFilter === 'ALL' ? undefined : userActiveFilter,
          limit: 50,
        });
        setUsers(res.users || []);
      } else if (target === 'clubs') {
        const res = await adminApi.listClubs({ search: clubSearch.trim() || undefined, limit: 50 });
        setClubs(res.clubs || []);
      } else if (target === 'sports') {
        const res = await adminApi.listSports();
        setSports(Array.isArray(res) ? res : []);
      } else if (target === 'reports') {
        const res = await adminApi.listReports({
          status: reportStatusFilter === 'ALL' ? undefined : reportStatusFilter,
          limit: 50,
        });
        setReports(res.reports || []);
      } else if (target === 'feedback') {
        const res = await adminApi.listFeedback({
          status: feedbackStatusFilter === 'ALL' ? undefined : feedbackStatusFilter,
          limit: 50,
        });
        setFeedbackItems(res.items || []);
      } else if (target === 'audit') {
        const res = await adminApi.listAuditLogs({
          action: auditActionFilter.trim() || undefined,
          limit: 60,
        });
        setAuditLogs(res.logs || []);
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (sessionUser?.role === 'SUPER_ADMIN') {
      loadSectionData(section);
    }
  }, [sessionUser, section, userRoleFilter, userActiveFilter, reportStatusFilter]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      setAdminApiBaseUrl(apiUrl);
      const { user } = await adminApi.login(email.trim(), password);
      const me = await adminApi.getMe();
      setSessionUser(me || user);
      setPassword('');
    } catch (err: any) {
      setAuthError(err?.message || 'Sign in failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    adminApi.logout();
    setSessionUser(null);
    setSelectedUserLedger(null);
  };

  // Loading state
  if (authLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center">
        <div className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-gray-300">
          <RefreshCw className="w-4 h-4 animate-spin text-[#FF6B35]" />
          <span>Verifying SUPER_ADMIN session...</span>
        </div>
      </div>
    );
  }

  // Login Gate
  if (!sessionUser) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="rounded-2xl bg-[#13263B] border border-white/10 p-6 shadow-xl">
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-11 h-11 rounded-xl bg-[#FF6B35]/20 border border-[#FF6B35]/40 flex items-center justify-center">
              <Shield className="w-6 h-6 text-[#FF6B35]" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">SportUp Admin Portal</h2>
              <p className="text-xs text-gray-400">Protected by DB-verified SUPER_ADMIN access</p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs">
              {authError}
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1">API Base URL</label>
              <input
                type="url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="http://localhost:3000/api/v1"
                required
                className="w-full px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FF6B35]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1">Admin Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@sportup.app"
                required
                className="w-full px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FF6B35]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white focus:outline-none focus:border-[#FF6B35]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#FF6B35] hover:bg-[#e85c29] text-white font-semibold text-sm transition-colors"
            >
              Sign In to Admin Panel
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Non-SUPER_ADMIN Gate
  if (sessionUser.role !== 'SUPER_ADMIN') {
    return (
      <div className="max-w-lg mx-auto px-4 py-14">
        <div className="rounded-2xl bg-[#13263B] border border-red-500/40 p-6 text-center">
          <AlertTriangle className="w-10 h-10 text-red-400 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-white mb-1">403 — Access Denied</h2>
          <p className="text-sm text-gray-300 mb-4">
            Signed in as <span className="font-semibold text-white">{sessionUser.email}</span> (role:{' '}
            <code className="px-1.5 py-0.5 rounded bg-black/30 text-xs">{sessionUser.role}</code>).
            Only accounts with <code className="px-1.5 py-0.5 rounded bg-black/30 text-xs">SUPER_ADMIN</code> can access the Web Admin Portal.
          </p>
          <button
            onClick={handleLogout}
            className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-white"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  // Action handlers with confirmation dialogs for destructive actions
  const runDryRecalc = async (userId?: string) => {
    setBusy(true);
    try {
      const res = await adminApi.recalculatePointsDryRun(userId);
      setDryRunResult(res);
      notify(`Dry-run completed across ${res.usersScanned} users (0 DB writes).`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSuspend = async (u: any) => {
    if (u.isActive) {
      const ok = window.confirm(`Suspend "${u.name}" (@${u.username})? Their sessions will be revoked immediately.`);
      if (!ok) return;
      const reason = window.prompt('Optional suspension reason:', 'Policy violation') || undefined;
      try {
        await adminApi.suspendUser(u.id, reason);
        notify(`Suspended @${u.username}`);
        loadSectionData('users');
      } catch (err) {
        handleApiError(err);
      }
    } else {
      if (!window.confirm(`Unsuspend "${u.name}" (@${u.username})?`)) return;
      try {
        await adminApi.unsuspendUser(u.id);
        notify(`Unsuspended @${u.username}`);
        loadSectionData('users');
      } catch (err) {
        handleApiError(err);
      }
    }
  };

  const handleChangeRole = async (u: any) => {
    const nextRole: AdminRoleValue = u.role === 'SUPER_ADMIN' ? 'USER' : 'SUPER_ADMIN';
    if (!window.confirm(`Change @${u.username} role from ${u.role} to ${nextRole}?`)) return;
    try {
      await adminApi.changeUserRole(u.id, nextRole);
      notify(`Updated @${u.username} role to ${nextRole}`);
      loadSectionData('users');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleForceReset = async (u: any) => {
    if (!window.confirm(`Invalidate all active sessions and force a password reset code for ${u.email}?`)) return;
    try {
      const res = await adminApi.forcePasswordReset(u.id, true);
      notify(`Sessions invalidated for @${u.username}. Email sent: ${res.emailSent ? 'yes' : 'no'}`);
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleDeleteUser = async (u: any) => {
    if (!window.confirm(`PERMANENTLY DELETE user "${u.name}" (${u.email})? This cannot be undone!`)) return;
    try {
      await adminApi.deleteUser(u.id);
      notify(`Deleted user @${u.username}`);
      if (selectedUserLedger?.user?.id === u.id) setSelectedUserLedger(null);
      loadSectionData('users');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleInspectLedger = async (u: any) => {
    try {
      const data = await adminApi.getUserPointsLedger(u.id);
      setSelectedUserLedger(data);
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleVoidTx = async (tx: any) => {
    const reason = window.prompt('Enter mandatory reason for voiding these points:');
    if (!reason || reason.trim().length < 2) return;
    if (!window.confirm(`Void ${tx.points} pts transaction (${tx.label || tx.sourceType})?`)) return;
    try {
      await adminApi.voidPointsTransaction(tx.id, reason.trim());
      notify('Transaction voided cleanly.');
      if (selectedUserLedger?.user?.id) {
        const refreshed = await adminApi.getUserPointsLedger(selectedUserLedger.user.id);
        setSelectedUserLedger(refreshed);
      }
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.createClub({
        name: newClub.name.trim(),
        description: newClub.description.trim() || undefined,
        city: newClub.city.trim() || undefined,
        country: newClub.country.trim() || 'Tunisia',
        isPrivate: newClub.isPrivate,
      });
      setNewClub({ name: '', description: '', city: '', country: 'Tunisia', isPrivate: false });
      notify('Club created.');
      loadSectionData('clubs');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleSaveClubEdit = async (clubId: string) => {
    try {
      await adminApi.updateClub(clubId, {
        name: editClubDraft.name.trim(),
        description: editClubDraft.description.trim() || undefined,
        city: editClubDraft.city.trim() || undefined,
        isPrivate: editClubDraft.isPrivate,
      });
      setEditingClubId(null);
      notify('Club updated.');
      loadSectionData('clubs');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleDeleteClub = async (club: any) => {
    if (!window.confirm(`Delete club "${club.name}" and all its memberships?`)) return;
    try {
      await adminApi.deleteClub(club.id);
      notify(`Deleted club ${club.name}`);
      loadSectionData('clubs');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleAssignClubAdmin = async (club: any) => {
    const userId = window.prompt(`Enter userId to promote as ADMIN of "${club.name}":`);
    if (!userId || !userId.trim()) return;
    try {
      await adminApi.assignClubAdmin(club.id, userId.trim());
      notify(`Assigned club admin to ${club.name}`);
      loadSectionData('clubs');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleRemoveClubAdmin = async (club: any, member: any) => {
    if (!window.confirm(`Demote @${member.user?.username || member.userId} from ADMIN to MEMBER in "${club.name}"?`)) {
      return;
    }
    try {
      await adminApi.removeClubAdmin(club.id, member.userId);
      notify('Club admin removed.');
      loadSectionData('clubs');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleCreateSport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.createSport({
        ...newSport,
        name: newSport.name.trim().toLowerCase(),
        label: newSport.label.trim(),
      });
      setNewSport({
        name: '',
        label: '',
        icon: 'activity',
        color: '#FF6B35',
        trackingMode: 'GPS',
        isActive: true,
      });
      notify('Sport created.');
      loadSectionData('sports');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleToggleSport = async (sport: any) => {
    const next = !sport.isActive;
    if (!window.confirm(`${next ? 'Enable' : 'Disable'} sport "${sport.label}" (${sport.name})?`)) return;
    try {
      await adminApi.updateSport(sport.id, { isActive: next });
      notify(`${sport.label} ${next ? 'enabled' : 'disabled'}`);
      loadSectionData('sports');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleReviewReport = async (report: any, status: ReportStatusValue) => {
    try {
      await adminApi.reviewReport(report.id, status);
      notify(`Report marked ${status}`);
      loadSectionData('reports');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleDeleteReportedContent = async (report: any) => {
    if (
      !window.confirm(
        `Delete target ${report.targetType} (${report.targetId}) AND mark pending reports resolved?`
      )
    ) {
      return;
    }
    try {
      await adminApi.deleteContent(report.targetType, report.targetId);
      notify(`Deleted ${report.targetType} content`);
      loadSectionData('reports');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleRemoveReport = async (report: any) => {
    if (!window.confirm(`Delete report row (${report.id})?`)) return;
    try {
      await adminApi.deleteReport(report.id);
      notify('Report removed.');
      loadSectionData('reports');
    } catch (err) {
      handleApiError(err);
    }
  };

  const tabs: { id: AdminSection; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <Shield className="w-4 h-4" /> },
    { id: 'users', label: 'Users & Points', icon: <Users className="w-4 h-4" /> },
    { id: 'clubs', label: 'Clubs', icon: <Building2 className="w-4 h-4" /> },
    { id: 'sports', label: 'Sports Registry', icon: <Activity className="w-4 h-4" /> },
    { id: 'reports', label: 'Moderation', icon: <Flag className="w-4 h-4" /> },
    { id: 'feedback', label: 'Feedback Inbox', icon: <Mail className="w-4 h-4" /> },
    { id: 'features', label: 'Features', icon: <Sliders className="w-4 h-4" /> },
    { id: 'audit', label: 'Audit Log', icon: <FileText className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-[#13263B] border border-white/10 rounded-2xl p-4">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-[#FF6B35]/20 border border-[#FF6B35]/40 flex items-center justify-center">
            <Shield className="w-5 h-5 text-[#FF6B35]" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">SportUp Super Admin Console</h1>
            <p className="text-xs text-gray-400">
              {sessionUser.email} • API: <span className="text-gray-300">{getAdminApiBaseUrl()}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => loadSectionData(section)}
            disabled={busy}
            className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-gray-200 border border-white/10"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={handleLogout}
            className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-xs font-semibold text-red-200 border border-red-500/30"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Banners */}
      {bannerError && (
        <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-sm flex justify-between items-center">
          <span>{bannerError}</span>
          <button onClick={() => setBannerError(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}
      {bannerSuccess && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-sm flex justify-between items-center">
          <span>{bannerSuccess}</span>
          <button onClick={() => setBannerSuccess(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setSection(t.id)}
            className={`inline-flex items-center space-x-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              section === t.id
                ? 'bg-[#FF6B35] text-white shadow-md shadow-orange-500/20'
                : 'bg-[#13263B] text-gray-300 border border-white/10 hover:text-white'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* DASHBOARD */}
      {section === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Total Users', value: stats?.usersCount ?? '—' },
              { label: 'Active Users', value: stats?.activeUsersCount ?? '—' },
              { label: 'Suspended Users', value: stats?.suspendedUsersCount ?? '—' },
              { label: 'Pending Reports', value: stats?.pendingReportsCount ?? '—' },
              { label: 'Activities', value: stats?.activitiesCount ?? '—' },
              { label: 'Events', value: stats?.eventsCount ?? '—' },
              { label: 'Clubs', value: stats?.clubsCount ?? '—' },
              { label: 'Posts', value: stats?.postsCount ?? '—' },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-2xl bg-[#13263B] border border-white/10 p-4"
              >
                <div className="text-xs text-gray-400 font-semibold">{card.label}</div>
                <div className="text-2xl font-extrabold text-white mt-1">{card.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[#13263B] border border-white/10 p-5 space-y-2">
              <div className="flex items-center space-x-2 text-white font-bold">
                <Mail className="w-4 h-4 text-[#FF6B35]" />
                <span>Mail Provider Diagnostics</span>
              </div>
              {mailDiag ? (
                <div className="text-sm text-gray-300 space-y-1">
                  <div>
                    Configured:{' '}
                    <span className={mailDiag.configured ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                      {mailDiag.configured ? 'YES' : 'NO'}
                    </span>
                  </div>
                  <div>Mode: <span className="font-mono text-white">{mailDiag.mode}</span></div>
                  <div>Sender: <span className="font-mono text-white">{mailDiag.from || '—'}</span></div>
                  {mailDiag.sandboxSender && (
                    <div className="text-xs text-amber-300">
                      Sandbox sender detected (`onboarding@resend.dev`) — external emails require verified domain!
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-gray-400">Loading diagnostics...</div>
              )}
            </div>

            <div className="rounded-2xl bg-[#13263B] border border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-white font-bold">
                  <Award className="w-4 h-4 text-[#FF6B35]" />
                  <span>Points Recalculation Dry-Run</span>
                </div>
                <button
                  onClick={() => runDryRecalc()}
                  className="px-3 py-1.5 rounded-lg bg-[#FF6B35] text-white text-xs font-semibold hover:bg-[#e85c29]"
                >
                  Run Dry-Run
                </button>
              </div>
              {dryRunResult ? (
                <div className="text-xs text-gray-300 space-y-1">
                  <div>Users scanned: {dryRunResult.usersScanned}</div>
                  <div className="max-h-32 overflow-y-auto space-y-1 pt-1">
                    {(dryRunResult.previewDeltas || []).slice(0, 8).map((d: any) => (
                      <div key={d.userId} className="flex justify-between bg-[#0D1B2A] px-2 py-1 rounded">
                        <span>@{d.username}</span>
                        <span>
                          {d.currentPoints} → {d.simulatedActivityPoints} ({d.delta >= 0 ? `+${d.delta}` : d.delta})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-gray-400">
                  Simulate recalculating all users&apos; points ledger without mutating stored totals.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* USERS & POINTS */}
      {section === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="flex flex-wrap gap-2 bg-[#13263B] border border-white/10 p-3 rounded-2xl">
              <div className="flex-1 min-w-[180px] flex items-center bg-[#0D1B2A] border border-white/10 rounded-xl px-3">
                <Search className="w-4 h-4 text-gray-400 mr-2" />
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadSectionData('users')}
                  placeholder="Search email, name, @username..."
                  className="w-full py-2 bg-transparent text-sm text-white focus:outline-none"
                />
              </div>
              <select
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/10 text-xs text-white"
              >
                <option value="ALL">All Roles</option>
                <option value="USER">USER</option>
                <option value="SUPER_ADMIN">SUPER_ADMIN</option>
              </select>
              <select
                value={userActiveFilter}
                onChange={(e) => setUserActiveFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/10 text-xs text-white"
              >
                <option value="ALL">All Status</option>
                <option value="true">Active</option>
                <option value="false">Suspended</option>
              </select>
              <button
                onClick={() => loadSectionData('users')}
                className="px-4 py-2 rounded-xl bg-[#FF6B35] text-white text-xs font-semibold"
              >
                Search
              </button>
            </div>

            <div className="space-y-3">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="rounded-2xl bg-[#13263B] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="font-bold text-white">{u.name}</span>
                      <span className="text-xs text-gray-400">@{u.username}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          u.role === 'SUPER_ADMIN'
                            ? 'bg-[#FF6B35]/20 text-[#FF6B35] border border-[#FF6B35]/40'
                            : 'bg-white/10 text-gray-300'
                        }`}
                      >
                        {u.role}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          u.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
                        }`}
                      >
                        {u.isActive ? 'ACTIVE' : 'SUSPENDED'}
                      </span>
                    </div>
                    <div className="text-xs text-gray-400 mt-1">
                      {u.email} • Points: <span className="text-white font-semibold">{u.rankScore}</span> • ID:{' '}
                      <code className="text-[11px]">{u.id}</code>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => handleInspectLedger(u)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white"
                      title="Inspect Points Ledger"
                    >
                      Ledger
                    </button>
                    <button
                      onClick={() => handleToggleSuspend(u)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                        u.isActive
                          ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                          : 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                      }`}
                    >
                      {u.isActive ? 'Suspend' : 'Unsuspend'}
                    </button>
                    <button
                      onClick={() => handleChangeRole(u)}
                      className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 text-sky-200 hover:bg-sky-500/30 text-xs font-semibold"
                    >
                      {u.role === 'SUPER_ADMIN' ? 'Demote' : 'Make Admin'}
                    </button>
                    <button
                      onClick={() => handleForceReset(u)}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-gray-200"
                      title="Force Password Reset"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteUser(u)}
                      className="p-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-200"
                      title="Delete User"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {users.length === 0 && <div className="text-sm text-gray-400">No users matched.</div>}
            </div>
          </div>

          {/* Points Ledger Drawer */}
          <div className="rounded-2xl bg-[#13263B] border border-white/10 p-4 h-fit">
            <h3 className="text-sm font-bold text-white mb-2 flex items-center space-x-2">
              <Award className="w-4 h-4 text-[#FF6B35]" />
              <span>User Points Ledger</span>
            </h3>
            {selectedUserLedger ? (
              <div className="space-y-3">
                <div className="text-xs text-gray-300">
                  User: <strong className="text-white">@{selectedUserLedger.user.username}</strong> • Score:{' '}
                  <strong className="text-[#FF6B35]">{selectedUserLedger.user.rankScore} pts</strong>
                </div>
                <div className="space-y-2 max-h-[420px] overflow-y-auto">
                  {(selectedUserLedger.transactions || []).map((tx: any) => (
                    <div
                      key={tx.id}
                      className={`p-2.5 rounded-xl border text-xs ${
                        tx.voidedAt
                          ? 'bg-red-950/20 border-red-500/20 opacity-65'
                          : 'bg-[#0D1B2A] border-white/10'
                      }`}
                    >
                      <div className="flex justify-between font-semibold">
                        <span className="text-white">{tx.sport?.label || 'Sport'}</span>
                        <span className={tx.voidedAt ? 'line-through text-gray-400' : 'text-[#FF6B35]'}>
                          +{tx.points} pts
                        </span>
                      </div>
                      <div className="text-gray-400 mt-0.5">{tx.label}</div>
                      {tx.voidedAt ? (
                        <div className="text-red-300 mt-1">
                          Voided at {new Date(tx.voidedAt).toLocaleString()}
                        </div>
                      ) : (
                        <button
                          onClick={() => handleVoidTx(tx)}
                          className="mt-1.5 text-[11px] text-amber-300 hover:underline"
                        >
                          Void Transaction
                        </button>
                      )}
                    </div>
                  ))}
                  {(selectedUserLedger.transactions || []).length === 0 && (
                    <div className="text-xs text-gray-400">No transactions yet.</div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-gray-400">Select &ldquo;Ledger&rdquo; on any user to inspect or void points.</p>
            )}
          </div>
        </div>
      )}

      {/* CLUBS */}
      {section === 'clubs' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleCreateClub}
            className="rounded-2xl bg-[#13263B] border border-white/10 p-5 space-y-3 h-fit"
          >
            <h3 className="text-sm font-bold text-white flex items-center space-x-2">
              <Plus className="w-4 h-4 text-[#FF6B35]" />
              <span>Create Club</span>
            </h3>
            <input
              required
              placeholder="Club Name"
              value={newClub.name}
              onChange={(e) => setNewClub((s) => ({ ...s, name: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white"
            />
            <textarea
              placeholder="Description"
              rows={2}
              value={newClub.description}
              onChange={(e) => setNewClub((s) => ({ ...s, description: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="City"
                value={newClub.city}
                onChange={(e) => setNewClub((s) => ({ ...s, city: e.target.value }))}
                className="px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white"
              />
              <input
                placeholder="Country"
                value={newClub.country}
                onChange={(e) => setNewClub((s) => ({ ...s, country: e.target.value }))}
                className="px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white"
              />
            </div>
            <label className="flex items-center space-x-2 text-xs text-gray-300">
              <input
                type="checkbox"
                checked={newClub.isPrivate}
                onChange={(e) => setNewClub((s) => ({ ...s, isPrivate: e.target.checked }))}
              />
              <span>Private Club</span>
            </label>
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-[#FF6B35] hover:bg-[#e85c29] text-white text-sm font-semibold"
            >
              Create Club
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            <div className="flex gap-2">
              <input
                value={clubSearch}
                onChange={(e) => setClubSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadSectionData('clubs')}
                placeholder="Search clubs..."
                className="flex-1 px-3 py-2 rounded-xl bg-[#13263B] border border-white/10 text-sm text-white"
              />
              <button
                onClick={() => loadSectionData('clubs')}
                className="px-4 py-2 rounded-xl bg-[#FF6B35] text-white text-xs font-semibold"
              >
                Filter
              </button>
            </div>
            {clubs.map((c) => (
              <div key={c.id} className="rounded-2xl bg-[#13263B] border border-white/10 p-4 space-y-2">
                {editingClubId === c.id ? (
                  <div className="space-y-2">
                    <input
                      value={editClubDraft.name}
                      onChange={(e) => setEditClubDraft((d) => ({ ...d, name: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0D1B2A] border border-white/15 text-sm text-white"
                    />
                    <input
                      value={editClubDraft.city}
                      onChange={(e) => setEditClubDraft((d) => ({ ...d, city: e.target.value }))}
                      placeholder="City"
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0D1B2A] border border-white/15 text-sm text-white"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleSaveClubEdit(c.id)}
                        className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 text-xs font-semibold"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => setEditingClubId(null)}
                        className="px-3 py-1 rounded-lg bg-white/10 text-gray-300 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="font-bold text-white">{c.name}</div>
                        <div className="text-xs text-gray-400">
                          {c.city || 'No city'} • {c.isPrivate ? 'Private' : 'Public'} • Members:{' '}
                          {c._count?.members ?? c.memberCount ?? 0}
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => {
                            setEditingClubId(c.id);
                            setEditClubDraft({
                              name: c.name || '',
                              description: c.description || '',
                              city: c.city || '',
                              isPrivate: !!c.isPrivate,
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white/10 text-xs text-white"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleAssignClubAdmin(c)}
                          className="px-2.5 py-1 rounded-lg bg-sky-500/20 text-sky-200 text-xs"
                        >
                          + Admin
                        </button>
                        <button
                          onClick={() => handleDeleteClub(c)}
                          className="p-1.5 rounded-lg bg-red-500/20 text-red-200"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {(c.members || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {c.members.map((m: any) => (
                          <button
                            key={m.id}
                            onClick={() => handleRemoveClubAdmin(c, m)}
                            className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-gray-200 hover:bg-red-500/20"
                            title="Click to remove club admin role"
                          >
                            {m.role}: @{m.user?.username || m.userId} ×
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SPORTS */}
      {section === 'sports' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleCreateSport}
            className="rounded-2xl bg-[#13263B] border border-white/10 p-5 space-y-3 h-fit"
          >
            <h3 className="text-sm font-bold text-white">Add Sport Registry Entry</h3>
            <input
              required
              placeholder="Slug (e.g. padel)"
              value={newSport.name}
              onChange={(e) => setNewSport((s) => ({ ...s, name: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white"
            />
            <input
              required
              placeholder="Display Label (e.g. Padel)"
              value={newSport.label}
              onChange={(e) => setNewSport((s) => ({ ...s, label: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Icon (e.g. activity)"
                value={newSport.icon}
                onChange={(e) => setNewSport((s) => ({ ...s, icon: e.target.value }))}
                className="px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white"
              />
              <input
                placeholder="#FF6B35"
                value={newSport.color}
                onChange={(e) => setNewSport((s) => ({ ...s, color: e.target.value }))}
                className="px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white"
              />
            </div>
            <select
              value={newSport.trackingMode}
              onChange={(e) => setNewSport((s) => ({ ...s, trackingMode: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-[#0D1B2A] border border-white/15 text-sm text-white"
            >
              <option value="GPS">GPS</option>
              <option value="TIMER">TIMER</option>
              <option value="MANUAL_SCORE">MANUAL_SCORE</option>
            </select>
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-[#FF6B35] hover:bg-[#e85c29] text-white text-sm font-semibold"
            >
              Create Sport
            </button>
          </form>

          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 h-fit">
            {sports.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl bg-[#13263B] border border-white/10 p-4 flex items-center justify-between"
              >
                <div>
                  <div className="font-bold text-white flex items-center space-x-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block"
                      style={{ backgroundColor: s.color || '#FF6B35' }}
                    />
                    <span>{s.label}</span>
                  </div>
                  <div className="text-xs text-gray-400">
                    slug: <code>{s.name}</code> • {s.trackingMode}
                  </div>
                </div>
                <button
                  onClick={() => handleToggleSport(s)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                    s.isActive
                      ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                      : 'bg-gray-500/20 text-gray-300 hover:bg-gray-500/30'
                  }`}
                >
                  {s.isActive ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODERATION REPORTS */}
      {section === 'reports' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            {(['PENDING', 'RESOLVED', 'DISMISSED', 'ALL'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setReportStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                  reportStatusFilter === st
                    ? 'bg-[#FF6B35] text-white'
                    : 'bg-[#13263B] text-gray-300 border border-white/10'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {reports.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl bg-[#13263B] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#FF6B35]/20 text-[#FF6B35]">
                      {r.targetType}
                    </span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-white/10 text-gray-200">
                      {r.status}
                    </span>
                    <span className="text-xs text-gray-400">
                      by @{r.reporter?.username || 'unknown'}
                    </span>
                  </div>
                  <div className="text-sm text-white mt-1">{r.reason}</div>
                  <div className="text-xs text-gray-400">Target ID: {r.targetId}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handleReviewReport(r, 'RESOLVED')}
                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-200 text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Resolve</span>
                  </button>
                  <button
                    onClick={() => handleReviewReport(r, 'DISMISSED')}
                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-white/10 text-gray-200 text-xs"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Dismiss</span>
                  </button>
                  {['POST', 'COMMENT', 'EVENT', 'MESSAGE'].includes(r.targetType) && (
                    <button
                      onClick={() => handleDeleteReportedContent(r)}
                      className="px-2.5 py-1.5 rounded-lg bg-red-500/20 text-red-200 text-xs font-semibold"
                    >
                      Delete {r.targetType}
                    </button>
                  )}
                  <button
                    onClick={() => handleRemoveReport(r)}
                    className="p-1.5 rounded-lg bg-white/5 text-gray-400 hover:text-red-300"
                    title="Delete report"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {reports.length === 0 && <div className="text-sm text-gray-400">No reports found.</div>}
          </div>
        </div>
      )}

      {/* FEEDBACK INBOX */}
      {section === 'feedback' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 items-center">
            {['ALL', 'NEW', 'IN_REVIEW', 'RESOLVED', 'CLOSED'].map((st) => (
              <button
                key={st}
                onClick={() => {
                  setFeedbackStatusFilter(st);
                  setTimeout(() => loadSectionData('feedback'), 0);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  feedbackStatusFilter === st
                    ? 'bg-[#FF6B35] text-white'
                    : 'bg-[#13263B] text-gray-300'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <div className="space-y-2">
            {feedbackItems.map((fb) => (
              <div
                key={fb.id}
                className="rounded-xl bg-[#13263B] border border-white/10 p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center space-x-2 text-xs">
                    <span className="px-2 py-0.5 rounded bg-[#FF6B35]/20 text-[#FF6B35] font-bold">
                      {fb.category}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/10 text-gray-200 font-semibold">
                      {fb.status}
                    </span>
                    <span className="text-gray-400">
                      {fb.user?.email || fb.userId} · {new Date(fb.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white">{fb.subject}</div>
                  <div className="text-xs text-gray-300">{fb.message}</div>
                  {fb.adminNotes && (
                    <div className="text-xs text-emerald-300">Note: {fb.adminNotes}</div>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={async () => {
                      await adminApi.updateFeedback(fb.id, { status: 'IN_REVIEW' });
                      notify('Marked IN_REVIEW');
                      loadSectionData('feedback');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/10 text-xs text-gray-200"
                  >
                    In Review
                  </button>
                  <button
                    onClick={async () => {
                      const note = window.prompt('Optional reply shown to user:', fb.adminNotes || '') ?? undefined;
                      await adminApi.updateFeedback(fb.id, { status: 'RESOLVED', adminNotes: note });
                      notify('Feedback resolved');
                      loadSectionData('feedback');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-xs text-emerald-200 font-semibold"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
            {feedbackItems.length === 0 && (
              <div className="text-sm text-gray-400">No feedback tickets found.</div>
            )}
          </div>
        </div>
      )}

      {/* FEATURE FLAGS */}
      {section === 'features' && (
        <AdminFeaturesPanel onNotify={notify} onError={handleApiError} />
      )}

      {/* AUDIT LOG */}
      {section === 'audit' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadSectionData('audit')}
              placeholder="Filter action (e.g. SUSPEND_USER, DELETE_POST)..."
              className="flex-1 px-3 py-2 rounded-xl bg-[#13263B] border border-white/10 text-sm text-white"
            />
            <button
              onClick={() => loadSectionData('audit')}
              className="px-4 py-2 rounded-xl bg-[#FF6B35] text-white text-xs font-semibold"
            >
              Filter
            </button>
          </div>
          <div className="space-y-2">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl bg-[#13263B] border border-white/10 p-3 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-[#FF6B35]">{log.action}</span>
                    <span className="text-gray-300">
                      {log.targetType} / <code>{log.targetId}</code>
                    </span>
                  </div>
                  <div className="text-gray-400">
                    {log.admin?.email || log.adminId} • {new Date(log.createdAt).toLocaleString()}
                  </div>
                </div>
                {(log.before || log.after) && (
                  <pre className="text-[11px] bg-[#0D1B2A] p-2 rounded-lg text-gray-300 overflow-x-auto">
                    {JSON.stringify({ before: log.before, after: log.after })}
                  </pre>
                )}
              </div>
            ))}
            {auditLogs.length === 0 && <div className="text-sm text-gray-400">No audit entries yet.</div>}
          </div>
        </div>
      )}
    </div>
  );
};
