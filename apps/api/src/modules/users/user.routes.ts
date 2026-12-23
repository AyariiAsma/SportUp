import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import {
  minScoreForLevel,
  updateProfileSchema,
  deleteAccountSchema,
  scorePartnerMatch,
} from '@sportup/shared';
import { buildRank } from '../rank/rank.service';
import { deleteUserAndRelatedData } from '../../lib/userDeletion';
import { syncUserPreferredSportsAndCommunities } from '../../lib/sportCommunitySync';
import { isFeatureEnabledForUser } from '../../lib/featureFlags';

// Helper: build full user profile with running stats
async function buildUserProfile(userId: string, currentUserId?: string | null) {
  const user = await prisma.user.findUnique({
    where: { id: userId, isActive: true },
    select: {
      id: true,
      email: true,
      name: true,
      username: true,
      avatar: true,
      bio: true,
      city: true,
      region: true,
      locality: true,
      country: true,
      lat: true,
      lng: true,
      role: true,
      isActive: true,
      runningLevel: true,
      rankScore: true,
      totalDistanceKm: true,
      preferredSports: true,
      isVerified: true,
      isOnline: true,
      lastSeenAt: true,
      createdAt: true,
      _count: {
        select: {
          followers: true,
          following: true,
          organizedEvents: true,
          posts: true,
        },
      },
    },
  });

  if (!user) return null;

  // Running stats
  const [runsJoined, runsCompleted, runsAttended] = await Promise.all([
    prisma.eventParticipant.count({
      where: { userId, status: 'CONFIRMED' },
    }),
    prisma.eventParticipant.count({
      where: {
        userId,
        status: 'CONFIRMED',
        event: { status: 'COMPLETED' },
      },
    }),
    prisma.eventParticipant.count({
      where: { userId, status: 'CONFIRMED', attendance: 'PRESENT' },
    }),
  ]);

  let isFollowing = false;
  if (currentUserId && currentUserId !== userId) {
    const follow = await prisma.follow.findUnique({
      where: { followerId_followingId: { followerId: currentUserId, followingId: userId } },
    });
    isFollowing = !!follow;
  }

  return {
    ...user,
    followersCount: user._count.followers,
    followingCount: user._count.following,
    runsJoined,
    runsOrganized: user._count.organizedEvents,
    runsCompleted,
    runsAttended,
    postsCount: user._count.posts,
    isFollowing,
    rank: buildRank(user.rankScore),
    _count: undefined,
  };
}

