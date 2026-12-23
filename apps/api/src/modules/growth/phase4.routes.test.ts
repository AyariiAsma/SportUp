import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'zlib';
import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { UserRole } from '@prisma/client';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import { ensureAllSportsSeeded } from '../../lib/sportResolver';
import { deleteUserAndRelatedData } from '../../lib/userDeletion';
import { enableTestFeatures } from '../../lib/testFeatureHelper';

/**
 * Builds a minimal valid uncompressed or DEFLATE ZIP buffer in memory for Strava ZIP tests.
 */
function buildZipArchive(files: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const compressed = zlib.deflateRawSync(file.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // DEFLATE
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(0, 14); // crc ignored by reader
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const localEntry = Buffer.concat([local, nameBuf, compressed]);
    localParts.push(localEntry);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(0, 16);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(file.data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);

    centralParts.push(Buffer.concat([cd, nameBuf]));
    offset += localEntry.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function buildMinimalFitBuffer(): Buffer {
  const chunks: number[] = [];
  const pushU16LE = (v: number) => chunks.push(v & 0xff, (v >> 8) & 0xff);
  const pushU32LE = (v: number) =>
    chunks.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);
  const degToSemi = (deg: number) => Math.round(deg * (2147483648 / 180)) >>> 0;

  const FIT_EPOCH_SEC = Math.floor(Date.UTC(1989, 11, 31, 0, 0, 0) / 1000);
  const ts1 = Math.floor(Date.now() / 1000) - 900 - FIT_EPOCH_SEC;

  chunks.push(0x41, 0x00, 0x00);
  pushU16LE(20);
  chunks.push(3, 253, 4, 134, 0, 4, 133, 1, 4, 133);

  chunks.push(0x01);
  pushU32LE(ts1);
  pushU32LE(degToSemi(36.8));
  pushU32LE(degToSemi(10.18));

  chunks.push(0x01);
  pushU32LE(ts1 + 450);
  pushU32LE(degToSemi(36.81));
  pushU32LE(degToSemi(10.19));

  const data = Buffer.from(chunks);
  const header = Buffer.alloc(14);
  header[0] = 14;
  header[1] = 0x10;
  header.writeUInt16LE(2100, 2);
  header.writeUInt32LE(data.length, 4);
  header.write('.FIT', 8, 'ascii');
  return Buffer.concat([header, data]);
}

describe('Phase 4 Growth: Strava ZIP/FIT/TCX Import, Feedback Admin Inbox, Review 90d Cooldown, Invites & Legal', () => {
  let app: FastifyInstance;
  let restoreFeatures: (() => Promise<void>) | null = null;
  const userIds: string[] = [];
  const clubIds: string[] = [];
  const eventIds: string[] = [];
  let runningSportId: string;

  async function createUser(name: string, role: UserRole = UserRole.USER) {
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const passwordHash = await bcrypt.hash('TestPass123!', 10);
    const user = await prisma.user.create({
      data: {
        email: `p4_${suffix}@test.sportup.app`,
        username: `p4_${suffix}`,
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
    restoreFeatures = await enableTestFeatures(['stravaImport', 'feedbackInbox', 'storeReview', 'inviteLinks']);
    app = await buildServer();
    await app.ready();
    await ensureAllSportsSeeded(prisma);
    const sport = await prisma.sport.findUniqueOrThrow({ where: { name: 'running' } });
    runningSportId = sport.id;
  });

  after(async () => {
    await restoreFeatures?.();
    if (eventIds.length) {
      await prisma.eventParticipant.deleteMany({ where: { eventId: { in: eventIds } } });
      await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
    }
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

  it('imports TCX, binary FIT, and Strava ZIP archives and deduplicates repeats', async () => {
    const { token } = await createUser('Importer Athlete');

    // 1. Binary FIT import
    const fitRes = await app.inject({
      method: 'POST',
      url: '/api/v1/runs/import-file',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        filename: 'garmin_watch.fit',
        format: 'auto',
        contentBase64: buildMinimalFitBuffer().toString('base64'),
        title: 'Garmin FIT Morning Run',
      },
    });
    assert.equal(fitRes.statusCode, 201);
    const fitBody = JSON.parse(fitRes.body);
    assert.equal(fitBody.importedCount, 1);
    assert.equal(fitBody.data.sourceDevice, 'FIT Import');

    // 2. Strava-style ZIP archive containing a GPX and TCX
    const sampleGpx = `<?xml version="1.0"?><gpx><trk><trkseg>
      <trkpt lat="36.82" lon="10.20"><ele>10</ele><time>2026-12-10T07:00:00Z</time></trkpt>
      <trkpt lat="36.83" lon="10.21"><ele>25</ele><time>2026-12-10T07:10:00Z</time></trkpt>
    </trkseg></trk></gpx>`;
    const sampleTcx = `<?xml version="1.0"?><TrainingCenterDatabase><Activities><Activity Sport="Biking"><Lap><Track>
      <Trackpoint><Time>2026-12-11T08:00:00Z</Time><Position><LatitudeDegrees>36.84</LatitudeDegrees><LongitudeDegrees>10.22</LongitudeDegrees></Position><AltitudeMeters>15</AltitudeMeters></Trackpoint>
      <Trackpoint><Time>2026-12-11T08:15:00Z</Time><Position><LatitudeDegrees>36.86</LatitudeDegrees><LongitudeDegrees>10.24</LongitudeDegrees></Position><AltitudeMeters>30</AltitudeMeters></Trackpoint>
    </Track></Lap></Activity></Activities></TrainingCenterDatabase>`;

    const zipBuf = buildZipArchive([
      { name: 'activities/strava_run.gpx', data: Buffer.from(sampleGpx, 'utf8') },
      { name: 'activities/strava_ride.tcx', data: Buffer.from(sampleTcx, 'utf8') },
    ]);

    const zipRes = await app.inject({
      method: 'POST',
      url: '/api/v1/runs/import-file',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        filename: 'strava_export.zip',
        format: 'zip',
        contentBase64: zipBuf.toString('base64'),
      },
    });
    assert.equal(zipRes.statusCode, 201);
    const zipBody = JSON.parse(zipRes.body);
    assert.equal(zipBody.importedCount, 2);

    // Re-importing same ZIP should skip duplicates cleanly (importedCount = 0)
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/runs/import-file',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        filename: 'strava_export.zip',
        format: 'zip',
        contentBase64: zipBuf.toString('base64'),
      },
    });
    assert.equal(dupRes.statusCode, 201);
    assert.equal(JSON.parse(dupRes.body).importedCount, 0);
  });

  it('handles feedback inbox submission, admin-only inbox moderation + audit log, and 90-day review cooldown', async () => {
    const regular = await createUser('Regular Reporter', UserRole.USER);
    const admin = await createUser('Inbox Admin', UserRole.SUPER_ADMIN);

    // Submit bug report
    const fbRes = await app.inject({
      method: 'POST',
      url: '/api/v1/growth/feedback',
      headers: { authorization: `Bearer ${regular.token}` },
      payload: {
        category: 'BUG',
        subject: 'GPS paused under bridge',
        message: 'Auto-pause took 6 seconds to resume after leaving tunnel.',
        appVersion: '1.1.0',
      },
    });
    assert.equal(fbRes.statusCode, 201);
    const fbId = JSON.parse(fbRes.body).data.id;

    // Regular user gets 403 on admin feedback inbox
    const denied = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/feedback',
      headers: { authorization: `Bearer ${regular.token}` },
    });
    assert.equal(denied.statusCode, 403);

    // Admin fetches and resolves feedback -> AuditLog created
    const inboxRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/feedback?status=NEW',
      headers: { authorization: `Bearer ${admin.token}` },
    });
    assert.equal(inboxRes.statusCode, 200);
    assert.ok(JSON.parse(inboxRes.body).data.items.some((i: any) => i.id === fbId));

    const resolveRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/feedback/${fbId}`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { status: 'RESOLVED', adminNotes: 'Fixed hysteresis in v1.1.1' },
    });
    assert.equal(resolveRes.statusCode, 200);
    assert.equal(JSON.parse(resolveRes.body).data.status, 'RESOLVED');

    const audit = await prisma.auditLog.findFirst({
      where: { adminId: admin.user.id, action: 'UPDATE_FEEDBACK_STATUS', targetId: fbId },
    });
    assert.ok(audit, 'Resolving feedback should write AuditLog');

    // Review prompt 90-day cooldown check
    const firstCheck = await app.inject({
      method: 'POST',
      url: '/api/v1/growth/review-prompt/check',
      headers: { authorization: `Bearer ${regular.token}` },
      payload: { trigger: 'PR', recordPrompt: true },
    });
    assert.equal(firstCheck.statusCode, 200);
    assert.equal(JSON.parse(firstCheck.body).data.eligible, true);

    const secondCheck = await app.inject({
      method: 'POST',
      url: '/api/v1/growth/review-prompt/check',
      headers: { authorization: `Bearer ${regular.token}` },
      payload: { trigger: 'STREAK_7D', recordPrompt: false },
    });
    assert.equal(secondCheck.statusCode, 200);
    assert.equal(JSON.parse(secondCheck.body).data.eligible, false);
  });

  it('serves invite deep-link previews (club/event/run), store helpers, and legal pages', async () => {
    const host = await createUser('Invite Host');
    const club = await prisma.club.create({
      data: {
        name: 'Carthage Flyers',
        slug: `carthage-flyers-${Date.now()}`,
        type: 'LOCAL_CLUB',
        sportId: runningSportId,
        city: 'Carthage',
        privacy: 'OPEN',
        createdById: host.user.id,
        memberCount: 1,
      },
    });
    clubIds.push(club.id);

    const event = await prisma.event.create({
      data: {
        title: 'Sunday Sunrise 10K',
        description: 'Open community run',
        organizerId: host.user.id,
        sportId: runningSportId,
        locationName: 'La Marsa Corniche',
        lat: 36.88,
        lng: 10.32,
        startAt: new Date(Date.now() + 86400_000),
      },
    });
    eventIds.push(event.id);

    const clubInvite = await app.inject({ method: 'GET', url: `/api/v1/growth/invite/club/${club.id}` });
    assert.equal(clubInvite.statusCode, 200);
    assert.equal(JSON.parse(clubInvite.body).data.links.deepLink, `mobile://invite/club/${club.id}`);

    const eventInvite = await app.inject({ method: 'GET', url: `/api/v1/growth/invite/event/${event.id}` });
    assert.equal(eventInvite.statusCode, 200);
    assert.equal(JSON.parse(eventInvite.body).data.links.deepLink, `mobile://invite/event/${event.id}`);

    const runInvite = await app.inject({ method: 'GET', url: `/api/v1/growth/invite/run/${host.user.id}` });
    assert.equal(runInvite.statusCode, 200);
    assert.ok(JSON.parse(runInvite.body).data.links.shareMessage.includes('Run with me'));

    const privacyHtml = await app.inject({ method: 'GET', url: '/legal/privacy' });
    assert.equal(privacyHtml.statusCode, 200);
    assert.ok(privacyHtml.body.includes('Privacy Policy'));

    const termsJson = await app.inject({ method: 'GET', url: '/legal/terms?format=json' });
    assert.equal(termsJson.statusCode, 200);
    assert.equal(JSON.parse(termsJson.body).data.title, 'Terms of Service');

    const storeHelpers = await app.inject({ method: 'GET', url: '/api/v1/growth/store-helpers' });
    assert.equal(storeHelpers.statusCode, 200);
    assert.ok(JSON.parse(storeHelpers.body).data.screenshotChecklist.length >= 5);
  });
});
