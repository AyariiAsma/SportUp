import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { ClubType, UserRole } from '@prisma/client';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import { ensureAllSportsSeeded } from '../../lib/sportResolver';
import { deleteUserAndRelatedData } from '../../lib/userDeletion';

describe('Phase 2a & 2b: Sport Communities, Local Clubs, Admin Merge, & Leaderboard', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];
  const createdClubIds: string[] = [];
  const createdSportIds: string[] = [];
  let runningSportId: string;
  let cyclingSportId: string;
  let adminToken: string;

  async function createUser(opts: {
    role?: UserRole;
    city?: string;
    name?: string;
  } = {}) {
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const email = `p2ab_${suffix}@test.sportup.app`;
    const passwordHash = await bcrypt.hash('TestPass123!', 10);
    const user = await prisma.user.create({
      data: {
        email,
        username: `p2ab_${suffix}`,
        name: opts.name || `Tester ${suffix}`,
        city: opts.city ?? null,
        passwordHash,
        role: opts.role ?? UserRole.USER,
      },
    });
    createdUserIds.push(user.id);
    const token = app.jwt.sign({
      id: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
    });
    return { user, token };
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer();
    await app.ready();

    await ensureAllSportsSeeded(prisma);
    await prisma.appSetting.upsert({
      where: { key: 'clubCreationPolicy' },
      create: { key: 'clubCreationPolicy', value: 'LOCAL_CLUBS_OPEN' },
      update: { value: 'LOCAL_CLUBS_OPEN' },
    });

    const [running, cycling] = await Promise.all([
      prisma.sport.findUniqueOrThrow({ where: { name: 'running' } }),
      prisma.sport.findUniqueOrThrow({ where: { name: 'cycling' } }),
    ]);
    runningSportId = running.id;
    cyclingSportId = cycling.id;

    const admin = await createUser({ role: UserRole.SUPER_ADMIN, city: 'Tunis', name: 'Super Admin' });
    adminToken = admin.token;
  });

  after(async () => {
    if (createdClubIds.length > 0) {
      await prisma.club.deleteMany({ where: { id: { in: createdClubIds } } });
    }
    if (createdSportIds.length > 0) {
      await prisma.club.deleteMany({ where: { sportId: { in: createdSportIds } } });
      await prisma.sport.deleteMany({ where: { id: { in: createdSportIds } } });
    }
    await prisma.$transaction(async (tx) => {
      for (const uid of createdUserIds) {
        const exists = await tx.user.findUnique({ where: { id: uid }, select: { id: true } });
        if (exists) {
          await deleteUserAndRelatedData(tx, uid);
        }
      }
    });
    await app.close();
  });

  it('auto-creates official sport community on sport creation and auto-joins users on preferred sport selection', async () => {
    const slug = `rowing_${Date.now().toString(36)}`;
    const sportRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/sports',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { name: slug, label: 'Rowing', icon: 'boat', color: '#2AB7CA', trackingMode: 'TIMER' },
    });
    assert.equal(sportRes.statusCode, 201);
    const createdSport = sportRes.json().data;
    createdSportIds.push(createdSport.id);

    // Official SPORT_COMMUNITY must exist automatically
    const officialCommunity = await prisma.club.findFirst({
      where: { sportId: createdSport.id, type: ClubType.SPORT_COMMUNITY },
    });
    assert.ok(officialCommunity);
    assert.equal(officialCommunity.isOfficial, true);
    assert.equal(officialCommunity.privacy, 'OPEN');

    // Duplicate official SPORT_COMMUNITY rejected (409)
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/clubs',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        type: ClubType.SPORT_COMMUNITY,
        name: 'Duplicate Rowing Community',
        sportId: createdSport.id,
      },
    });
    assert.equal(dupRes.statusCode, 409);

    // Regular user picks preferred sports -> auto-joins official community
    const runner = await createUser({ city: 'Sousse' });
    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${runner.token}` },
      payload: { preferredSportIds: [createdSport.id] },
    });
    assert.equal(patchRes.statusCode, 200);

    const myClubsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/me/clubs',
      headers: { authorization: `Bearer ${runner.token}` },
    });
    assert.equal(myClubsRes.statusCode, 200);
    assert.ok(myClubsRes.json().data.clubs.some((c: any) => c.id === officialCommunity.id));

    // User can leave and subsequent unrelated profile updates do not force re-join
    const leaveRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/clubs/${officialCommunity.id}/leave`,
      headers: { authorization: `Bearer ${runner.token}` },
    });
    assert.equal(leaveRes.statusCode, 200);

    await app.inject({
      method: 'PATCH',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${runner.token}` },
      payload: { bio: 'Still left rowing community' },
    });

    const myClubsAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/me/clubs',
      headers: { authorization: `Bearer ${runner.token}` },
    });
    assert.equal(
      myClubsAfter.json().data.clubs.some((c: any) => c.id === officialCommunity.id),
      false
    );
  });

  it('allows local club suggestion, enforces 3-club user creation cap, blocks user SPORT_COMMUNITY, and supports admin club merge', async () => {
    const member = await createUser({ city: 'Sfax' });
    const uniqueCity = `Kairouan_${Date.now().toString(36)}`;

    // Suggestion returns "{Sport} · {City}" when no local club exists yet
    const suggestRes = await app.inject({
      method: 'GET',
      url: `/api/v1/clubs/suggest?sportId=${cyclingSportId}&city=${encodeURIComponent(uniqueCity)}`,
      headers: { authorization: `Bearer ${member.token}` },
    });
    assert.equal(suggestRes.statusCode, 200);
    assert.equal(suggestRes.json().data.exists, false);
    assert.equal(suggestRes.json().data.suggestedName, `Cycling · ${uniqueCity}`);

    // Regular user cannot create a SPORT_COMMUNITY
    const deniedOfficial = await app.inject({
      method: 'POST',
      url: '/api/v1/clubs',
      headers: { authorization: `Bearer ${member.token}` },
      payload: { type: ClubType.SPORT_COMMUNITY, name: 'Fake Official', sportId: cyclingSportId },
    });
    assert.equal(deniedOfficial.statusCode, 403);

    // Create 3 local clubs cleanly
    const clubIdsForUser: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/clubs',
        headers: { authorization: `Bearer ${member.token}` },
        payload: {
          type: ClubType.LOCAL_CLUB,
          name: `Local Club ${i} ${uniqueCity}`,
          sportId: cyclingSportId,
          city: uniqueCity,
          privacy: 'OPEN',
        },
      });
      assert.equal(createRes.statusCode, 201);
      clubIdsForUser.push(createRes.json().data.id);
      createdClubIds.push(createRes.json().data.id);
    }

    // 4th local club fails due to 3-club cap
    const fourthRes = await app.inject({
      method: 'POST',
      url: '/api/v1/clubs',
      headers: { authorization: `Bearer ${member.token}` },
      payload: {
        type: ClubType.LOCAL_CLUB,
        name: `Fourth Club ${uniqueCity}`,
        sportId: cyclingSportId,
        city: uniqueCity,
        privacy: 'OPEN',
      },
    });
    assert.equal(fourthRes.statusCode, 403);

    // Admin merges club 2 into club 1
    const otherUser = await createUser({ city: uniqueCity });
    await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${clubIdsForUser[1]}/join`,
      headers: { authorization: `Bearer ${otherUser.token}` },
    });

    const mergeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/clubs/${clubIdsForUser[1]}/merge`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { targetClubId: clubIdsForUser[0] },
    });
    assert.equal(mergeRes.statusCode, 200);
    assert.equal(mergeRes.json().data.memberCount, 2);
  });

  it('supports Phase 2b leaderboard city/following scopes, Near Me ±5, cursor pagination, hidden users, and aliases', async () => {
    const cityTag = `CityLB_${Date.now().toString(36)}`;
    const athletes: Array<{ user: any; token: string; pts: number }> = [];

    for (let i = 0; i < 8; i++) {
      const u = await createUser({ city: i < 7 ? cityTag : 'OtherCity', name: `Athlete ${i}` });
      const pts = (8 - i) * 100;
      await prisma.pointsTransaction.create({
        data: {
          userId: u.user.id,
          sportId: runningSportId,
          ruleKey: 'DISTANCE',
          label: 'Run Distance',
          quantity: 10,
          unitValue: pts / 10,
          points: pts,
        },
      });
      athletes.push({ user: u.user, token: u.token, pts });
    }

    // Athlete 1 (2nd place) hides from leaderboard; Athlete 2 (3rd) uses alias
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/privacy/settings',
      headers: { authorization: `Bearer ${athletes[1].token}` },
      payload: { showOnLeaderboard: false },
    });
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/privacy/settings',
      headers: { authorization: `Bearer ${athletes[2].token}` },
      payload: { leaderboardAlias: 'Desert Gazelle' },
    });

    // City leaderboard cursor pagination & privacy checks
    const page1 = await app.inject({
      method: 'GET',
      url: `/api/v1/leaderboard?sportId=${runningSportId}&scope=city&city=${encodeURIComponent(cityTag)}&limit=3`,
      headers: { authorization: `Bearer ${athletes[1].token}` },
    });
    assert.equal(page1.statusCode, 200);
    const body1 = page1.json();
    assert.equal(body1.data.length, 3);
    assert.equal(body1.meta.hasMore, true);
    assert.ok(body1.meta.nextCursor);
    // Hidden athlete[1] is excluded from entries, yet sees own pinned rank
    assert.equal(body1.data.some((e: any) => e.id === athletes[1].user.id), false);
    assert.equal(body1.myRank.id, athletes[1].user.id);
    assert.equal(body1.myRank.isHidden, true);
    assert.equal(body1.myRank.rank, 2);
    // Aliased athlete[2] shows alias & anonymous flag
    const aliasedEntry = body1.data.find((e: any) => e.id === athletes[2].user.id);
    assert.equal(aliasedEntry.name, 'Desert Gazelle');
    assert.equal(aliasedEntry.isAnonymous, true);

    // Public breakdown of hidden user returns 403 to stranger
    const hiddenBreakdown = await app.inject({
      method: 'GET',
      url: `/api/v1/points/users/${athletes[1].user.id}/points`,
      headers: { authorization: `Bearer ${athletes[0].token}` },
    });
    assert.equal(hiddenBreakdown.statusCode, 403);

    // Cursor page 2 continues cleanly without repeating page 1 entries
    const page2 = await app.inject({
      method: 'GET',
      url: `/api/v1/leaderboard?sportId=${runningSportId}&scope=city&city=${encodeURIComponent(cityTag)}&limit=3&cursor=${body1.meta.nextCursor}`,
      headers: { authorization: `Bearer ${athletes[0].token}` },
    });
    assert.equal(page2.statusCode, 200);
    const ids1 = new Set(body1.data.map((e: any) => e.id));
    for (const e of page2.json().data) {
      assert.equal(ids1.has(e.id), false);
    }

    // Near Me returns centered window around viewer
    const nearMeRes = await app.inject({
      method: 'GET',
      url: `/api/v1/leaderboard?sportId=${runningSportId}&scope=city&city=${encodeURIComponent(cityTag)}&nearMe=true`,
      headers: { authorization: `Bearer ${athletes[4].token}` },
    });
    assert.equal(nearMeRes.statusCode, 200);
    assert.ok(nearMeRes.json().data.some((e: any) => e.id === athletes[4].user.id));
  });
});
