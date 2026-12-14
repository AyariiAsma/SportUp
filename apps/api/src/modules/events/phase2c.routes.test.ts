import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import { ensureAllSportsSeeded } from '../../lib/sportResolver';
import { deleteUserAndRelatedData } from '../../lib/userDeletion';

describe('Phase 2c: Chat Unread Badge & Outbox, Events Waitlist/Late/Cancel/Results, Live Beacon, & 60s Welcome Pack', () => {
  let app: FastifyInstance;
  const userIds: string[] = [];
  const eventIds: string[] = [];
  const convIds: string[] = [];
  let runningSportId: string;

  async function createUser(name: string, city = 'Tunis') {
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const passwordHash = await bcrypt.hash('TestPass123!', 10);
    const user = await prisma.user.create({
      data: {
        email: `p2c_${suffix}@test.sportup.app`,
        username: `p2c_${suffix}`,
        name,
        city,
        passwordHash,
      },
    });
    userIds.push(user.id);
    const token = app.jwt.sign({ id: user.id, role: user.role, tokenVersion: 0 });
    return { user, token };
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer();
    await app.ready();
    await ensureAllSportsSeeded(prisma);
    const sport = await prisma.sport.findUniqueOrThrow({ where: { name: 'running' } });
    runningSportId = sport.id;
  });

  after(async () => {
    if (convIds.length) {
      await prisma.conversation.deleteMany({ where: { id: { in: convIds } } });
    }
    if (eventIds.length) {
      await prisma.eventParticipant.deleteMany({ where: { eventId: { in: eventIds } } });
      await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
    }
    await prisma.$transaction(async (tx) => {
      for (const id of userIds) {
        const exists = await tx.user.findUnique({ where: { id }, select: { id: true } });
        if (exists) await deleteUserAndRelatedData(tx, id);
      }
    });
    await app.close();
  });

  it('tracks chat unread count excluding own & muted chats, resets on read, and deduplicates clientMessageId', async () => {
    const alice = await createUser('Alice');
    const bob = await createUser('Bob');
    const carol = await createUser('Carol');

    const conv1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/chat/conversations/direct',
      headers: { authorization: `Bearer ${alice.token}` },
      payload: { userId: bob.user.id },
    });
    const conv1Id = conv1Res.json().data.id as string;
    convIds.push(conv1Id);

    const conv2Res = await app.inject({
      method: 'POST',
      url: '/api/v1/chat/conversations/direct',
      headers: { authorization: `Bearer ${carol.token}` },
      payload: { userId: bob.user.id },
    });
    const conv2Id = conv2Res.json().data.id as string;
    convIds.push(conv2Id);

    // Bob mutes conv2
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/chat/conversations/${conv2Id}/mute`,
      headers: { authorization: `Bearer ${bob.token}` },
    });

    const clientMsgId = crypto.randomUUID();
    const m1 = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${conv1Id}/messages`,
      headers: { authorization: `Bearer ${alice.token}` },
      payload: { clientMessageId: clientMsgId, text: 'Ready for the 5K?' },
    });
    assert.equal(m1.statusCode, 201);

    // Duplicate retry returns same message without creating second row
    const m1Dup = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${conv1Id}/messages`,
      headers: { authorization: `Bearer ${alice.token}` },
      payload: { clientMessageId: clientMsgId, text: 'Ready for the 5K?' },
    });
    assert.equal(m1Dup.statusCode, 200);
    assert.equal(m1Dup.json().isDuplicate, true);

    // Carol sends message in muted conv2; Bob sends message in conv1
    await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${conv2Id}/messages`,
      headers: { authorization: `Bearer ${carol.token}` },
      payload: { text: 'Muted ping' },
    });

    const unreadRes = await app.inject({
      method: 'GET',
      url: '/api/v1/chat/conversations/unread-count',
      headers: { authorization: `Bearer ${bob.token}` },
    });
    assert.equal(unreadRes.statusCode, 200);
    assert.equal(unreadRes.json().data.totalUnread, 1);
    assert.equal(unreadRes.json().data.conversations[0].conversationId, conv1Id);

    // Alice's own message is NOT counted as unread for Alice
    const aliceUnread = await app.inject({
      method: 'GET',
      url: '/api/v1/chat/conversations/unread-count',
      headers: { authorization: `Bearer ${alice.token}` },
    });
    assert.equal(aliceUnread.json().data.totalUnread, 0);

    // Mark conv1 read resets Bob's unread count to 0
    await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${conv1Id}/read`,
      headers: { authorization: `Bearer ${bob.token}` },
    });
    const unreadAfterRead = await app.inject({
      method: 'GET',
      url: '/api/v1/chat/conversations/unread-count',
      headers: { authorization: `Bearer ${bob.token}` },
    });
    assert.equal(unreadAfterRead.json().data.totalUnread, 0);
  });

  it('supports recurring events, waitlist + auto-promote, running late, linked activity results, and cancellation notices', async () => {
    const org = await createUser('Organizer');
    const u1 = await createUser('Runner 1');
    const u2 = await createUser('Runner 2');

    const startAt = new Date(Date.now() + 3600_000).toISOString();
    const evRes = await app.inject({
      method: 'POST',
      url: '/api/v1/events',
      headers: { authorization: `Bearer ${org.token}` },
      payload: {
        title: 'Saturday Morning Tempo',
        description: 'Weekly tempo run at the lake',
        sportId: runningSportId,
        maxParticipants: 2, // org + 1 spot
        startAt,
        recurrenceRule: 'WEEKLY',
        occurrencesCount: 3,
      },
    });
    assert.equal(evRes.statusCode, 201);
    const mainEvent = evRes.json().data;
    eventIds.push(mainEvent.id);

    const seriesEvents = await prisma.event.findMany({ where: { seriesId: mainEvent.seriesId } });
    assert.equal(seriesEvents.length, 3);
    for (const s of seriesEvents) eventIds.push(s.id);

    // Organizer isn't auto-counted or counts as confirmed? Organizer created 1 row with CONFIRMED -> 1 spot left!
    const join1 = await app.inject({
      method: 'POST',
      url: `/api/v1/events/${mainEvent.id}/join`,
      headers: { authorization: `Bearer ${u1.token}` },
    });
    assert.equal(join1.statusCode, 201);
    assert.equal(join1.json().data.waitlisted, false);

    // 2nd runner gets waitlisted cleanly
    const join2 = await app.inject({
      method: 'POST',
      url: `/api/v1/events/${mainEvent.id}/join`,
      headers: { authorization: `Bearer ${u2.token}` },
    });
    assert.equal(join2.statusCode, 201);
    assert.equal(join2.json().data.waitlisted, true);

    // u1 leaves -> u2 auto-promoted to CONFIRMED
    const leave1 = await app.inject({
      method: 'DELETE',
      url: `/api/v1/events/${mainEvent.id}/join`,
      headers: { authorization: `Bearer ${u1.token}` },
    });
    assert.equal(leave1.statusCode, 200);

    const u2Membership = await prisma.eventParticipant.findUnique({
      where: { eventId_userId: { eventId: mainEvent.id, userId: u2.user.id } },
    });
    assert.equal(u2Membership?.status, 'CONFIRMED');

    // u2 marks running late
    const lateRes = await app.inject({
      method: 'POST',
      url: `/api/v1/events/${mainEvent.id}/late`,
      headers: { authorization: `Bearer ${u2.token}` },
      payload: { minutesLate: 15, message: 'Stuck in traffic' },
    });
    assert.equal(lateRes.statusCode, 200);
    assert.equal(lateRes.json().data.isRunningLate, true);

    // Linked completed activity populates event results table
    await app.inject({
      method: 'POST',
      url: '/api/v1/runs/sync',
      headers: { authorization: `Bearer ${u2.token}` },
      payload: {
        clientSessionId: crypto.randomUUID(),
        title: 'Event Tempo Finish',
        sportType: 'RUN',
        eventId: mainEvent.id,
        distanceKm: 5,
        durationSec: 1200,
        startTime: new Date().toISOString(),
        endTime: new Date().toISOString(),
      },
    });

    const resultsRes = await app.inject({
      method: 'GET',
      url: `/api/v1/events/${mainEvent.id}/results`,
      headers: { authorization: `Bearer ${u2.token}` },
    });
    assert.equal(resultsRes.statusCode, 200);
    assert.ok(resultsRes.json().data.some((r: any) => r.userId === u2.user.id));

    // Organizer cancels event -> participants notified
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/v1/events/${mainEvent.id}/cancel`,
      headers: { authorization: `Bearer ${org.token}` },
    });
    assert.equal(cancelRes.statusCode, 200);
    const cancelNotif = await prisma.notification.findFirst({
      where: { userId: u2.user.id, type: 'EVENT_CANCELLED' },
    });
    assert.ok(cancelNotif);
  });

  it('enforces max 3 trusted contacts for Live Beacon, updates GPS pings, and fetches 60s welcome suggestions', async () => {
    const owner = await createUser('Runner', 'Sousse');
    const c1 = await createUser('Contact 1', 'Sousse');
    const c2 = await createUser('Contact 2', 'Sousse');
    const c3 = await createUser('Contact 3', 'Sousse');
    const c4 = await createUser('Contact 4', 'Sousse');

    // Rejects > 3 trusted contacts
    const tooMany = await app.inject({
      method: 'POST',
      url: '/api/v1/beacon/start',
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {
        trustedUserIds: [c1.user.id, c2.user.id, c3.user.id, c4.user.id],
      },
    });
    assert.equal(tooMany.statusCode, 400);

    const started = await app.inject({
      method: 'POST',
      url: '/api/v1/beacon/start',
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {
        trustedUserIds: [c1.user.id, c2.user.id],
        expiresInMinutes: 60,
        lat: 35.8256,
        lng: 10.6084,
      },
    });
    assert.equal(started.statusCode, 201);
    const shareToken = started.json().data.shareToken as string;

    await app.inject({
      method: 'PATCH',
      url: '/api/v1/beacon/ping',
      headers: { authorization: `Bearer ${owner.token}` },
      payload: { lat: 35.83, lng: 10.61 },
    });

    // Trusted contact can inspect beacon, stranger gets 403
    const allowedView = await app.inject({
      method: 'GET',
      url: `/api/v1/beacon/${shareToken}`,
      headers: { authorization: `Bearer ${c1.token}` },
    });
    assert.equal(allowedView.statusCode, 200);
    assert.equal(allowedView.json().data.lat, 35.83);

    const deniedView = await app.inject({
      method: 'GET',
      url: `/api/v1/beacon/${shareToken}`,
      headers: { authorization: `Bearer ${c4.token}` },
    });
    assert.equal(deniedView.statusCode, 403);

    await app.inject({
      method: 'POST',
      url: '/api/v1/beacon/stop',
      headers: { authorization: `Bearer ${owner.token}` },
    });

    const welcome = await app.inject({
      method: 'GET',
      url: '/api/v1/users/me/welcome-suggestions',
      headers: { authorization: `Bearer ${owner.token}` },
    });
    assert.equal(welcome.statusCode, 200);
    assert.ok(Array.isArray(welcome.json().data.partners));
    assert.ok(Array.isArray(welcome.json().data.events));
    assert.ok(Array.isArray(welcome.json().data.clubs));
  });
});
