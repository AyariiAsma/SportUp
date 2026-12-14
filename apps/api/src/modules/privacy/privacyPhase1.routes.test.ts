import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import { ensureAllSportsSeeded } from '../../lib/sportResolver';
import { deleteUserAndRelatedData } from '../../lib/userDeletion';

describe('Phase 1 Trust & Privacy API: Route Trimming, Visibility, Export & Account Deletion', () => {
  let app: Awaited<ReturnType<typeof buildServer>>;
  let ownerToken: string;
  let followerToken: string;
  let strangerToken: string;
  let ownerId: string;
  let followerId: string;
  let strangerId: string;

  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  before(async () => {
    app = await buildServer();
    await ensureAllSportsSeeded(prisma);

    const passwordHash = await bcrypt.hash('Password123!', 10);

    const owner = await prisma.user.create({
      data: {
        email: `p1_owner_${suffix}@sportup.test`,
        username: `p1_owner_${suffix}`,
        name: 'Phase1 Owner',
        passwordHash,
      },
    });
    const follower = await prisma.user.create({
      data: {
        email: `p1_follower_${suffix}@sportup.test`,
        username: `p1_follower_${suffix}`,
        name: 'Phase1 Follower',
        passwordHash,
      },
    });
    const stranger = await prisma.user.create({
      data: {
        email: `p1_stranger_${suffix}@sportup.test`,
        username: `p1_stranger_${suffix}`,
        name: 'Phase1 Stranger',
        passwordHash,
      },
    });

    ownerId = owner.id;
    followerId = follower.id;
    strangerId = stranger.id;

    await prisma.follow.create({
      data: { followerId, followingId: ownerId },
    });

    ownerToken = app.jwt.sign({ id: ownerId, role: 'USER', tokenVersion: 0 });
    followerToken = app.jwt.sign({ id: followerId, role: 'USER', tokenVersion: 0 });
    strangerToken = app.jwt.sign({ id: strangerId, role: 'USER', tokenVersion: 0 });
  });

  after(async () => {
    const remaining = await prisma.user.findMany({
      where: { id: { in: [ownerId, followerId, strangerId] } },
      select: { id: true },
    });
    await prisma.$transaction(async (tx) => {
      for (const u of remaining) {
        await deleteUserAndRelatedData(tx, u.id);
      }
    });
    await app.close();
  });

  it('trims start/end GPS points inside a privacy zone for viewers while preserving full route for owner', async () => {
    // Create home zone at 36.8, 10.18 with 300m radius
    const zoneRes = await app.inject({
      method: 'POST',
      url: '/api/v1/privacy/zones',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { name: 'Home', lat: 36.8, lng: 10.18, radiusMeters: 300 },
    });
    assert.equal(zoneRes.statusCode, 201);

    const route = [
      { latitude: 36.8, longitude: 10.18, timestamp: 1700000000000 }, // inside
      { latitude: 36.801, longitude: 10.18, timestamp: 1700000030000 }, // inside (~111m)
      { latitude: 36.805, longitude: 10.18, timestamp: 1700000090000 }, // outside (~556m)
      { latitude: 36.809, longitude: 10.18, timestamp: 1700000150000 }, // outside (~1km)
      { latitude: 36.8005, longitude: 10.18, timestamp: 1700000210000 }, // inside
    ];

    const syncRes = await app.inject({
      method: 'POST',
      url: '/api/v1/runs/sync',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        clientSessionId: crypto.randomUUID(),
        title: 'Protected Home Loop',
        sportType: 'RUN',
        visibility: 'PUBLIC',
        distanceKm: 2.4,
        durationSec: 600,
        startTime: new Date(1700000000000).toISOString(),
        endTime: new Date(1700000600000).toISOString(),
        route,
      },
    });
    assert.equal(syncRes.statusCode, 201);
    const runId = syncRes.json().data.id;

    // Owner still sees all 5 points
    const ownerView = await app.inject({
      method: 'GET',
      url: `/api/v1/runs/${runId}`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(ownerView.statusCode, 200);
    assert.equal(ownerView.json().data.route.length, 5);

    // Non-owner sees trimmed route (only middle 2 points outside home zone)
    const viewerView = await app.inject({
      method: 'GET',
      url: `/api/v1/runs/${runId}`,
      headers: { authorization: `Bearer ${strangerToken}` },
    });
    assert.equal(viewerView.statusCode, 200);
    assert.equal(viewerView.json().data.route.length, 2);
    assert.equal(viewerView.json().data.route[0].latitude, 36.805);
  });

  it('enforces FOLLOWERS visibility and hideMap across runs, GPX export, and posts feed', async () => {
    const syncRes = await app.inject({
      method: 'POST',
      url: '/api/v1/runs/sync',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        clientSessionId: crypto.randomUUID(),
        title: 'Followers Hidden Map Run',
        sportType: 'RUN',
        visibility: 'FOLLOWERS',
        hideMap: true,
        distanceKm: 5.0,
        durationSec: 1500,
        startTime: new Date(1700001000000).toISOString(),
        endTime: new Date(1700002500000).toISOString(),
        route: [
          { latitude: 36.805, longitude: 10.18, timestamp: 1700001000000 },
          { latitude: 36.81, longitude: 10.18, timestamp: 1700001600000 },
        ],
      },
    });
    assert.equal(syncRes.statusCode, 201);
    const runId = syncRes.json().data.id;

    // Stranger gets 403 on run detail and GPX
    const strangerRun = await app.inject({
      method: 'GET',
      url: `/api/v1/runs/${runId}`,
      headers: { authorization: `Bearer ${strangerToken}` },
    });
    assert.equal(strangerRun.statusCode, 403);

    const strangerFeed = await app.inject({
      method: 'GET',
      url: '/api/v1/posts?limit=20',
      headers: { authorization: `Bearer ${strangerToken}` },
    });
    assert.equal(strangerFeed.statusCode, 200);
    assert.equal(
      strangerFeed.json().data.some((p: any) => p.runSession?.id === runId),
      false
    );

    // Follower gets 200 on run detail (with map hidden) and 403 on GPX
    const followerRun = await app.inject({
      method: 'GET',
      url: `/api/v1/runs/${runId}`,
      headers: { authorization: `Bearer ${followerToken}` },
    });
    assert.equal(followerRun.statusCode, 200);
    assert.deepEqual(followerRun.json().data.route, []);

    const followerGpx = await app.inject({
      method: 'GET',
      url: `/api/v1/runs/${runId}/gpx`,
      headers: { authorization: `Bearer ${followerToken}` },
    });
    assert.equal(followerGpx.statusCode, 403);
  });

  it('persists privacy settings, exports user data without secrets, and permanently deletes user account', async () => {
    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/privacy/settings',
      headers: { authorization: `Bearer ${strangerToken}` },
      payload: { defaultActivityVisibility: 'FOLLOWERS', autoPrivacyZone: false },
    });
    assert.equal(patchRes.statusCode, 200);
    assert.equal(patchRes.json().data.defaultActivityVisibility, 'FOLLOWERS');
    assert.equal(patchRes.json().data.autoPrivacyZone, false);

    const exportRes = await app.inject({
      method: 'GET',
      url: '/api/v1/users/me/export',
      headers: { authorization: `Bearer ${strangerToken}` },
    });
    assert.equal(exportRes.statusCode, 200);
    const exported = exportRes.json();
    assert.equal(exported.profile.id, strangerId);
    assert.equal('passwordHash' in exported.profile, false);

    // Missing DELETE confirmation fails validation
    const badDelete = await app.inject({
      method: 'DELETE',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${strangerToken}` },
      payload: { confirm: 'NO' },
    });
    assert.equal(badDelete.statusCode, 400);

    // Confirmed DELETE permanently removes user & invalidates token
    const deleteRes = await app.inject({
      method: 'DELETE',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${strangerToken}` },
      payload: { confirm: 'DELETE' },
    });
    assert.equal(deleteRes.statusCode, 200);

    const meAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${strangerToken}` },
    });
    assert.equal(meAfter.statusCode, 401);
  });
});
