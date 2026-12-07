import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { ClubRole, UserRole } from '@prisma/client';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import { bootstrapAdminsFromEnv } from '../../lib/adminBootstrap';

describe('Phase 2: SUPER_ADMIN Role, RBAC, Moderation, AuditLog & Suspension', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];
  const createdClubIds: string[] = [];
  const createdSportIds: string[] = [];
  const createdPostIds: string[] = [];
  const createdEventIds: string[] = [];
  const createdConversationIds: string[] = [];
  const createdReportIds: string[] = [];
  const createdTxIds: string[] = [];

  async function createTestUser(opts?: { role?: UserRole; isActive?: boolean; password?: string }) {
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const email = `admintest_${suffix}@test.sportup.app`;
    const password = opts?.password || 'StrongPass123!';
    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email,
        name: `Test ${suffix}`,
        username: `usr_${suffix}`,
        passwordHash,
        role: opts?.role ?? UserRole.USER,
        isActive: opts?.isActive ?? true,
      },
    });
    createdUserIds.push(user.id);

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password },
    });
    const loginBody = loginRes.json();

    return {
      user,
      email,
      password,
      accessToken: loginBody?.data?.tokens?.accessToken as string,
      refreshToken: loginBody?.data?.tokens?.refreshToken as string,
    };
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer();
    await app.ready();
  });

  after(async () => {
    if (createdReportIds.length) {
      await prisma.report.deleteMany({ where: { id: { in: createdReportIds } } });
    }
    if (createdTxIds.length) {
      await prisma.pointsTransaction.deleteMany({ where: { id: { in: createdTxIds } } });
    }
    if (createdConversationIds.length) {
      await prisma.conversation.deleteMany({ where: { id: { in: createdConversationIds } } });
    }
    if (createdPostIds.length) {
      await prisma.post.deleteMany({ where: { id: { in: createdPostIds } } });
    }
    if (createdEventIds.length) {
      await prisma.event.deleteMany({ where: { id: { in: createdEventIds } } });
    }
    if (createdClubIds.length) {
      await prisma.club.deleteMany({ where: { id: { in: createdClubIds } } });
    }
    if (createdSportIds.length) {
      await prisma.sport.deleteMany({ where: { id: { in: createdSportIds } } });
    }
    if (createdUserIds.length) {
      await prisma.auditLog.deleteMany({
        where: { OR: [{ adminId: { in: createdUserIds } }, { targetId: { in: createdUserIds } }] },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app.close();
  });

  it('rejects non-admin USER with 403 on every /admin/* endpoint', async () => {
    const regular = await createTestUser({ role: UserRole.USER });
    const headers = { authorization: `Bearer ${regular.accessToken}` };

    const checks: Array<{ method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; url: string; payload?: any }> = [
      { method: 'GET', url: '/api/v1/admin/diagnostics/mail' },
      { method: 'GET', url: '/api/v1/admin/stats' },
      { method: 'GET', url: '/api/v1/admin/users' },
      { method: 'GET', url: `/api/v1/admin/users/${regular.user.id}` },
      { method: 'POST', url: `/api/v1/admin/users/${regular.user.id}/suspend`, payload: {} },
      { method: 'POST', url: `/api/v1/admin/users/${regular.user.id}/unsuspend` },
      { method: 'PATCH', url: `/api/v1/admin/users/${regular.user.id}/role`, payload: { role: 'SUPER_ADMIN' } },
      { method: 'POST', url: `/api/v1/admin/users/${regular.user.id}/force-password-reset`, payload: {} },
      { method: 'DELETE', url: `/api/v1/admin/users/${regular.user.id}` },
      { method: 'GET', url: '/api/v1/admin/clubs' },
      { method: 'POST', url: '/api/v1/admin/clubs', payload: { name: 'Blocked Club' } },
      { method: 'GET', url: '/api/v1/admin/sports' },
      {
        method: 'POST',
        url: '/api/v1/admin/sports',
        payload: { name: 'test_x', label: 'Test X', icon: 'activity', color: '#FF6B35', trackingMode: 'TIMER' },
      },
      { method: 'GET', url: '/api/v1/admin/reports' },
      { method: 'GET', url: `/api/v1/admin/users/${regular.user.id}/points` },
      { method: 'POST', url: '/api/v1/admin/points/recalculate-dry-run', payload: {} },
      { method: 'GET', url: '/api/v1/admin/audit-logs' },
    ];

    for (const req of checks) {
      const res = await app.inject({
        method: req.method,
        url: req.url,
        headers,
        payload: req.payload,
      });
      assert.equal(res.statusCode, 403, `Expected 403 on ${req.method} ${req.url}, got ${res.statusCode}`);
    }
  });

  it('rejects unauthenticated requests to /admin/stats with 401 and has no public make-admin endpoint', async () => {
    const unauthRes = await app.inject({ method: 'GET', url: '/api/v1/admin/stats' });
    assert.equal(unauthRes.statusCode, 401);

    const bogusPromote = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/make-admin',
      payload: { email: 'hacker@test.com' },
    });
    assert.equal(bogusPromote.statusCode, 404);
  });

  it('checks role directly in DB even if JWT was issued before admin demotion', async () => {
    const admin = await createTestUser({ role: UserRole.SUPER_ADMIN });

    const beforeRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/stats',
      headers: { authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(beforeRes.statusCode, 200);

    // Demote directly in DB while JWT token is still unexpired
    await prisma.user.update({
      where: { id: admin.user.id },
      data: { role: UserRole.USER },
    });

    const afterRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/stats',
      headers: { authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(afterRes.statusCode, 403);
  });

  it('suspends a user (revoking tokens, blocking login and refresh), writes AuditLog, and restores after unsuspend', async () => {
    const admin = await createTestUser({ role: UserRole.SUPER_ADMIN });
    const target = await createTestUser({ role: UserRole.USER });
    const headers = { authorization: `Bearer ${admin.accessToken}` };

    const suspendRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${target.user.id}/suspend`,
      headers,
      payload: { reason: 'Spam behavior' },
    });
    assert.equal(suspendRes.statusCode, 200);
    assert.equal(suspendRes.json().data.isActive, false);

    // Existing access token fails because tokenVersion incremented + isActive=false
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${target.accessToken}` },
    });
    assert.equal(meRes.statusCode, 401);

    // Refresh token blocked (either deleted -> 401 or user suspended -> 403)
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: target.refreshToken },
    });
    assert.ok([401, 403].includes(refreshRes.statusCode));

    // Login blocked with 403
    const blockedLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: target.email, password: target.password },
    });
    assert.equal(blockedLogin.statusCode, 403);

    // Audit log recorded SUSPEND_USER
    const logs = await prisma.auditLog.findMany({
      where: { adminId: admin.user.id, targetId: target.user.id, action: 'SUSPEND_USER' },
    });
    assert.equal(logs.length, 1);

    // Unsuspend user and verify login works again
    const unsuspendRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${target.user.id}/unsuspend`,
      headers,
    });
    assert.equal(unsuspendRes.statusCode, 200);

    const restoredLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: target.email, password: target.password },
    });
    assert.equal(restoredLogin.statusCode, 200);
  });

  it('supports club admin management, sport registry toggles, content moderation, points voiding + dry-run, and audit log viewer', async () => {
    const admin = await createTestUser({ role: UserRole.SUPER_ADMIN });
    const member = await createTestUser({ role: UserRole.USER });
    const headers = { authorization: `Bearer ${admin.accessToken}` };

    // 1. Club create, edit, assign admin, remove admin
    const clubRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/clubs',
      headers,
      payload: { name: `Phase2 Club ${Date.now()}`, city: 'Tunis', isPrivate: false },
    });
    assert.equal(clubRes.statusCode, 201);
    const clubId = clubRes.json().data.id as string;
    createdClubIds.push(clubId);

    const assignRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/clubs/${clubId}/admins`,
      headers,
      payload: { userId: member.user.id },
    });
    assert.equal(assignRes.statusCode, 200);
    assert.equal(assignRes.json().data.role, ClubRole.ADMIN);

    const removeClubAdminRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/admin/clubs/${clubId}/admins/${member.user.id}`,
      headers,
    });
    assert.equal(removeClubAdminRes.statusCode, 200);
    assert.equal(removeClubAdminRes.json().data.role, ClubRole.MEMBER);

    // 2. Sport create & toggle disable
    const sportSlug = `sport_${Date.now()}`;
    const sportRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/sports',
      headers,
      payload: {
        name: sportSlug,
        label: 'Test Padel',
        icon: 'activity',
        color: '#2AB7CA',
        trackingMode: 'MANUAL_SCORE',
        isActive: true,
      },
    });
    assert.equal(sportRes.statusCode, 201);
    const sportId = sportRes.json().data.id as string;
    createdSportIds.push(sportId);

    const disableSportRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/sports/${sportId}`,
      headers,
      payload: { isActive: false },
    });
    assert.equal(disableSportRes.statusCode, 200);
    assert.equal(disableSportRes.json().data.isActive, false);

    // 3. Content moderation: delete post + verify pending report resolved
    const post = await prisma.post.create({
      data: {
        authorId: member.user.id,
        sportId,
        content: 'Abusive test post',
      },
    });
    createdPostIds.push(post.id);

    const report = await prisma.report.create({
      data: {
        reporterId: admin.user.id,
        targetType: 'POST',
        targetId: post.id,
        reason: 'Offensive post',
      },
    });
    createdReportIds.push(report.id);

    const delPostRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/admin/posts/${post.id}`,
      headers,
    });
    assert.equal(delPostRes.statusCode, 200);

    const updatedReport = await prisma.report.findUnique({ where: { id: report.id } });
    assert.equal(updatedReport?.status, 'RESOLVED');

    // 4. Points ledger inspection, transaction voiding & recalculation dry-run
    const tx = await prisma.pointsTransaction.create({
      data: {
        userId: member.user.id,
        sportId,
        ruleKey: 'MANUAL_TEST',
        points: 150,
        quantity: 1,
        unitValue: 150,
        label: 'Test bonus',
      },
    });
    createdTxIds.push(tx.id);
    await prisma.user.update({ where: { id: member.user.id }, data: { rankScore: 150 } });

    const ledgerRes = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/users/${member.user.id}/points`,
      headers,
    });
    assert.equal(ledgerRes.statusCode, 200);
    assert.equal(ledgerRes.json().data.transactions.length, 1);

    const voidRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/points/transactions/${tx.id}/void`,
      headers,
      payload: { reason: 'Fraudulent telemetry' },
    });
    assert.equal(voidRes.statusCode, 200);
    assert.equal(voidRes.json().data.recomputedRankScore, 0);

    const dryRunRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/points/recalculate-dry-run',
      headers,
      payload: { userId: member.user.id },
    });
    assert.equal(dryRunRes.statusCode, 200);
    assert.equal(dryRunRes.json().data.dryRun, true);

    // 5. Audit log query endpoint returns recorded actions
    const auditRes = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/audit-logs?adminId=${admin.user.id}`,
      headers,
    });
    assert.equal(auditRes.statusCode, 200);
    assert.ok(auditRes.json().data.logs.length >= 4);
  });

  it('promotes matching accounts from ADMIN_EMAILS env via bootstrapAdminsFromEnv', async () => {
    const target = await createTestUser({ role: UserRole.USER });
    const prev = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = `someone-else@example.com, ${target.email.toUpperCase()} `;

    try {
      const promotedCount = await bootstrapAdminsFromEnv(prisma);
      assert.equal(promotedCount, 1);

      const refreshed = await prisma.user.findUnique({ where: { id: target.user.id } });
      assert.equal(refreshed?.role, UserRole.SUPER_ADMIN);
    } finally {
      if (prev === undefined) {
        delete process.env.ADMIN_EMAILS;
      } else {
        process.env.ADMIN_EMAILS = prev;
      }
    }
  });
});
