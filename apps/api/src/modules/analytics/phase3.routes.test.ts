import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import { ensureAllSportsSeeded } from '../../lib/sportResolver';
import { deleteUserAndRelatedData } from '../../lib/userDeletion';
import { canDispatchPushToUser, isWithinQuietHours } from '../../lib/push';
import { enableTestFeatures } from '../../lib/testFeatureHelper';

describe('Phase 3 Retention: Goals/Streaks, Challenges/Badges/Ledger, Weekly Recap, Quiet Hours & Kudos', () => {
  let app: FastifyInstance;
  let restoreFeatures: (() => Promise<void>) | null = null;
  const userIds: string[] = [];
  const clubIds: string[] = [];
  let runningSportId: string;

  async function createUser(name: string) {
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const passwordHash = await bcrypt.hash('TestPass123!', 10);
    const user = await prisma.user.create({
      data: {
        email: `p3_${suffix}@test.sportup.app`,
        username: `p3_${suffix}`,
        name,
        city: 'Tunis',
        passwordHash,
      },
    });
    userIds.push(user.id);
    const token = app.jwt.sign({ id: user.id, role: user.role, tokenVersion: 0 });
    return { user, token };
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    restoreFeatures = await enableTestFeatures(['analytics', 'goals', 'challenges', 'weeklyRecap', 'kudos']);
    app = await buildServer();
    await app.ready();
    await ensureAllSportsSeeded(prisma);
    const sport = await prisma.sport.findUniqueOrThrow({ where: { name: 'running' } });
    runningSportId = sport.id;
  });

  after(async () => {
    await restoreFeatures?.();
    if (clubIds.length) {
      await prisma.clubMember.deleteMany({ where: { clubId: { in: clubIds } } });
      await prisma.club.deleteMany({ where: { id: { in: clubIds } } });
    }
    await prisma.$transaction(async (tx) => {
      for (const id of userIds) {
        const exists = await tx.user.findUnique({ where: { id }, select: { id: true } });
        if (exists) await deleteUserAndRelatedData(tx, id);
      }
    });
    await app.close();
  });

  it('tracks per-sport goals, multi-day streaks, ownership-checked goal deletion, and 1-tap kudos', async () => {
    const athlete = await createUser('Goals Athlete');
    const admirer = await createUser('Kudos Admirer');

    const now = new Date();
    const weekStart = new Date(now.getTime() - 6 * 86_400_000);
    const weekEnd = new Date(now.getTime() + 86_400_000);

    // Create a RUN goal (10 km) and a RIDE goal (50 km)
    const runGoalRes = await app.inject({
      method: 'POST',
      url: '/api/v1/analytics/goals',
      headers: { authorization: `Bearer ${athlete.token}` },
      payload: {
        sportType: 'RUN',
        period: 'WEEKLY',
        targetType: 'DISTANCE_KM',
        targetValue: 10,
        startDate: weekStart.toISOString(),
        endDate: weekEnd.toISOString(),
      },
    });
    assert.equal(runGoalRes.statusCode, 201);
    const runGoalId = JSON.parse(runGoalRes.body).data.id;

    // Sync 3 consecutive days of runs totaling 11.5 km (with an early-bird start hour 06:15 UTC)
    let latestRunId = '';
    for (let d = 2; d >= 0; d--) {
      const start = new Date(now);
      start.setUTCDate(now.getUTCDate() - d);
      start.setUTCHours(6, 15, 0, 0);
      const syncRes = await app.inject({
        method: 'POST',
        url: '/api/v1/runs/sync',
        headers: { authorization: `Bearer ${athlete.token}` },
        payload: {
          clientSessionId: crypto.randomUUID(),
          title: `Morning Run Day -${d}`,
          sportType: 'RUN',
          status: 'COMPLETED',
          distanceKm: d === 0 ? 5.5 : 3.0,
          durationSec: 1800,
          avgPaceSec: 320,
          startTime: start.toISOString(),
          endTime: new Date(start.getTime() + 1800_000).toISOString(),
          route: [
            { latitude: 36.8, longitude: 10.18, altitude: 12, timestamp: start.getTime() },
            { latitude: 36.81, longitude: 10.19, altitude: 28, timestamp: start.getTime() + 600_000 },
          ],
        },
      });
      assert.equal(syncRes.statusCode, 201);
      const body = JSON.parse(syncRes.body);
      latestRunId = body.data.id;
      if (d === 0) {
        const badgeKeys = (body.newBadges || []).map((b: any) => b.badgeKey);
        assert.ok(badgeKeys.includes('FIRST_5K'), 'Should award FIRST_5K badge on 5.5km run');
      } else if (d === 2) {
        const badgeKeys = (body.newBadges || []).map((b: any) => b.badgeKey);
        assert.ok(badgeKeys.includes('EARLY_BIRD'), 'Should award EARLY_BIRD badge on 06:15 run');
      }
    }

    // Check goals + streaks endpoint filtered by RUN
    const goalsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/goals?sportType=RUN',
      headers: { authorization: `Bearer ${athlete.token}` },
    });
    assert.equal(goalsRes.statusCode, 200);
    const goalsBody = JSON.parse(goalsRes.body);
    assert.equal(goalsBody.data.length, 1);
    assert.equal(goalsBody.data[0].isCompleted, true);
    assert.ok(goalsBody.data[0].currentValue >= 11.5);
    assert.equal(goalsBody.streaks.currentDayStreak, 3);
    assert.ok(goalsBody.streaks.perSport.some((s: any) => s.sportType === 'RUN' && s.currentDayStreak === 3));

    // Ownership check on goal delete: another user gets 404
    const badDel = await app.inject({
      method: 'DELETE',
      url: `/api/v1/analytics/goals/${runGoalId}`,
      headers: { authorization: `Bearer ${admirer.token}` },
    });
    assert.equal(badDel.statusCode, 404);

    // Owner deletes goal cleanly
    const goodDel = await app.inject({
      method: 'DELETE',
      url: `/api/v1/analytics/goals/${runGoalId}`,
      headers: { authorization: `Bearer ${athlete.token}` },
    });
    assert.equal(goodDel.statusCode, 200);

    // 1-tap Kudos creates notification + exposes kudosCount & hasKudos on GET /runs/:id
    const kudosRes = await app.inject({
      method: 'POST',
      url: `/api/v1/runs/${latestRunId}/kudos`,
      headers: { authorization: `Bearer ${admirer.token}` },
    });
    assert.equal(kudosRes.statusCode, 201);
    assert.deepEqual(JSON.parse(kudosRes.body).data, { hasKudos: true, count: 1 });

    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/v1/runs/${latestRunId}`,
      headers: { authorization: `Bearer ${admirer.token}` },
    });
    assert.equal(detailRes.statusCode, 200);
    const detail = JSON.parse(detailRes.body).data;
    assert.equal(detail.kudosCount, 1);
    assert.equal(detail.hasKudos, true);

    const kudosNotif = await prisma.notification.findFirst({
      where: { userId: athlete.user.id, type: 'ACTIVITY_KUDOS' },
    });
    assert.ok(kudosNotif, 'Kudos should create ACTIVITY_KUDOS notification');
  });

  it('tracks WEEKLY_STREAK challenges, 7-day streak badge, and transparent points ledger summary', async () => {
    const runner = await createUser('Challenge Runner');

    // Join seeded 5K streak challenge (or ensure seeded first)
    const listRes = await app.inject({
      method: 'GET',
      url: '/api/v1/challenges',
      headers: { authorization: `Bearer ${runner.token}` },
    });
    assert.equal(listRes.statusCode, 200);
    const fiveKChallenge = JSON.parse(listRes.body).data.find(
      (c: any) => c.type === 'WEEKLY_STREAK'
    );
    assert.ok(fiveKChallenge, 'Starter WEEKLY_STREAK challenge should be available');

    const joinRes = await app.inject({
      method: 'POST',
      url: `/api/v1/challenges/${fiveKChallenge.id}/join`,
      headers: { authorization: `Bearer ${runner.token}` },
    });
    assert.equal(joinRes.statusCode, 201);

    // Sync 7 consecutive days (>= 5km on at least 3 days)
    const now = new Date();
    let awarded7DayBadge = false;
    for (let d = 6; d >= 0; d--) {
      const start = new Date(now);
      start.setUTCDate(now.getUTCDate() - d);
      start.setUTCHours(18, 0, 0, 0);
      const syncRes = await app.inject({
        method: 'POST',
        url: '/api/v1/runs/sync',
        headers: { authorization: `Bearer ${runner.token}` },
        payload: {
          clientSessionId: crypto.randomUUID(),
          title: `Streak Day -${d}`,
          sportType: 'RUN',
          status: 'COMPLETED',
          distanceKm: d < 3 ? 5.2 : 2.5,
          durationSec: 1500,
          avgPaceSec: 310,
          startTime: start.toISOString(),
          endTime: new Date(start.getTime() + 1500_000).toISOString(),
        },
      });
      assert.equal(syncRes.statusCode, 201);
      const parsed = JSON.parse(syncRes.body);
      if ((parsed.newBadges || []).some((b: any) => b.badgeKey === 'STREAK_7_DAYS')) {
        awarded7DayBadge = true;
      }
    }
    assert.equal(awarded7DayBadge, true, '7 consecutive days should unlock STREAK_7_DAYS badge');

    const badgesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/challenges/badges',
      headers: { authorization: `Bearer ${runner.token}` },
    });
    assert.equal(badgesRes.statusCode, 200);
    const badgesData = JSON.parse(badgesRes.body).data;
    assert.ok(badgesData.pointsLedgerTotal > 0, 'Points ledger total should reflect run points');
    assert.ok(badgesData.pointsBreakdownByType.length > 0, 'Points ledger should break down by ruleKey');
    const myChallengesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/challenges/my',
      headers: { authorization: `Bearer ${runner.token}` },
    });
    const myFiveK = JSON.parse(myChallengesRes.body).data.find(
      (c: any) => c.id === fiveKChallenge.id
    );
    assert.equal(myFiveK.isCompleted, true);
  });

  it('computes weekly recap with club ranking and enforces per-category settings & quiet hours', async () => {
    const a1 = await createUser('Recap Leader');
    const a2 = await createUser('Recap Second');

    const club = await prisma.club.create({
      data: {
        name: 'Tunis Tempo Club',
        slug: `tunis-tempo-${Date.now()}`,
        type: 'LOCAL_CLUB',
        sportId: runningSportId,
        city: 'Tunis',
        privacy: 'OPEN',
        createdById: a1.user.id,
        memberCount: 2,
      },
    });
    clubIds.push(club.id);
    await prisma.clubMember.createMany({
      data: [
        { clubId: club.id, userId: a1.user.id, role: 'CLUB_ADMIN', status: 'ACTIVE' },
        { clubId: club.id, userId: a2.user.id, role: 'MEMBER', status: 'ACTIVE' },
      ],
    });

    // Give a1 a 10km run and a2 a 5km run so a2 is 2nd in club
    await app.inject({
      method: 'POST',
      url: '/api/v1/runs/sync',
      headers: { authorization: `Bearer ${a1.token}` },
      payload: {
        clientSessionId: crypto.randomUUID(),
        title: '10k Tempo',
        sportType: 'RUN',
        status: 'COMPLETED',
        distanceKm: 10,
        durationSec: 2800,
        avgPaceSec: 280,
        startTime: new Date(Date.now() - 2800_000).toISOString(),
        endTime: new Date().toISOString(),
      },
    });
    await app.inject({
      method: 'POST',
      url: '/api/v1/runs/sync',
      headers: { authorization: `Bearer ${a2.token}` },
      payload: {
        clientSessionId: crypto.randomUUID(),
        title: '5k Easy',
        sportType: 'RUN',
        status: 'COMPLETED',
        distanceKm: 5,
        durationSec: 1600,
        avgPaceSec: 320,
        startTime: new Date(Date.now() - 1600_000).toISOString(),
        endTime: new Date().toISOString(),
      },
    });

    const recapRes = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/weekly-recap',
      headers: { authorization: `Bearer ${a2.token}` },
    });
    assert.equal(recapRes.statusCode, 200);
    const recap = JSON.parse(recapRes.body).data;
    assert.equal(recap.distanceKm, 5);
    assert.equal(recap.clubRank, 2);
    assert.equal(recap.clubName, 'Tunis Tempo Club');
    assert.ok(recap.pointsEarned > 0);
    assert.ok(recap.headline.includes('2nd in Tunis Tempo Club'));

    // Quiet hours unit check (overnight wrap 22:00 -> 07:00)
    const lateNightUtc = new Date('2026-12-14T23:30:00Z');
    const middayUtc = new Date('2026-12-14T12:00:00Z');
    assert.equal(
      isWithinQuietHours(
        { quietHoursEnabled: true, quietHoursStart: '22:00', quietHoursEnd: '07:00', timezoneOffsetMin: 0 },
        lateNightUtc
      ),
      true
    );
    assert.equal(
      isWithinQuietHours(
        { quietHoursEnabled: true, quietHoursStart: '22:00', quietHoursEnd: '07:00', timezoneOffsetMin: 0 },
        middayUtc
      ),
      false
    );

    // Update notification settings with expo token & toggle notifyWeeklyRecap off
    await prisma.user.update({
      where: { id: a2.user.id },
      data: { expoPushToken: 'ExponentPushToken[test_p3_token]' },
    });
    const patchSettings = await app.inject({
      method: 'PATCH',
      url: '/api/v1/notifications/settings',
      headers: { authorization: `Bearer ${a2.token}` },
      payload: {
        notifyWeeklyRecap: false,
        quietHoursEnabled: true,
        quietHoursStart: '00:00',
        quietHoursEnd: '23:59',
        timezoneOffsetMin: 0,
      },
    });
    assert.equal(patchSettings.statusCode, 200);

    const dispatchBlocked = await app.inject({
      method: 'POST',
      url: '/api/v1/analytics/weekly-recap/dispatch',
      headers: { authorization: `Bearer ${a2.token}` },
    });
    assert.equal(dispatchBlocked.statusCode, 200);
    assert.equal(JSON.parse(dispatchBlocked.body).dispatched, false);

    // Quiet hours should also block kudos push dispatch even when notifyKudos is true
    const kudosPushCheck = await canDispatchPushToUser(
      prisma,
      a2.user.id,
      'notifyKudos',
      middayUtc
    );
    assert.equal(kudosPushCheck.allowed, false);
  });
});
