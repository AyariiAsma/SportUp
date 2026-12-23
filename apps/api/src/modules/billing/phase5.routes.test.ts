import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { UserRole } from '@prisma/client';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import { ensureAllSportsSeeded } from '../../lib/sportResolver';
import { deleteUserAndRelatedData } from '../../lib/userDeletion';
import { pointsService } from '../points/points.service';
import { enableTestFeatures } from '../../lib/testFeatureHelper';

describe('Phase 5 Optional Premium: Free Safety/Basics, RevenueCat Webhooks, Route Builder, Extended History & Points Idempotency', () => {
  let app: FastifyInstance;
  let restoreFeatures: (() => Promise<void>) | null = null;
  const userIds: string[] = [];
  const prevWebhookSecret = process.env.REVENUECAT_WEBHOOK_SECRET;

  async function createUser(name: string, role: UserRole = UserRole.USER) {
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const passwordHash = await bcrypt.hash('TestPass123!', 10);
    const user = await prisma.user.create({
      data: {
        email: `p5_${suffix}@test.sportup.app`,
        username: `p5_${suffix}`,
        name,
        city: 'Tunis',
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
    process.env.REVENUECAT_WEBHOOK_SECRET = 'test_rc_webhook_secret';
    restoreFeatures = await enableTestFeatures(['premium', 'analytics', 'routeBuilder']);
    app = await buildServer();
    await app.ready();
    await ensureAllSportsSeeded(prisma);
  });

  after(async () => {
    await restoreFeatures?.();
    process.env.REVENUECAT_WEBHOOK_SECRET = prevWebhookSecret;
    await prisma.$transaction(async (tx) => {
      for (const id of userIds) {
        const exists = await tx.user.findUnique({ where: { id }, select: { id: true } });
        if (exists) await deleteUserAndRelatedData(tx, id);
      }
    });
    await app.close();
  });

  it('keeps tracking, privacy zones, and Live Beacon FREE while gating optional Pro analytics, route builder, and >90d history', async () => {
    const athlete = await createUser('Free Athlete');
    const trusted = await createUser('Trusted Contact');

    // 1. Billing status starts FREE
    const statusRes = await app.inject({
      method: 'GET',
      url: '/api/v1/billing/status',
      headers: { authorization: `Bearer ${athlete.token}` },
    });
    assert.equal(statusRes.statusCode, 200);
    assert.equal(JSON.parse(statusRes.body).data.isPremium, false);

    // 2. Safety & core features NEVER paywalled on FREE tier
    const zoneRes = await app.inject({
      method: 'POST',
      url: '/api/v1/privacy/zones',
      headers: { authorization: `Bearer ${athlete.token}` },
      payload: { name: 'Home', lat: 36.8, lng: 10.18, radiusM: 250 },
    });
    assert.equal(zoneRes.statusCode, 201);

    const beaconRes = await app.inject({
      method: 'POST',
      url: '/api/v1/beacon/start',
      headers: { authorization: `Bearer ${athlete.token}` },
      payload: { trustedUserIds: [trusted.user.id], expiresInMinutes: 60 },
    });
    assert.equal(beaconRes.statusCode, 201);

    // Seed one recent run + one 120-day-old run
    const now = new Date();
    const oldStart = new Date(now.getTime() - 120 * 86_400_000);
    await app.inject({
      method: 'POST',
      url: '/api/v1/runs/sync',
      headers: { authorization: `Bearer ${athlete.token}` },
      payload: {
        clientSessionId: crypto.randomUUID(),
        title: 'Recent Run',
        sportType: 'RUN',
        status: 'COMPLETED',
        distanceKm: 5,
        durationSec: 1500,
        avgPaceSec: 300,
        startTime: new Date(now.getTime() - 3600_000).toISOString(),
        endTime: now.toISOString(),
        route: [
          { latitude: 36.8, longitude: 10.18, altitude: 10, timestamp: now.getTime() - 3600_000 },
          { latitude: 36.82, longitude: 10.2, altitude: 20, timestamp: now.getTime() },
        ],
      },
    });
    await prisma.runSession.create({
      data: {
        userId: athlete.user.id,
        title: 'Archive 120d Old Run',
        sportType: 'RUN',
        status: 'COMPLETED',
        distanceKm: 8,
        durationSec: 2400,
        startTime: oldStart,
        endTime: new Date(oldStart.getTime() + 2400_000),
        route: [],
        splits: [],
      },
    });

    // FREE history shows recent run and signals truncation for >90d
    const freeHist = await app.inject({
      method: 'GET',
      url: '/api/v1/runs/my-runs',
      headers: { authorization: `Bearer ${athlete.token}` },
    });
    assert.equal(freeHist.statusCode, 200);
    const freeHistBody = JSON.parse(freeHist.body);
    assert.equal(freeHistBody.data.length, 1);
    assert.equal(freeHistBody.historyTruncated, true);
    assert.equal(freeHistBody.hiddenOlderCount, 1);

    // 3. Optional Pro features return 403 PREMIUM_REQUIRED on FREE tier
    const proInsightsDenied = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/premium-insights',
      headers: { authorization: `Bearer ${athlete.token}` },
    });
    assert.equal(proInsightsDenied.statusCode, 403);
    assert.equal(JSON.parse(proInsightsDenied.body).code, 'PREMIUM_REQUIRED');

    const routeDenied = await app.inject({
      method: 'POST',
      url: '/api/v1/custom-routes',
      headers: { authorization: `Bearer ${athlete.token}` },
      payload: {
        name: 'Tunis Lake Loop',
        sportType: 'RUN',
        waypoints: [
          { latitude: 36.81, longitude: 10.2 },
          { latitude: 36.83, longitude: 10.22 },
        ],
      },
    });
    assert.equal(routeDenied.statusCode, 403);

    // 4. Reject invalid RevenueCat webhook signature
    const badWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/webhooks/revenuecat',
      headers: { authorization: 'Bearer wrong_secret' },
      payload: { event: { type: 'INITIAL_PURCHASE', app_user_id: athlete.user.id } },
    });
    assert.equal(badWebhook.statusCode, 401);

    // 5. Valid RevenueCat INITIAL_PURCHASE unlocks optional Pro features & full history
    const goodWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/webhooks/revenuecat',
      headers: { authorization: 'Bearer test_rc_webhook_secret' },
      payload: {
        event: {
          type: 'INITIAL_PURCHASE',
          app_user_id: athlete.user.id,
          product_id: 'sportup_pro_annual',
          entitlement_ids: ['pro'],
          expiration_at_ms: Date.now() + 30 * 86_400_000,
          store: 'PLAY_STORE',
        },
      },
    });
    assert.equal(goodWebhook.statusCode, 200);

    const proHist = await app.inject({
      method: 'GET',
      url: '/api/v1/runs/my-runs',
      headers: { authorization: `Bearer ${athlete.token}` },
    });
    const proHistBody = JSON.parse(proHist.body);
    assert.equal(proHistBody.isPremium, true);
    assert.equal(proHistBody.data.length, 2);
    assert.equal(proHistBody.historyTruncated, false);

    const proInsights = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/premium-insights',
      headers: { authorization: `Bearer ${athlete.token}` },
    });
    assert.equal(proInsights.statusCode, 200);
    const insightsData = JSON.parse(proInsights.body).data;
    assert.ok(insightsData.acwrRatio > 0);
    assert.ok(insightsData.heatmapPoints.length >= 2);

    const routeCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/custom-routes',
      headers: { authorization: `Bearer ${athlete.token}` },
      payload: {
        name: 'Tunis Lake Loop',
        sportType: 'RUN',
        waypoints: [
          { latitude: 36.81, longitude: 10.2, altitude: 10 },
          { latitude: 36.83, longitude: 10.22, altitude: 25 },
        ],
      },
    });
    assert.equal(routeCreate.statusCode, 201);
    const createdRoute = JSON.parse(routeCreate.body).data;
    assert.ok(createdRoute.distanceKm > 2);

    const gpxRes = await app.inject({
      method: 'GET',
      url: `/api/v1/custom-routes/${createdRoute.id}/gpx`,
      headers: { authorization: `Bearer ${athlete.token}` },
    });
    assert.equal(gpxRes.statusCode, 200);
    assert.ok(gpxRes.body.includes('<gpx'));

    // 6. EXPIRATION webhook reverts tier cleanly to FREE
    await app.inject({
      method: 'POST',
      url: '/api/v1/billing/webhooks/revenuecat',
      headers: { authorization: 'Bearer test_rc_webhook_secret' },
      payload: {
        event: {
          type: 'EXPIRATION',
          app_user_id: athlete.user.id,
          expiration_at_ms: Date.now() - 1000,
        },
      },
    });
    const expiredStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/billing/status',
      headers: { authorization: `Bearer ${athlete.token}` },
    });
    assert.equal(JSON.parse(expiredStatus.body).data.isPremium, false);
  });

  it('supports SUPER_ADMIN premium grant/revoke with AuditLog and enforces points scoring idempotency', async () => {
    const user = await createUser('Comp User', UserRole.USER);
    const admin = await createUser('Billing Admin', UserRole.SUPER_ADMIN);

    const nonAdminRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${user.user.id}/premium`,
      headers: { authorization: `Bearer ${user.token}` },
      payload: { tier: 'PREMIUM' },
    });
    assert.equal(nonAdminRes.statusCode, 403);

    const grantRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${user.user.id}/premium`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { tier: 'PREMIUM', reason: 'Community Ambassador' },
    });
    assert.equal(grantRes.statusCode, 200);
    assert.equal(JSON.parse(grantRes.body).data.tier, 'PREMIUM');

    const audit = await prisma.auditLog.findFirst({
      where: { adminId: admin.user.id, action: 'GRANT_PREMIUM', targetId: user.user.id },
    });
    assert.ok(audit, 'Admin premium grant should write AuditLog');

    // Scoring / recalculation idempotency check
    const syncRes = await app.inject({
      method: 'POST',
      url: '/api/v1/runs/sync',
      headers: { authorization: `Bearer ${user.token}` },
      payload: {
        clientSessionId: crypto.randomUUID(),
        title: 'Idempotent Scoring Run',
        sportType: 'RUN',
        status: 'COMPLETED',
        distanceKm: 6,
        durationSec: 1800,
        avgPaceSec: 300,
        startTime: new Date(Date.now() - 1800_000).toISOString(),
        endTime: new Date().toISOString(),
      },
    });
    assert.equal(syncRes.statusCode, 201);
    const syncBody = JSON.parse(syncRes.body);
    const activityId = syncBody.data.id;
    const ptsBefore = syncBody.pointsAwarded;
    assert.ok(ptsBefore > 0);

    // Calling recordActivityPoints again for the same activity should not duplicate ledger points
    await pointsService.recordActivityPoints(activityId, undefined, { notify: false });
    await pointsService.recordActivityPoints(activityId, undefined, { notify: false });

    const ledgerSum = await prisma.pointsTransaction.aggregate({
      where: { userId: user.user.id, activityId, voidedAt: null },
      _sum: { points: true },
    });
    assert.equal(ledgerSum._sum.points, ptsBefore);
  });
});