export async function userRoutes(app: FastifyInstance) {
  // ─── Search Users ──────────────────────────────────────

  app.get('/search', async (request, reply) => {
    const { q = '', limit = '10' } = request.query as { q?: string; limit?: string };

    if (!q || q.length < 2) {
      return reply.send({ success: true, data: [] });
    }

    const users = await prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { username: { contains: q, mode: 'insensitive' } },
          { name: { contains: q, mode: 'insensitive' } },
        ],
      },
      take: Math.min(parseInt(limit), 20),
      select: { id: true, name: true, username: true, avatar: true, isOnline: true },
    });

    return reply.send({ success: true, data: users });
  });

  // ─── Get Own Profile ───────────────────────────────────


  app.get('/me', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.user as { id: string };

    const profile = await buildUserProfile(id, id);
    if (!profile) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    return reply.send({ success: true, data: profile });
  });

  // ─── Onboarding 60s Welcome Suggestions ────────────────

  app.get('/me/welcome-suggestions', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.user as { id: string };
    const { city: queryCity } = request.query as { city?: string };

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        city: true,
        lat: true,
        lng: true,
        runningLevel: true,
        preferredSports: true,
        preferredSportsList: { select: { sportId: true } },
      },
    });
    if (!user) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    const sportIds = Array.from(
      new Set([...(user.preferredSports || []), ...user.preferredSportsList.map((s) => s.sportId)])
    );
    const city = queryCity?.trim() || user.city?.trim() || null;

    const [partnersEnabled, eventsEnabled, clubsEnabled] = await Promise.all([
      isFeatureEnabledForUser('partners', id),
      isFeatureEnabledForUser('events', id),
      isFeatureEnabledForUser('clubs', id),
    ]);

    const [candidatePartners, eventsRaw, clubsRaw] = await Promise.all([
      partnersEnabled
        ? prisma.partnerRequest.findMany({
            where: {
              authorId: { not: id },
              status: 'OPEN',
              ...(sportIds.length > 0 ? { sportId: { in: sportIds } } : {}),
            },
            include: {
              author: { select: { id: true, name: true, username: true, avatar: true, runningLevel: true } },
              sport: true,
            },
            orderBy: { createdAt: 'desc' },
            take: 25,
          })
        : Promise.resolve([]),
      eventsEnabled
        ? prisma.event.findMany({
            where: {
              status: { in: ['PUBLISHED', 'UPCOMING'] },
              startAt: { gte: new Date() },
              ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
              ...(sportIds.length > 0 ? { sportId: { in: sportIds } } : {}),
            },
            include: {
              sport: true,
              organizer: { select: { id: true, name: true, username: true, avatar: true } },
              _count: { select: { participants: { where: { status: 'CONFIRMED' } } } },
            },
            orderBy: { startAt: 'asc' },
            take: 3,
          })
        : Promise.resolve([]),
      clubsEnabled
        ? prisma.club.findMany({
            where: {
              ...(sportIds.length > 0 ? { sportId: { in: sportIds } } : {}),
              ...(city ? { OR: [{ city: { equals: city, mode: 'insensitive' } }, { type: 'SPORT_COMMUNITY' }] } : {}),
            },
            include: {
              sport: true,
              members: { where: { userId: id }, select: { status: true } },
              _count: { select: { members: { where: { status: 'ACTIVE' } } } },
            },
            orderBy: [{ type: 'desc' }, { memberCount: 'desc' }],
            take: 2,
          })
        : Promise.resolve([]),
    ]);

    const partners = candidatePartners
      .map((p) => {
        const { score, distanceKm } = scorePartnerMatch(
          {
            id: p.id,
            sportId: p.sportId,
            level: p.level,
            lat: p.lat,
            lng: p.lng,
            metadata: (p.metadata as Record<string, unknown>) ?? null,
          },
          { preferredSportIds: sportIds, level: user.runningLevel, lat: user.lat, lng: user.lng }
        );
        return { ...p, matchScore: score, distanceKm };
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 3);

    return reply.send({
      success: true,
      data: {
        city,
        partners,
        events: eventsRaw.map((e) => ({
          ...e,
          participantCount: e._count.participants,
        })),
        clubs: clubsRaw.map((c) => ({
          ...c,
          memberCount: c._count.members,
          isMember: c.members[0]?.status === 'ACTIVE',
        })),
      },
    });
  });

  // ─── Update Own Profile ────────────────────────────────

  app.patch('/me', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.user as { id: string };
    const body = updateProfileSchema.parse(request.body);

    if (body.username) {
      const existing = await prisma.user.findFirst({
        where: { username: body.username, NOT: { id } },
      });
      if (existing) {
        return reply.status(409).send({ success: false, message: 'Username is already taken' });
      }
    }

    const { preferredSportIds, preferredSports, ...restBody } = body;
    const data: Record<string, unknown> = { ...restBody };
    const rawAvatar = (request.body as any)?.avatar;
    if (rawAvatar !== undefined) {
      data.avatar = rawAvatar;
    }

    if (body.runningLevel) {
      const current = await prisma.user.findUniqueOrThrow({ where: { id }, select: { rankScore: true } });
      data.rankScore = Math.max(current.rankScore, minScoreForLevel(body.runningLevel));
    }

    await prisma.user.update({ where: { id }, data });

    const requestedSports = preferredSportIds ?? preferredSports;
    if (requestedSports) {
      await syncUserPreferredSportsAndCommunities(prisma, id, requestedSports);
    }

    const profile = await buildUserProfile(id, id);
    return reply.send({ success: true, data: profile });
  });

  // ─── Export Own Personal Data ──────────────────────────

  app.get(
    '/me/export',
    {
      preHandler: [app.authenticate],
      config: { rateLimit: { max: 5, timeWindow: '15 minutes' } },
    },
    async (request, reply) => {
      const { id } = request.user as { id: string };
      const [
        user,
        settings,
        privacyZones,
        runSessions,
        posts,
        comments,
        clubs,
        events,
        pointsTransactions,
      ] = await Promise.all([
        prisma.user.findUnique({
          where: { id },
          select: {
            id: true,
            email: true,
            name: true,
            username: true,
            bio: true,
            city: true,
            region: true,
            country: true,
            runningLevel: true,
            preferredSports: true,
            totalDistanceKm: true,
            rankScore: true,
            createdAt: true,
          },
        }),
        prisma.userSettings.findUnique({ where: { userId: id } }),
        prisma.privacyZone.findMany({ where: { userId: id } }),
        prisma.runSession.findMany({
          where: { userId: id },
          orderBy: { startTime: 'desc' },
          take: 500,
        }),
        prisma.post.findMany({
          where: { authorId: id },
          orderBy: { createdAt: 'desc' },
          take: 500,
        }),
        prisma.comment.findMany({
          where: { authorId: id },
          orderBy: { createdAt: 'desc' },
          take: 500,
        }),
        prisma.clubMember.findMany({
          where: { userId: id },
          include: { club: { select: { id: true, name: true, slug: true } } },
        }),
        prisma.eventParticipant.findMany({
          where: { userId: id },
          include: { event: { select: { id: true, title: true, startAt: true } } },
        }),
        prisma.pointsTransaction.findMany({
          where: { userId: id },
          orderBy: { createdAt: 'desc' },
          take: 500,
        }),
      ]);

      if (!user) {
        return reply.status(404).send({ success: false, message: 'User not found' });
      }

      const payload = {
        exportedAt: new Date().toISOString(),
        profile: user,
        settings,
        privacyZones,
        runSessions,
        posts,
        comments,
        clubs,
        events,
        pointsTransactions,
      };

      reply.header('Content-Type', 'application/json; charset=utf-8');
      reply.header('Content-Disposition', 'attachment; filename="sportup-data-export.json"');
      return reply.send(payload);
    }
  );

  // ─── Permanently Delete Own Account ──────────────────────

  app.delete(
    '/me',
    {
      preHandler: [app.authenticate],
      config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
    },
    async (request, reply) => {
      const { id } = request.user as { id: string };
      deleteAccountSchema.parse(request.body);

      const existing = await prisma.user.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!existing) {
        return reply.status(404).send({ success: false, message: 'User not found' });
      }

      await prisma.$transaction(async (tx) => {
        await deleteUserAndRelatedData(tx, id);
      });

      return reply.send({ success: true, message: 'Account permanently deleted' });
    }
  );

  // ─── Get Public Profile ────────────────────────────────

  app.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    let currentUserId: string | null = null;

    try {
      await request.jwtVerify();
      currentUserId = (request.user as { id: string }).id;
    } catch { /* Not authenticated */ }

    const profile = await buildUserProfile(id, currentUserId);
    if (!profile) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    return reply.send({ success: true, data: profile });
  });

  // ─── Follow User ───────────────────────────────────────

  app.post('/:id/follow', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: followingId } = request.params as { id: string };
    const { id: followerId } = request.user as { id: string };

    if (followerId === followingId) {
      return reply.status(400).send({ success: false, message: 'You cannot follow yourself' });
    }

    const targetUser = await prisma.user.findUnique({ where: { id: followingId } });
    if (!targetUser) return reply.status(404).send({ success: false, message: 'User not found' });

    try {
      await prisma.follow.create({ data: { followerId, followingId } });
      await prisma.notification.create({
        data: {
          userId: followingId,
          type: 'NEW_FOLLOWER',
          title: 'New Follower',
          body: `${targetUser.name} started following you`,
          data: { followerId },
        },
      });
    } catch { /* Already following */ }

    return reply.send({ success: true, message: 'Following' });
  });

  // ─── Get User Followers ─────────────────────────────────

  app.get('/:id/followers', async (request, reply) => {
    const { id: userId } = request.params as { id: string };

    const followers = await prisma.follow.findMany({
      where: { followingId: userId, follower: { isActive: true } },
      select: {
        follower: {
          select: {
            id: true,
            name: true,
            username: true,
            avatar: true,
            city: true,
            runningLevel: true,
            rankScore: true,
            isOnline: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return reply.send({ success: true, data: followers.map((f) => f.follower) });
  });

  // ─── Get User Following ─────────────────────────────────

  app.get('/:id/following', async (request, reply) => {
    const { id: userId } = request.params as { id: string };

    const following = await prisma.follow.findMany({
      where: { followerId: userId, following: { isActive: true } },
      select: {
        following: {
          select: {
            id: true,
            name: true,
            username: true,
            avatar: true,
            city: true,
            runningLevel: true,
            rankScore: true,
            isOnline: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return reply.send({ success: true, data: following.map((f) => f.following) });
  });

  // ─── Unfollow User ─────────────────────────────────────

  app.delete('/:id/follow', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: followingId } = request.params as { id: string };
    const { id: followerId } = request.user as { id: string };

    await prisma.follow.deleteMany({ where: { followerId, followingId } });
    return reply.send({ success: true, message: 'Unfollowed' });
  });

  // ─── Presence Heartbeat ────────────────────────────────

  app.post('/presence', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    
    await prisma.user.update({
      where: { id: userId },
      data: {
        isOnline: true,
        lastSeenAt: new Date(),
      }
    });

    return reply.send({ success: true });
  });

  // ─── Get Online / Active Users ─────────────────────────

  app.get('/online', async (request, reply) => {
    const users = await prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        username: true,
        avatar: true,
        city: true,
        runningLevel: true,
        rankScore: true,
        isOnline: true,
        lastSeenAt: true,
      },
      orderBy: [{ isOnline: 'desc' }, { lastSeenAt: 'desc' }],
      take: 100,
    });

    return reply.send({ success: true, data: users });
  });
}
