import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import {
  backfillNullPostSports,
  ensureAllSportsSeeded,
  resolveSportByIdOrName,
} from '../../lib/sportResolver';
import { SportActivityType, ActivityVisibility, ActivityStatus } from '@sportup/shared';

describe('Post Sport Category, Feed Filter & Backfill Routes', () => {
  let app: FastifyInstance;
  let authorToken: string;
  let authorId: string;
  let followerId: string;
  let runningSportId: string;
  let cyclingSportId: string;
  let generalSportId: string;
  const createdPostIds: string[] = [];
  const createdEventIds: string[] = [];
  const createdRunIds: string[] = [];

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer();
    await app.ready();
    await ensureAllSportsSeeded(prisma);

    const running = await resolveSportByIdOrName(prisma, 'running');
    const cycling = await resolveSportByIdOrName(prisma, 'cycling');
    const general = await resolveSportByIdOrName(prisma, 'general');
    assert.ok(running && cycling && general);
    runningSportId = running.id;
    cyclingSportId = cycling.id;
    generalSportId = general.id;

    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const author = await prisma.user.create({
      data: {
        email: `post_author_${suffix}@test.sportup.app`,
        name: 'Feed Author',
        username: `author_${suffix}`,
      },
    });
    authorId = author.id;
    authorToken = app.jwt.sign({ id: author.id, email: author.email, tokenVersion: 0 });

    const follower = await prisma.user.create({
      data: {
        email: `post_follower_${suffix}@test.sportup.app`,
        name: 'Feed Follower',
        username: `follower_${suffix}`,
      },
    });
    followerId = follower.id;

    await prisma.follow.create({
      data: { followerId, followingId: authorId },
    });
  });

  after(async () => {
    if (createdPostIds.length > 0) {
      await prisma.post.deleteMany({ where: { id: { in: createdPostIds } } });
    }
    if (createdEventIds.length > 0) {
      await prisma.event.deleteMany({ where: { id: { in: createdEventIds } } });
    }
    if (createdRunIds.length > 0) {
      await prisma.runSession.deleteMany({ where: { id: { in: createdRunIds } } });
    }
    await prisma.notification.deleteMany({
      where: { userId: { in: [authorId, followerId] } },
    });
    await prisma.follow.deleteMany({
      where: { followerId, followingId: authorId },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [authorId, followerId] } },
    });
    await app.close();
    await prisma.$disconnect();
    setTimeout(() => process.exit(0), 100);
  });

  it('POST /api/v1/posts - rejects missing or unknown sportId (validation)', async () => {
    const missingSportRes = await app.inject({
      method: 'POST',
      url: '/api/v1/posts',
      headers: { authorization: `Bearer ${authorToken}` },
      payload: { content: 'Post without a sport' },
    });
    assert.equal(missingSportRes.statusCode, 400);

    const invalidSportRes = await app.inject({
      method: 'POST',
      url: '/api/v1/posts',
      headers: { authorization: `Bearer ${authorToken}` },
      payload: { content: 'Post with unknown sport', sportId: 'non_existent_sport_xyz' },
    });
    assert.equal(invalidSportRes.statusCode, 400);
  });

  it('POST /api/v1/posts & GET /api/v1/feed - filters strictly by sportId, supports cursor, and includes sport in follower notification', async () => {
    const runPostRes = await app.inject({
      method: 'POST',
      url: '/api/v1/posts',
      headers: { authorization: `Bearer ${authorToken}` },
      payload: { content: 'Morning 10k intervals', sportId: runningSportId },
    });
    assert.equal(runPostRes.statusCode, 201);
    const runPost = JSON.parse(runPostRes.body).data;
    createdPostIds.push(runPost.id);
    assert.equal(runPost.sportId, runningSportId);

    const cycPostRes1 = await app.inject({
      method: 'POST',
      url: '/api/v1/posts',
      headers: { authorization: `Bearer ${authorToken}` },
      payload: { content: 'Coastal bike ride #1', sportId: cyclingSportId },
    });
    assert.equal(cycPostRes1.statusCode, 201);
    const cycPost1 = JSON.parse(cycPostRes1.body).data;
    createdPostIds.push(cycPost1.id);

    const cycPostRes2 = await app.inject({
      method: 'POST',
      url: '/api/v1/posts',
      headers: { authorization: `Bearer ${authorToken}` },
      payload: { content: 'Coastal bike ride #2', sportId: cyclingSportId },
    });
    assert.equal(cycPostRes2.statusCode, 201);
    const cycPost2 = JSON.parse(cycPostRes2.body).data;
    createdPostIds.push(cycPost2.id);

    const genPostRes = await app.inject({
      method: 'POST',
      url: '/api/v1/posts',
      headers: { authorization: `Bearer ${authorToken}` },
      payload: { content: 'Recovery day thoughts', sportId: 'general' },
    });
    assert.equal(genPostRes.statusCode, 201);
    const genPost = JSON.parse(genPostRes.body).data;
    createdPostIds.push(genPost.id);
    assert.equal(genPost.sportId, generalSportId);

    // Server-side filter for cycling with cursor pagination (limit=1)
    const feedPage1Res = await app.inject({
      method: 'GET',
      url: `/api/v1/feed?sportId=${cyclingSportId}&limit=1`,
    });
    assert.equal(feedPage1Res.statusCode, 200);
    const page1 = JSON.parse(feedPage1Res.body);
    assert.equal(page1.data.length, 1);
    assert.equal(page1.data[0].sportId, cyclingSportId);
    assert.ok(page1.pagination.nextCursor);

    const feedPage2Res = await app.inject({
      method: 'GET',
      url: `/api/v1/feed?sportId=${cyclingSportId}&limit=1&cursor=${page1.pagination.nextCursor}`,
    });
    assert.equal(feedPage2Res.statusCode, 200);
    const page2 = JSON.parse(feedPage2Res.body);
    assert.equal(page2.data.length, 1);
    assert.equal(page2.data[0].sportId, cyclingSportId);
    assert.notEqual(page2.data[0].id, page1.data[0].id);

    // Ensure non-cycling posts never leak into cycling filter
    const allCyclingRes = await app.inject({
      method: 'GET',
      url: `/api/v1/feed?sportId=${cyclingSportId}&limit=50`,
    });
    const allCyclingIds = JSON.parse(allCyclingRes.body).data.map((p: any) => p.id);
    assert.ok(allCyclingIds.includes(cycPost1.id));
    assert.ok(allCyclingIds.includes(cycPost2.id));
    assert.equal(allCyclingIds.includes(runPost.id), false);
    assert.equal(allCyclingIds.includes(genPost.id), false);

    // Wait briefly for setImmediate follower notification fanout
    await new Promise((r) => setTimeout(r, 80));
    const notifications = await prisma.notification.findMany({
      where: { userId: followerId, type: 'NEW_FOLLOWER_POST' },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(notifications.length > 0);
    const cycNotif = notifications.find((n) => (n.data as any)?.postId === cycPost1.id);
    assert.ok(cycNotif);
    assert.ok(cycNotif.title.includes('Cycling'), `Expected sport in title, got: ${cycNotif.title}`);
    assert.equal((cycNotif.data as any)?.sportId, cyclingSportId);

    // Editing post allows changing sport category when unlinked
    const editRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/posts/${genPost.id}`,
      headers: { authorization: `Bearer ${authorToken}` },
      payload: { sportId: runningSportId, content: 'Actually running today!' },
    });
    assert.equal(editRes.statusCode, 200);
    const editedPost = JSON.parse(editRes.body).data;
    assert.equal(editedPost.sportId, runningSportId);
  });

  it('auto-selects and locks sport for posts linked to an event or activity', async () => {
    const ev = await prisma.event.create({
      data: {
        title: 'Sunday Ride Event',
        description: 'Group cycling test event',
        sportId: cyclingSportId,
        organizerId: authorId,
        startAt: new Date(Date.now() + 86400_000),
      },
    });
    createdEventIds.push(ev.id);

    // Even if client passes a different sportId, linked event overrides and locks to cycling
    const createLinkedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/posts',
      headers: { authorization: `Bearer ${authorToken}` },
      payload: {
        content: 'Join my Sunday ride!',
        eventId: ev.id,
        sportId: generalSportId,
      },
    });
    assert.equal(createLinkedRes.statusCode, 201);
    const linkedPost = JSON.parse(createLinkedRes.body).data;
    createdPostIds.push(linkedPost.id);
    assert.equal(linkedPost.sportId, cyclingSportId);

    // Attempting to change sport of a linked post on edit must be blocked
    const lockedEditRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/posts/${linkedPost.id}`,
      headers: { authorization: `Bearer ${authorToken}` },
      payload: { sportId: runningSportId },
    });
    assert.equal(lockedEditRes.statusCode, 400);
  });

  it('backfillNullPostSports populates linked event/activity sports and defaults others to General', async () => {
    const ev = await prisma.event.create({
      data: {
        title: 'Backfill Event',
        description: 'Event for backfill test',
        sportId: runningSportId,
        organizerId: authorId,
        startAt: new Date(Date.now() + 86400_000),
      },
    });
    createdEventIds.push(ev.id);

    const run = await prisma.runSession.create({
      data: {
        clientSessionId: crypto.randomUUID(),
        userId: authorId,
        title: 'Backfill Bike Activity',
        sportType: SportActivityType.RIDE,
        visibility: ActivityVisibility.PUBLIC,
        status: ActivityStatus.COMPLETED,
        distanceKm: 12,
        durationSec: 1800,
        route: [],
        splits: [],
        startTime: new Date(),
        endTime: new Date(),
      },
    });
    createdRunIds.push(run.id);

    const idEventPost = `bf_ev_${Date.now()}`;
    const idRunPost = `bf_run_${Date.now()}`;
    const idPlainPost = `bf_gen_${Date.now()}`;
    createdPostIds.push(idEventPost, idRunPost, idPlainPost);

    try {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "posts" ALTER COLUMN "sportId" DROP NOT NULL`
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO "posts" ("id","authorId","content","eventId","sportId","updatedAt") VALUES ($1,$2,'Event backfill',$3,NULL,NOW())`,
        idEventPost,
        authorId,
        ev.id
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO "posts" ("id","authorId","content","runSessionId","sportId","updatedAt") VALUES ($1,$2,'Activity backfill',$3,NULL,NOW())`,
        idRunPost,
        authorId,
        run.id
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO "posts" ("id","authorId","content","sportId","updatedAt") VALUES ($1,$2,'Plain backfill',NULL,NOW())`,
        idPlainPost,
        authorId
      );

      const summary = await backfillNullPostSports(prisma);
      assert.ok(summary.updatedFromEvent >= 1);
      assert.ok(summary.updatedFromActivity >= 1);
      assert.ok(summary.updatedToGeneral >= 1);

      const [pEv, pRun, pPlain] = await Promise.all([
        prisma.post.findUnique({ where: { id: idEventPost } }),
        prisma.post.findUnique({ where: { id: idRunPost } }),
        prisma.post.findUnique({ where: { id: idPlainPost } }),
      ]);
      assert.equal(pEv?.sportId, runningSportId);
      assert.equal(pRun?.sportId, cyclingSportId);
      assert.equal(pPlain?.sportId, generalSportId);
    } finally {
      await prisma.post.deleteMany({
        where: { id: { in: [idEventPost, idRunPost, idPlainPost] } },
      });
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "posts" ALTER COLUMN "sportId" SET NOT NULL`
      );
    }
  });
});
