import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { UserRole } from '@prisma/client';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import { deleteUserAndRelatedData } from '../../lib/userDeletion';
import { invalidateFeatureFlagsCache } from '../../lib/featureFlags';
import { ensureFeatureFlagsSeeded } from '../../lib/featureFlagsSeed';

describe('Phase 2 Feature Flags API: Config, Per-Route Enforcement, Dependencies & Admin Audit', () => {
  let app: FastifyInstance;
  const userIds: string[] = [];
  let userToken: string;
  let userId: string;
  let adminToken: string;
  let adminId: string;

  async function createUser(name: string, role: UserRole) {
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const passwordHash = await bcrypt.hash('TestPass123!', 10);
    const user = await prisma.user.create({
      data: {
        email: `ff_${suffix}@test.sportup.app`,
        username: `ff_${suffix}`,
        name,
        role,
        passwordHash,
      },
    });
    userIds.push(user.id);
    const token = app.jwt.sign({ id: user.id, role: user.role, tokenVersion: 0 });
    return { user, token };
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    await ensureFeatureFlagsSeeded(prisma);
    invalidateFeatureFlagsCache();
    app = await buildServer();
    await app.ready();

    const regular = await createUser('Regular Athlete', UserRole.USER);
    userToken = regular.token;
    userId = regular.user.id;

    const admin = await createUser('Super Admin', UserRole.SUPER_ADMIN);
    adminToken = admin.token;
    adminId = admin.user.id;
  });

  after(async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/admin/features/reset',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    await prisma.auditLog.deleteMany({ where: { adminId } });
    await prisma.$transaction(async (tx) => {
      for (const id of userIds) {
        const exists = await tx.user.findUnique({ where: { id }, select: { id: true } });
        if (exists) await deleteUserAndRelatedData(tx, id);
      }
    });
    invalidateFeatureFlagsCache();
    await app.close();
  });

  it('rejects non-admin users with 403 and unauthenticated with 401 on all /admin/features routes', async () => {
    const endpoints: Array<{ method: 'GET' | 'PATCH' | 'POST'; url: string; payload?: unknown }> = [
      { method: 'GET', url: '/api/v1/admin/features' },
      { method: 'PATCH', url: '/api/v1/admin/features/clubs', payload: { enabled: false } },
      { method: 'POST', url: '/api/v1/admin/features/preset', payload: { preset: 'MINIMAL' } },
      { method: 'POST', url: '/api/v1/admin/features/reset' },
    ];

    for (const ep of endpoints) {
      const unauth = await app.inject({ method: ep.method, url: ep.url, payload: ep.payload as any });
      assert.equal(unauth.statusCode, 401);

      const nonAdmin = await app.inject({
        method: ep.method,
        url: ep.url,
        headers: { authorization: `Bearer ${userToken}` },
        payload: ep.payload as any,
      });
      assert.equal(nonAdmin.statusCode, 403);
    }
  });

  it('GET /config/features returns only auth for anonymous, full map + ETag/304 for authenticated, and invalidates on admin change', async () => {
    const anonRes = await app.inject({ method: 'GET', url: '/api/v1/config/features' });
    assert.equal(anonRes.statusCode, 200);
    const anonBody = anonRes.json();
    assert.equal(anonBody.data.authenticated, false);
    assert.deepEqual(Object.keys(anonBody.data.features), ['auth']);
    assert.equal(anonBody.data.features.auth, true);

    const authRes = await app.inject({
      method: 'GET',
      url: '/api/v1/config/features',
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(authRes.statusCode, 200);
    const etag1 = authRes.headers.etag as string;
    assert.ok(etag1);
    const authBody = authRes.json();
    assert.equal(authBody.data.authenticated, true);
    assert.equal(authBody.data.features.clubs, true);

    const notModRes = await app.inject({
      method: 'GET',
      url: '/api/v1/config/features',
      headers: { authorization: `Bearer ${userToken}`, 'if-none-match': etag1 },
    });
    assert.equal(notModRes.statusCode, 304);

    // Admin disables clubs -> cache invalidated -> new ETag
    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/features/clubs',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { enabled: false, note: 'Maintenance' },
    });
    assert.equal(patchRes.statusCode, 200);

    const authRes2 = await app.inject({
      method: 'GET',
      url: '/api/v1/config/features',
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(authRes2.statusCode, 200);
    assert.notEqual(authRes2.headers.etag, etag1);
    assert.equal(authRes2.json().data.features.clubs, false);

    // Reset back
    await app.inject({
      method: 'POST',
      url: '/api/v1/admin/features/reset',
      headers: { authorization: `Bearer ${adminToken}` },
    });
  });

  it('enforces per-route flags: disabling analytics returns 404 FEATURE_DISABLED on /dashboard but keeps goals, streaks & personal-records working', async () => {
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/features/analytics',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { enabled: false },
    });

    const dashRes = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/dashboard',
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(dashRes.statusCode, 404);
    assert.equal(dashRes.json().code, 'FEATURE_DISABLED');
    assert.equal(dashRes.json().feature, 'analytics');

    const [goalsRes, streaksRes, prsRes] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/v1/analytics/goals',
        headers: { authorization: `Bearer ${userToken}` },
      }),
      app.inject({
        method: 'GET',
        url: '/api/v1/analytics/streaks',
        headers: { authorization: `Bearer ${userToken}` },
      }),
      app.inject({
        method: 'GET',
        url: '/api/v1/analytics/personal-records',
        headers: { authorization: `Bearer ${userToken}` },
      }),
    ]);

    assert.equal(goalsRes.statusCode, 200);
    assert.equal(streaksRes.statusCode, 200);
    assert.equal(prsRes.statusCode, 200);
  });

  it('enforces hard dependencies on API routes, keeps soft-dependent parents working, rejects lockedOn disable, and writes AuditLog', async () => {
    // 1. Reject disabling lockedOn feature
    const lockedRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/features/liveBeacon',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { enabled: false },
    });
    assert.equal(lockedRes.statusCode, 400);
    assert.equal(lockedRes.json().code, 'LOCKED_FEATURE');

    // 2. Disabling points warns about hardDependents and blocks leaderboard + challenges
    const disablePointsRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/features/points',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { enabled: false },
    });
    assert.equal(disablePointsRes.statusCode, 200);
    const warnings = disablePointsRes.json().warnings;
    assert.ok(warnings?.hardDependents?.includes('leaderboard'));
    assert.ok(warnings?.hardDependents?.includes('challenges'));

    const lbRes = await app.inject({
      method: 'GET',
      url: '/api/v1/points/leaderboard',
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(lbRes.statusCode, 404);
    assert.equal(lbRes.json().code, 'FEATURE_DISABLED');

    // 3. Soft dependency: disabling chat must NOT disable partners
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/features/chat',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { enabled: false },
    });
    const partnersRes = await app.inject({
      method: 'GET',
      url: '/api/v1/partners',
      headers: { authorization: `Bearer ${userToken}` },
    });
    assert.equal(partnersRes.statusCode, 200);

    // 4. Verify AuditLog rows were written
    const logs = await prisma.auditLog.findMany({
      where: { adminId, targetType: 'FEATURE_FLAG' },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(logs.some((l) => l.action === 'UPDATE_FEATURE_FLAG' && l.targetId === 'points'));
    assert.ok(logs.some((l) => l.action === 'UPDATE_FEATURE_FLAG' && l.targetId === 'chat'));

    // 5. Rollout stability: 50% rollout gives identical result across calls for the same user
    await app.inject({
      method: 'POST',
      url: '/api/v1/admin/features/reset',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/features/clubs',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { enabled: true, rolloutPercent: 50 },
    });

    const firstCheck = (
      await app.inject({
        method: 'GET',
        url: '/api/v1/config/features',
        headers: { authorization: `Bearer ${userToken}` },
      })
    ).json().data.features.clubs;

    for (let i = 0; i < 4; i++) {
      const nextCheck = (
        await app.inject({
          method: 'GET',
          url: '/api/v1/config/features',
          headers: { authorization: `Bearer ${userToken}` },
        })
      ).json().data.features.clubs;
      assert.equal(nextCheck, firstCheck, `Rollout for user ${userId} must be stable`);
    }
  });
});
