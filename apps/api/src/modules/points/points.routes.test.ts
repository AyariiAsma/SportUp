import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { FastifyInstance } from 'fastify';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import { SportActivityType, ActivityVisibility } from '@sportup/shared';
import { recalculateAllPoints } from '../../scripts/recalculatePoints';
import crypto from 'node:crypto';

describe('Per-Sport Points Ledger & Leaderboard API', () => {
  let app: FastifyInstance;
  let authToken: string;
  let testUserId: string;
  let createdActivityId: string;
  const ts = Date.now();

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer();
    await app.ready();

    const user = await prisma.user.create({
      data: {
        email: `points_tester_${ts}@test.sportup.app`,
        name: 'Points Tester',
        username: `points_tester_${ts}`,
        totalDistanceKm: 0,
      },
    });
    testUserId = user.id;
    authToken = app.jwt.sign({ id: user.id, email: user.email });
  });

  after(async () => {
    if (testUserId) {
      await prisma.pointsTransaction.deleteMany({ where: { userId: testUserId } });
      await prisma.notification.deleteMany({ where: { userId: testUserId } });
      await prisma.post.deleteMany({ where: { authorId: testUserId } });
      await prisma.runSession.deleteMany({ where: { userId: testUserId } });
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
    if (app) await app.close();
    await prisma.$disconnect();
    setTimeout(() => process.exit(0), 100);
  });

  it('awards running points on activity sync and returns breakdown', async () => {
    const start = new Date(Date.now() - 1800 * 1000).toISOString();
    const end = new Date().toISOString();

    const syncRes = await app.inject({
      method: 'POST',
      url: '/api/v1/runs/sync',
      headers: { authorization: `Bearer ${authToken}` },
      payload: {
        clientSessionId: crypto.randomUUID(),
        title: 'Afternoon 5.2km Jog',
        sportType: SportActivityType.RUN,
        visibility: ActivityVisibility.ONLY_ME,
        distanceKm: 5.2,
        durationSec: 1800,
        avgPaceSec: 346,
        avgSpeedKmh: 10.4,
        startTime: start,
        endTime: end,
        route: [],
        splits: [],
      },
    });

    assert.equal(syncRes.statusCode, 201);
    const syncBody = JSON.parse(syncRes.body);
    createdActivityId = syncBody.data.id;
    assert.equal(syncBody.success, true);
    // 5.2 km * 10 = 52 + 10 (first run unlocks Personal Record) = 62
    assert.equal(syncBody.pointsAwarded, 62);

    // Fetch breakdown endpoint
    const breakdownRes = await app.inject({
      method: 'GET',
      url: `/api/v1/activities/${createdActivityId}/points`,
      headers: { authorization: `Bearer ${authToken}` },
    });
    assert.equal(breakdownRes.statusCode, 200);
    const bdBody = JSON.parse(breakdownRes.body);
    assert.equal(bdBody.data.totalPoints, 62);
    assert.equal(bdBody.data.lineItems.length, 2);
    assert.equal(bdBody.data.lineItems[0].ruleKey, 'BASE_DISTANCE');
    assert.equal(bdBody.data.lineItems[1].ruleKey, 'PERSONAL_RECORD');
  });

  it('returns per-sport summary and history via /me/points and /me/points/history', async () => {
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/me/points?sportId=running',
      headers: { authorization: `Bearer ${authToken}` },
    });
    assert.equal(meRes.statusCode, 200);
    const meBody = JSON.parse(meRes.body);
    assert.equal(meBody.data.selectedSport.points, 62);
    assert.equal(meBody.data.selectedSport.level, 'BEGINNER');

    const histRes = await app.inject({
      method: 'GET',
      url: '/api/v1/me/points/history?sportId=running',
      headers: { authorization: `Bearer ${authToken}` },
    });
    assert.equal(histRes.statusCode, 200);
    const histBody = JSON.parse(histRes.body);
    assert.ok(histBody.data.length >= 2);
  });

  it('voids old transactions and recomputes when editing an activity', async () => {
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/runs/${createdActivityId}`,
      headers: { authorization: `Bearer ${authToken}` },
      payload: {
        distanceKm: 8.0,
        avgSpeedKmh: 10.0,
        durationSec: 2880,
      },
    });
    assert.equal(patchRes.statusCode, 200);
    const patchBody = JSON.parse(patchRes.body);
    // 8.0 km * 10 = 80 + 10 PR = 90
    assert.equal(patchBody.pointsAwarded, 90);

    const allTxs = await prisma.pointsTransaction.findMany({
      where: { activityId: createdActivityId },
    });
    const active = allTxs.filter((t) => t.voidedAt === null);
    const voided = allTxs.filter((t) => t.voidedAt !== null);
    assert.equal(active.length, 2);
    assert.equal(active.reduce((s, t) => s + t.points, 0), 90);
    assert.equal(voided.length, 2);
    assert.equal(voided.reduce((s, t) => s + t.points, 0), 62);
  });

  it('filters leaderboard by sport and period and pins myRank', async () => {
    const lbRes = await app.inject({
      method: 'GET',
      url: '/api/v1/leaderboard?sportId=running&period=week&scope=global',
      headers: { authorization: `Bearer ${authToken}` },
    });
    assert.equal(lbRes.statusCode, 200);
    const lbBody = JSON.parse(lbRes.body);
    assert.equal(lbBody.success, true);
    assert.ok(Array.isArray(lbBody.data));
    assert.ok(lbBody.myRank);
    assert.equal(lbBody.myRank.id, testUserId);
    assert.equal(lbBody.myRank.points, 90);
  });

  it('runs recalculation dry-run idempotently without mutating rows', async () => {
    const run1 = await recalculateAllPoints({ dryRun: true, client: prisma });
    const run2 = await recalculateAllPoints({ dryRun: true, client: prisma });
    assert.equal(run1.transactionsCreated, run2.transactionsCreated);
    assert.equal(run1.usersChanged, run2.usersChanged);
  });

  it('voids points when deleting an activity', async () => {
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/runs/${createdActivityId}`,
      headers: { authorization: `Bearer ${authToken}` },
    });
    assert.equal(delRes.statusCode, 200);

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/me/points?sportId=running',
      headers: { authorization: `Bearer ${authToken}` },
    });
    const meBody = JSON.parse(meRes.body);
    assert.equal(meBody.data.selectedSport.points, 0);
  });
});
