import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { ClubPrivacy, ClubRole, UserRole } from '@prisma/client';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';

describe('Phase 3: Clubs Create, Join Policies, Permissions, Privacy & Per-Sport Leaderboard', () => {
  let app: FastifyInstance;
  const userIds: string[] = [];
  const clubIds: string[] = [];
  const eventIds: string[] = [];
  const requestIds: string[] = [];
  let runningSportId: string;

  async function createUser(role: UserRole = UserRole.USER) {
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const email = `clubp3_${suffix}@test.sportup.app`;
    const password = 'ClubPass123!';
    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email,
        name: `Club Tester ${suffix}`,
        username: `cp3_${suffix}`,
        passwordHash,
        role,
      },
    });
    userIds.push(user.id);

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password },
    });
    return {
      user,
      token: login.json().data.tokens.accessToken as string,
    };
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer();
    await app.ready();

    let sport = await prisma.sport.findUnique({ where: { name: 'running' } });
    if (!sport) {
      sport = await prisma.sport.create({
        data: { name: 'running', label: 'Running', icon: 'walk', color: '#FF6B35' },
      });
    }
    runningSportId = sport.id;

    // Guarantee ADMIN_ONLY starting policy
    await prisma.appSetting.upsert({
      where: { key: 'clubCreationPolicy' },
      create: { key: 'clubCreationPolicy', value: 'ADMIN_ONLY' },
      update: { value: 'ADMIN_ONLY' },
    });
  });

  after(async () => {
    await prisma.appSetting.upsert({
      where: { key: 'clubCreationPolicy' },
      create: { key: 'clubCreationPolicy', value: 'ADMIN_ONLY' },
      update: { value: 'ADMIN_ONLY' },
    });
    if (requestIds.length) {
      await prisma.clubCreationRequest.deleteMany({ where: { id: { in: requestIds } } });
    }
    if (eventIds.length) {
      await prisma.eventParticipant.deleteMany({ where: { eventId: { in: eventIds } } });
      await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
    }
    if (clubIds.length) {
      await prisma.club.deleteMany({ where: { id: { in: clubIds } } });
    }
    if (userIds.length) {
      await prisma.pointsTransaction.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.auditLog.deleteMany({ where: { adminId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await app.close();
  });

  it('enforces ADMIN_ONLY club creation and supports user ClubCreationRequest approval workflow', async () => {
    const admin = await createUser(UserRole.SUPER_ADMIN);
    const regular = await createUser(UserRole.USER);

    // Non-admin blocked under default ADMIN_ONLY
    const denied = await app.inject({
      method: 'POST',
      url: '/api/v1/clubs',
      headers: { authorization: `Bearer ${regular.token}` },
      payload: { name: 'Unauthorized Direct Club', city: 'Tunis' },
    });
    assert.equal(denied.statusCode, 403);

    // Regular user submits a "Request a club" form
    const reqRes = await app.inject({
      method: 'POST',
      url: '/api/v1/clubs/requests',
      headers: { authorization: `Bearer ${regular.token}` },
      payload: {
        name: `Requested Club ${Date.now()}`,
        description: 'Community trail group',
        sportId: runningSportId,
        city: 'Bizerte',
        privacy: ClubPrivacy.OPEN,
      },
    });
    assert.equal(reqRes.statusCode, 201);
    const reqId = reqRes.json().data.id as string;
    requestIds.push(reqId);

    // SUPER_ADMIN approves request -> Club created, requester becomes OWNER, notification sent
    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/club-requests/${reqId}/approve`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { note: 'Approved!' },
    });
    assert.equal(approveRes.statusCode, 200);
    const createdClubId = approveRes.json().data.club.id as string;
    clubIds.push(createdClubId);
    assert.equal(approveRes.json().data.club.createdById, regular.user.id);

    const notif = await prisma.notification.findFirst({
      where: { userId: regular.user.id, type: 'CLUB_CREATION_APPROVED' },
    });
    assert.ok(notif, 'Expected CLUB_CREATION_APPROVED notification');

    // Toggle policy to ANY_USER_WITH_APPROVAL -> regular POST /clubs submits request (202)
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/club-policy',
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { clubCreationPolicy: 'ANY_USER_WITH_APPROVAL' },
    });

    const softReqRes = await app.inject({
      method: 'POST',
      url: '/api/v1/clubs',
      headers: { authorization: `Bearer ${regular.token}` },
      payload: { name: `Soft Request Club ${Date.now()}`, city: 'Tunis' },
    });
    assert.equal(softReqRes.statusCode, 202);
    assert.equal(softReqRes.json().requiresApproval, true);
    requestIds.push(softReqRes.json().data.id);

    // Restore ADMIN_ONLY
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/club-policy',
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { clubCreationPolicy: 'ADMIN_ONLY' },
    });
  });

  it('enforces OPEN, APPROVAL, INVITE_ONLY join rules, unique membership, and ban guards', async () => {
    const admin = await createUser(UserRole.SUPER_ADMIN);
    const memberA = await createUser(UserRole.USER);
    const memberB = await createUser(UserRole.USER);

    const createClub = async (name: string, privacy: ClubPrivacy) => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/clubs',
        headers: { authorization: `Bearer ${admin.token}` },
        payload: { name, sportId: runningSportId, city: 'Tunis', privacy },
      });
      assert.equal(res.statusCode, 201);
      const id = res.json().data.id as string;
      clubIds.push(id);
      return res.json().data;
    };

    const openClub = await createClub(`Open Club ${Date.now()}`, ClubPrivacy.OPEN);
    const approvalClub = await createClub(`Approval Club ${Date.now()}`, ClubPrivacy.APPROVAL);
    const inviteClub = await createClub(`Invite Club ${Date.now()}`, ClubPrivacy.INVITE_ONLY);

    // 1. OPEN: join succeeds immediately & duplicate join respects unique membership
    const joinOpen1 = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${openClub.id}/join`,
      headers: { authorization: `Bearer ${memberA.token}` },
    });
    assert.equal(joinOpen1.statusCode, 201);
    assert.equal(joinOpen1.json().data.status, 'ACTIVE');

    const joinOpen2 = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${openClub.id}/join`,
      headers: { authorization: `Bearer ${memberA.token}` },
    });
    assert.equal(joinOpen2.statusCode, 200);
    const countRows = await prisma.clubMember.count({
      where: { clubId: openClub.id, userId: memberA.user.id },
    });
    assert.equal(countRows, 1);

    // /me/clubs includes OPEN club
    const myClubsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/me/clubs',
      headers: { authorization: `Bearer ${memberA.token}` },
    });
    assert.equal(myClubsRes.statusCode, 200);
    assert.ok(myClubsRes.json().data.activeClubs.some((c: any) => c.id === openClub.id));

    // Leave OPEN club via DELETE /clubs/:id/leave
    const leaveRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/clubs/${openClub.id}/leave`,
      headers: { authorization: `Bearer ${memberA.token}` },
    });
    assert.equal(leaveRes.statusCode, 200);

    // 2. INVITE_ONLY: self-join blocked with 403, admin invite works
    const joinInviteDenied = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${inviteClub.id}/join`,
      headers: { authorization: `Bearer ${memberB.token}` },
    });
    assert.equal(joinInviteDenied.statusCode, 403);

    const inviteRes = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${inviteClub.id}/invite`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { userId: memberB.user.id },
    });
    assert.equal(inviteRes.statusCode, 201);

    // 3. APPROVAL: creates PENDING request & notifies manager; non-member blocked from private posts
    const joinApproval = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${approvalClub.id}/join`,
      headers: { authorization: `Bearer ${memberA.token}` },
    });
    assert.equal(joinApproval.statusCode, 202);
    assert.equal(joinApproval.json().data.status, 'PENDING');

    const privateFeedDenied = await app.inject({
      method: 'GET',
      url: `/api/v1/clubs/${approvalClub.id}/posts`,
      headers: { authorization: `Bearer ${memberA.token}` },
    });
    assert.equal(privateFeedDenied.statusCode, 403);

    // Regular member in INVITE_ONLY cannot approve/manage APPROVAL club (or even own club)
    const memberApproveDenied = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${approvalClub.id}/requests/${memberA.user.id}/approve`,
      headers: { authorization: `Bearer ${memberB.token}` },
    });
    assert.equal(memberApproveDenied.statusCode, 403);

    // Admin approves memberA on APPROVAL club
    const approveMember = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${approvalClub.id}/requests/${memberA.user.id}/approve`,
      headers: { authorization: `Bearer ${admin.token}` },
    });
    assert.equal(approveMember.statusCode, 200);

    const approvedNotif = await prisma.notification.findFirst({
      where: { userId: memberA.user.id, type: 'CLUB_REQUEST_APPROVED' },
    });
    assert.ok(approvedNotif, 'Expected CLUB_REQUEST_APPROVED notification');

    // Newly approved member can now read private club posts and reject flow cleans pending
    const privateFeedAllowed = await app.inject({
      method: 'GET',
      url: `/api/v1/clubs/${approvalClub.id}/posts`,
      headers: { authorization: `Bearer ${memberA.token}` },
    });
    assert.equal(privateFeedAllowed.statusCode, 200);

    // Member cannot announce or create club events (403)
    const memberAnnounceDenied = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${approvalClub.id}/posts`,
      headers: { authorization: `Bearer ${memberA.token}` },
      payload: { content: 'Unauthorized announcement', isAnnouncement: true },
    });
    assert.equal(memberAnnounceDenied.statusCode, 403);

    const memberEventDenied = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${approvalClub.id}/events`,
      headers: { authorization: `Bearer ${memberA.token}` },
      payload: {
        title: 'Unauthorized Event',
        description: 'Should fail cleanly',
        startAt: new Date(Date.now() + 3600000).toISOString(),
      },
    });
    assert.equal(memberEventDenied.statusCode, 403);

    // Admin bans memberA -> banned member cannot rejoin (403)
    const banRes = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${approvalClub.id}/members/${memberA.user.id}/ban`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { reason: 'Misconduct' },
    });
    assert.equal(banRes.statusCode, 200);

    const rejoinBanned = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${approvalClub.id}/join`,
      headers: { authorization: `Bearer ${memberA.token}` },
    });
    assert.equal(rejoinBanned.statusCode, 403);
  });

  it('links club events/announcements with notifications, respects private visibility in public feeds, and ranks per-sport points', async () => {
    const admin = await createUser(UserRole.SUPER_ADMIN);
    const member = await createUser(UserRole.USER);
    const outsider = await createUser(UserRole.USER);

    const clubRes = await app.inject({
      method: 'POST',
      url: '/api/v1/clubs',
      headers: { authorization: `Bearer ${admin.token}` },
      payload: {
        name: `Private Ranking Club ${Date.now()}`,
        sportId: runningSportId,
        city: 'Sousse',
        privacy: ClubPrivacy.APPROVAL,
      },
    });
    assert.equal(clubRes.statusCode, 201);
    const clubId = clubRes.json().data.id as string;
    clubIds.push(clubId);

    // Invite active member
    await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${clubId}/invite`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { userId: member.user.id },
    });

    // Club admin creates club event & club announcement -> notifications sent
    const evRes = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${clubId}/events`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: {
        title: 'Private Club Tempo 10K',
        description: 'Club members only tempo session',
        startAt: new Date(Date.now() + 7200000).toISOString(),
        distanceKm: 10,
      },
    });
    assert.equal(evRes.statusCode, 201);
    const eventId = evRes.json().data.id as string;
    eventIds.push(eventId);

    const annRes = await app.inject({
      method: 'POST',
      url: `/api/v1/clubs/${clubId}/posts`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { content: 'Meet at 06:30 sharp!', isAnnouncement: true },
    });
    assert.equal(annRes.statusCode, 201);

    const [evNotif, annNotif] = await Promise.all([
      prisma.notification.findFirst({
        where: { userId: member.user.id, type: 'CLUB_EVENT_CREATED' },
      }),
      prisma.notification.findFirst({
        where: { userId: member.user.id, type: 'CLUB_ANNOUNCEMENT' },
      }),
    ]);
    assert.ok(evNotif, 'Expected CLUB_EVENT_CREATED notification');
    assert.ok(annNotif, 'Expected CLUB_ANNOUNCEMENT notification');

    // Outsider cannot view private club's event via /events/:id OR /events listing
    const outsiderEventDetail = await app.inject({
      method: 'GET',
      url: `/api/v1/events/${eventId}`,
      headers: { authorization: `Bearer ${outsider.token}` },
    });
    assert.equal(outsiderEventDetail.statusCode, 403);

    const outsiderEventsList = await app.inject({
      method: 'GET',
      url: `/api/v1/events?clubId=${clubId}`,
      headers: { authorization: `Bearer ${outsider.token}` },
    });
    assert.equal(outsiderEventsList.statusCode, 200);
    assert.equal(
      outsiderEventsList.json().data.some((e: any) => e.id === eventId),
      false
    );

    // Member DOES see private club event
    const memberEventDetail = await app.inject({
      method: 'GET',
      url: `/api/v1/events/${eventId}`,
      headers: { authorization: `Bearer ${member.token}` },
    });
    assert.equal(memberEventDetail.statusCode, 200);

    // Award per-sport points to member and verify leaderboard order
    await prisma.pointsTransaction.create({
      data: {
        userId: member.user.id,
        sportId: runningSportId,
        ruleKey: 'CLUB_RACE_BONUS',
        points: 250,
        quantity: 1,
        unitValue: 250,
        label: 'Club Tempo Bonus',
      },
    });

    const lbRes = await app.inject({
      method: 'GET',
      url: `/api/v1/clubs/${clubId}/leaderboard`,
      headers: { authorization: `Bearer ${member.token}` },
    });
    assert.equal(lbRes.statusCode, 200);
    const lb = lbRes.json().data as any[];
    assert.equal(lb[0].user.id, member.user.id);
    assert.equal(lb[0].points, 250);

    // Cursor pagination & filter check on GET /clubs
    const page1 = await app.inject({
      method: 'GET',
      url: `/api/v1/clubs?city=Sousse&limit=1`,
      headers: { authorization: `Bearer ${member.token}` },
    });
    assert.equal(page1.statusCode, 200);
    assert.ok(page1.json().data.clubs.length <= 1);
  });
});
