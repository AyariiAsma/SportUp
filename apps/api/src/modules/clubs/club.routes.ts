import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import {
  ClubCreationRequestStatus,
  ClubMemberStatus,
  ClubPrivacy,
  ClubRole,
  ClubType,
  NotificationType,
  SportActivityType,
  UserRole,
} from '@prisma/client';
import {
  banClubMemberSchema,
  clubQuerySchema,
  clubSuggestionQuerySchema,
  createClubEventSchema,
  createClubPostSchema,
  createClubRequestSchema,
  createClubSchema,
  inviteClubMemberSchema,
  updateClubMemberRoleSchema,
  updateClubSchema,
  validateEventExtra,
} from '@sportup/shared';
import { prisma } from '../../prisma/client';
import {
  canViewPrivateClubContent,
  generateUniqueClubSlug,
  getClubCreationPolicy,
  hasClubAdminRole,
  hasClubManagerRole,
  normalizeClubPrivacy,
  notifyActiveClubMembers,
  notifyClubManagers,
} from '../../lib/clubHelpers';
import { resolveSportByIdOrName, sportSlugFromActivityType } from '../../lib/sportResolver';
import { isFeatureEnabledForUser, requireFeature } from '../../lib/featureFlags';

async function getCallerIdentity(request: any): Promise<{ id: string; role: UserRole }> {
  await request.jwtVerify();
  const id = (request.user as { id: string }).id;
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) {
    const err: any = new Error('Unauthorized');
    err.statusCode = 401;
    throw err;
  }
  return { id: user.id, role: user.role };
}

async function resolveClubByIdOrSlug(idOrSlug: string) {
  return prisma.club.findFirst({
    where: {
      OR: [{ id: idOrSlug }, { slug: idOrSlug }],
    },
    include: {
      sport: true,
    },
  });
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

async function listClubsHandler(request: any, reply: any) {
  const caller = await getCallerIdentity(request);
  const query = clubQuerySchema.parse(request.query);

  const where: any = {};
  if (query.type) where.type = query.type as ClubType;
  if (query.sportId) {
    const resolvedSport = await resolveSportByIdOrName(prisma, query.sportId);
    where.sportId = resolvedSport ? resolvedSport.id : query.sportId;
  }
  if (query.sportType) where.sportType = query.sportType;
  if (query.privacy) where.privacy = query.privacy as ClubPrivacy;
  if (query.city) where.city = { contains: query.city.trim(), mode: 'insensitive' };
  if (query.region) where.region = { contains: query.region.trim(), mode: 'insensitive' };

  const trimmedSearch = query.search?.trim() || '';
  const normalizedSearch = trimmedSearch ? normalizeSearchText(trimmedSearch) : '';

  const [rawRows, policy] = await Promise.all([
    prisma.club.findMany({
      where,
      ...(normalizedSearch
        ? {}
        : query.cursor
          ? { cursor: { id: query.cursor }, skip: 1 }
          : { skip: (query.page - 1) * query.limit }),
      ...(normalizedSearch ? { take: 500 } : { take: query.limit + 1 }),
      include: {
        sport: true,
        members: {
          where: { userId: caller.id },
          select: { userId: true, role: true, status: true },
        },
        _count: {
          select: {
            members: { where: { status: ClubMemberStatus.ACTIVE } },
            challenges: true,
            events: true,
          },
        },
      },
      orderBy: [{ memberCount: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    }),
    getClubCreationPolicy(prisma),
  ]);

  let total: number;
  let pageRows: typeof rawRows;
  let hasMore: boolean;

  if (normalizedSearch) {
    // Name-only, case-insensitive, accent-insensitive match
    const filtered = rawRows.filter((c) => normalizeSearchText(c.name).includes(normalizedSearch));
    total = filtered.length;
    const startIdx = query.cursor
      ? Math.max(0, filtered.findIndex((c) => c.id === query.cursor) + 1)
      : (query.page - 1) * query.limit;
    const sliced = filtered.slice(startIdx, startIdx + query.limit + 1);
    hasMore = sliced.length > query.limit;
    pageRows = hasMore ? sliced.slice(0, query.limit) : sliced;
  } else {
    total = await prisma.club.count({ where });
    hasMore = rawRows.length > query.limit;
    pageRows = hasMore ? rawRows.slice(0, query.limit) : rawRows;
  }

  const nextCursor = hasMore && pageRows.length > 0 ? pageRows[pageRows.length - 1].id : null;

  const formatted = pageRows.map((c) => {
    const mine = c.members[0] || null;
    const activeCount = c._count.members;
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      type: c.type,
      isOfficial: c.isOfficial,
      description: c.description,
      coverUrl: c.coverUrl,
      avatarUrl: c.avatarUrl,
      sportId: c.sportId,
      sport: c.sport,
      city: c.city,
      region: c.region,
      country: c.country,
      sportType: c.sportType,
      privacy: c.privacy,
      isPrivate: c.isPrivate,
      createdById: c.createdById,
      memberCount: activeCount,
      membersCount: activeCount,
      challengesCount: c._count.challenges,
      eventsCount: c._count.events,
      isMember: mine?.status === ClubMemberStatus.ACTIVE,
      myStatus: mine?.status || null,
      myRole: mine?.role || null,
    };
  });

  return reply.send({
    success: true,
    data: {
      clubs: formatted,
      total,
      page: query.page,
      totalPages: Math.ceil(total / query.limit),
      nextCursor,
      hasMore,
      clubCreationPolicy: policy,
    },
  });
}

async function listMyClubsHandler(request: any, reply: any) {
  const caller = await getCallerIdentity(request);
  const memberships = await prisma.clubMember.findMany({
    where: {
      userId: caller.id,
      status: { in: [ClubMemberStatus.ACTIVE, ClubMemberStatus.PENDING] },
    },
    orderBy: [{ status: 'asc' }, { joinedAt: 'desc' }],
    include: {
      club: {
        include: {
          sport: true,
          _count: {
            select: {
              members: { where: { status: ClubMemberStatus.ACTIVE } },
              challenges: true,
              events: true,
            },
          },
        },
      },
    },
  });

  const clubs = memberships.map((m) => ({
    id: m.club.id,
    name: m.club.name,
    slug: m.club.slug,
    type: m.club.type,
    isOfficial: m.club.isOfficial,
    description: m.club.description,
    coverUrl: m.club.coverUrl,
    avatarUrl: m.club.avatarUrl,
    sportId: m.club.sportId,
    sport: m.club.sport,
    city: m.club.city,
    region: m.club.region,
    country: m.club.country,
    sportType: m.club.sportType,
    privacy: m.club.privacy,
    isPrivate: m.club.isPrivate,
    memberCount: m.club._count.members,
    membersCount: m.club._count.members,
    eventsCount: m.club._count.events,
    challengesCount: m.club._count.challenges,
    isMember: m.status === ClubMemberStatus.ACTIVE,
    myStatus: m.status,
    myRole: m.role,
    joinedAt: m.joinedAt,
  }));

  return reply.send({
    success: true,
    data: {
      clubs,
      activeClubs: clubs.filter((c) => c.myStatus === ClubMemberStatus.ACTIVE),
      pendingClubs: clubs.filter((c) => c.myStatus === ClubMemberStatus.PENDING),
    },
  });
}

export const meClubsRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.addHook('preHandler', requireFeature('clubs'));
  fastify.get('/clubs', listMyClubsHandler);
};

export const clubRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.addHook('preHandler', requireFeature('clubs'));
  // GET /clubs & GET /clubs/explore - search & filter with cursor pagination
  fastify.get('/', listClubsHandler);
  fastify.get('/explore', listClubsHandler);

  // GET /clubs/me - alias for /me/clubs
  fastify.get('/me', listMyClubsHandler);

  // GET /clubs/suggest - suggests "{Sport} · {City}" when no local club exists there
  fastify.get('/suggest', async (request, reply) => {
    await getCallerIdentity(request);
    const query = clubSuggestionQuerySchema.parse(request.query);
    const sport = await resolveSportByIdOrName(prisma, query.sportId);
    if (!sport) {
      return reply.status(400).send({ success: false, message: 'Invalid sport selected' });
    }

    const existingClubs = await prisma.club.findMany({
      where: {
        sportId: sport.id,
        type: ClubType.LOCAL_CLUB,
        city: { equals: query.city, mode: 'insensitive' },
      },
      select: { id: true, name: true, slug: true, memberCount: true },
      take: 5,
    });

    return reply.send({
      success: true,
      data: {
        exists: existingClubs.length > 0,
        existingCount: existingClubs.length,
        existingClubs,
        suggestedName: `${sport.label} · ${query.city}`,
        sport: { id: sport.id, name: sport.name, label: sport.label },
        city: query.city,
      },
    });
  });

  // POST /clubs/requests - user requests a new club for admin approval
  fastify.post('/requests', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const body = createClubRequestSchema.parse(request.body);

    let resolvedSportId: string | null = null;
    if (body.sportId) {
      const sport = await resolveSportByIdOrName(prisma, body.sportId);
      if (!sport) {
        return reply.status(400).send({ success: false, message: 'Invalid sport selected' });
      }
      resolvedSportId = sport.id;
    }

    const reqRow = await prisma.clubCreationRequest.create({
      data: {
        requesterId: caller.id,
        name: body.name,
        description: body.description,
        sportId: resolvedSportId,
        city: body.city,
        region: body.region,
        privacy: body.privacy as ClubPrivacy,
        avatarUrl: body.avatarUrl,
        coverUrl: body.coverUrl,
      },
      include: { sport: true },
    });

    return reply.status(201).send({
      success: true,
      data: reqRow,
      message: 'Club request submitted for admin review',
    });
  });

  // GET /clubs/requests/mine - view user's submitted club creation requests
  fastify.get('/requests/mine', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const requests = await prisma.clubCreationRequest.findMany({
      where: { requesterId: caller.id },
      orderBy: { createdAt: 'desc' },
      include: { sport: true },
    });
    return reply.send({ success: true, data: requests });
  });

  // POST /clubs - create a local club (or sport community for SUPER_ADMIN)
  fastify.post(
    '/',
    {
      config: {
        rateLimit: {
          max: process.env.NODE_ENV === 'test' ? 50 : 10,
          timeWindow: '1 hour',
        },
      },
    },
    async (request, reply) => {
      const caller = await getCallerIdentity(request);
      const body = createClubSchema.parse(request.body);
      const policy = await getClubCreationPolicy(prisma);

      if (caller.role !== UserRole.SUPER_ADMIN) {
        if (body.type === ClubType.SPORT_COMMUNITY) {
          return reply.status(403).send({
            success: false,
            message: 'Official sport communities can only be created by administrators.',
          });
        }

        if (policy === 'ADMIN_ONLY') {
          return reply.status(403).send({
            success: false,
            message: 'Only app administrators can create clubs. Submit a club request instead.',
          });
        }

        if (policy === 'ANY_USER_WITH_APPROVAL') {
          let reqSportId: string | null = null;
          if (body.sportId) {
            const s = await resolveSportByIdOrName(prisma, body.sportId);
            reqSportId = s?.id || null;
          }
          const { privacy } = normalizeClubPrivacy({ privacy: body.privacy, isPrivate: body.isPrivate });
          const pendingReq = await prisma.clubCreationRequest.create({
            data: {
              requesterId: caller.id,
              name: body.name,
              description: body.description,
              sportId: reqSportId,
              city: body.city,
              region: body.region,
              privacy,
              avatarUrl: body.avatarUrl,
              coverUrl: body.coverUrl,
            },
          });
          return reply.status(202).send({
            success: true,
            requiresApproval: true,
            data: pendingReq,
            message: 'Club submitted for administrator approval.',
          });
        }

        // LOCAL_CLUBS_OPEN default: any user may create up to 3 local clubs (sport + city required)
        if (!body.sportId || !body.city?.trim()) {
          return reply.status(400).send({
            success: false,
            message: 'Sport and city are required to create a local club.',
          });
        }

        const ownedLocalCount = await prisma.club.count({
          where: {
            createdById: caller.id,
            type: ClubType.LOCAL_CLUB,
          },
        });
        if (ownedLocalCount >= 3) {
          return reply.status(403).send({
            success: false,
            message: 'You can create at most 3 local clubs.',
          });
        }
      }

      const sportSlug = body.sportId || sportSlugFromActivityType(body.sportType);
      const resolvedSport = await resolveSportByIdOrName(prisma, sportSlug);
      if (!resolvedSport) {
        return reply.status(400).send({ success: false, message: 'Invalid sport selected' });
      }

      const requestedType =
        caller.role === UserRole.SUPER_ADMIN && body.type === ClubType.SPORT_COMMUNITY
          ? ClubType.SPORT_COMMUNITY
          : ClubType.LOCAL_CLUB;

      if (requestedType === ClubType.SPORT_COMMUNITY) {
        const existingCommunity = await prisma.club.findFirst({
          where: { sportId: resolvedSport.id, type: ClubType.SPORT_COMMUNITY },
          select: { id: true },
        });
        if (existingCommunity) {
          return reply.status(409).send({
            success: false,
            message: 'An official sport community already exists for this sport.',
          });
        }
      }

      const { privacy, isPrivate } = normalizeClubPrivacy({
        privacy: body.privacy,
        isPrivate: body.isPrivate,
      });
      const slug = await generateUniqueClubSlug(prisma, body.name, body.slug);

      const club = await prisma.club.create({
        data: {
          name: body.name,
          slug,
          type: requestedType,
          isOfficial: requestedType === ClubType.SPORT_COMMUNITY,
          description: body.description,
          coverUrl: body.coverUrl,
          avatarUrl: body.avatarUrl,
          sportId: resolvedSport.id,
          city: body.city?.trim() || null,
          region: body.region,
          country: body.country,
          sportType: body.sportType as SportActivityType,
          privacy,
          isPrivate,
          createdById: caller.id,
          memberCount: 1,
          members: {
            create: {
              userId: caller.id,
              role: ClubRole.OWNER,
              status: ClubMemberStatus.ACTIVE,
            },
          },
        },
        include: {
          sport: true,
          _count: { select: { members: { where: { status: ClubMemberStatus.ACTIVE } } } },
        },
      });

      return reply.status(201).send({
        success: true,
        data: {
          ...club,
          membersCount: club._count.members,
          isMember: true,
          myStatus: ClubMemberStatus.ACTIVE,
          myRole: ClubRole.OWNER,
        },
      });
    }
  );

  // GET /clubs/:id - club details (supports id or slug, respects privacy)
  fastify.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const { id: idOrSlug } = request.params;

    const baseClub = await resolveClubByIdOrSlug(idOrSlug);
    if (!baseClub) {
      return reply.status(404).send({ success: false, message: 'Club not found' });
    }

    const [membership, activeMembersCount, pendingCount] = await Promise.all([
      prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: baseClub.id, userId: caller.id } },
      }),
      prisma.clubMember.count({
        where: { clubId: baseClub.id, status: ClubMemberStatus.ACTIVE },
      }),
      prisma.clubMember.count({
        where: { clubId: baseClub.id, status: ClubMemberStatus.PENDING },
      }),
    ]);

    const isSuperAdmin = caller.role === UserRole.SUPER_ADMIN;
    const isActiveMember = membership?.status === ClubMemberStatus.ACTIVE;
    const canViewDetails =
      baseClub.privacy === ClubPrivacy.OPEN && !baseClub.isPrivate
        ? true
        : isSuperAdmin || isActiveMember;
    const canManage = isSuperAdmin || (isActiveMember && hasClubManagerRole(membership?.role));

    if (!canViewDetails) {
      return reply.send({
        success: true,
        data: {
          id: baseClub.id,
          name: baseClub.name,
          slug: baseClub.slug,
          description: baseClub.description,
          coverUrl: baseClub.coverUrl,
          avatarUrl: baseClub.avatarUrl,
          sportId: baseClub.sportId,
          sport: baseClub.sport,
          city: baseClub.city,
          region: baseClub.region,
          country: baseClub.country,
          sportType: baseClub.sportType,
          privacy: baseClub.privacy,
          isPrivate: baseClub.isPrivate,
          memberCount: activeMembersCount,
          membersCount: activeMembersCount,
          restricted: true,
          isMember: false,
          myStatus: membership?.status || null,
          myRole: membership?.role || null,
          canManage: false,
          members: [],
          upcomingEvents: [],
          challenges: [],
        },
      });
    }

    const [members, upcomingEvents, challenges, counts] = await Promise.all([
      prisma.clubMember.findMany({
        where: { clubId: baseClub.id, status: ClubMemberStatus.ACTIVE },
        take: 25,
        orderBy: [{ role: 'desc' }, { joinedAt: 'asc' }],
        include: {
          user: {
            select: { id: true, name: true, username: true, avatar: true, rankScore: true },
          },
        },
      }),
      prisma.event.findMany({
        where: {
          clubId: baseClub.id,
          startAt: { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) },
          status: { not: 'CANCELLED' },
        },
        orderBy: { startAt: 'asc' },
        take: 10,
        include: {
          sport: true,
          organizer: { select: { id: true, name: true, username: true, avatar: true } },
          _count: { select: { participants: { where: { status: 'CONFIRMED' } } } },
        },
      }),
      prisma.challenge.findMany({
        where: { clubId: baseClub.id, endDate: { gte: new Date() } },
        take: 5,
      }),
      prisma.club.findUnique({
        where: { id: baseClub.id },
        select: { _count: { select: { posts: true, challenges: true, events: true } } },
      }),
    ]);

    return reply.send({
      success: true,
      data: {
        ...baseClub,
        memberCount: activeMembersCount,
        membersCount: activeMembersCount,
        members,
        upcomingEvents,
        challenges,
        restricted: false,
        isMember: isActiveMember,
        myStatus: membership?.status || null,
        myRole: membership?.role || null,
        canManage,
        pendingRequestsCount: canManage ? pendingCount : 0,
        _count: {
          members: activeMembersCount,
          posts: counts?._count.posts || 0,
          challenges: counts?._count.challenges || 0,
          events: counts?._count.events || 0,
        },
      },
    });
  });

  // PATCH /clubs/:id - edit club (CLUB_ADMIN/OWNER or SUPER_ADMIN)
  fastify.patch<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const { id } = request.params;
    const body = updateClubSchema.parse(request.body);

    const club = await resolveClubByIdOrSlug(id);
    if (!club) {
      return reply.status(404).send({ success: false, message: 'Club not found' });
    }

    if (caller.role !== UserRole.SUPER_ADMIN) {
      const membership = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: club.id, userId: caller.id } },
      });
      if (!membership || membership.status !== ClubMemberStatus.ACTIVE || !hasClubAdminRole(membership.role)) {
        return reply.status(403).send({
          success: false,
          message: 'Only club administrators can edit this club',
        });
      }
    }

    let nextSportId = club.sportId;
    if (body.sportId !== undefined) {
      if (body.sportId === null) {
        nextSportId = null;
      } else {
        const s = await resolveSportByIdOrName(prisma, body.sportId);
        if (!s) return reply.status(400).send({ success: false, message: 'Invalid sport' });
        nextSportId = s.id;
      }
    }

    const privacyUpdate =
      body.privacy !== undefined || body.isPrivate !== undefined
        ? normalizeClubPrivacy({
          privacy: body.privacy ?? club.privacy,
          isPrivate: body.isPrivate,
        })
        : {};

    const updated = await prisma.club.update({
      where: { id: club.id },
      data: {
        name: body.name,
        description: body.description,
        coverUrl: body.coverUrl,
        avatarUrl: body.avatarUrl,
        sportId: nextSportId,
        city: body.city,
        region: body.region,
        country: body.country,
        sportType: body.sportType as any,
        ...privacyUpdate,
      },
      include: { sport: true },
    });

    return reply.send({ success: true, data: updated });
  });

  // POST /clubs/:id/join - join OPEN club or create PENDING request for APPROVAL club
  fastify.post<{ Params: { id: string } }>('/:id/join', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const { id } = request.params;

    const club = await resolveClubByIdOrSlug(id);
    if (!club) {
      return reply.status(404).send({ success: false, message: 'Club not found' });
    }

    const existing = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId: club.id, userId: caller.id } },
    });

    if (existing) {
      if (existing.status === ClubMemberStatus.BANNED) {
        return reply.status(403).send({
          success: false,
          message: 'You are banned from joining this club',
        });
      }
      if (existing.status === ClubMemberStatus.ACTIVE) {
        return reply.send({
          success: true,
          data: {
            isMember: true,
            status: ClubMemberStatus.ACTIVE,
            role: existing.role,
            message: 'Already a club member',
          },
        });
      }
      return reply.send({
        success: true,
        data: {
          isMember: false,
          status: ClubMemberStatus.PENDING,
          role: existing.role,
          message: 'Join request is already pending approval',
        },
      });
    }

    if (club.privacy === ClubPrivacy.INVITE_ONLY) {
      return reply.status(403).send({
        success: false,
        message: 'This club is invite-only',
      });
    }

    const actor = await prisma.user.findUnique({
      where: { id: caller.id },
      select: { name: true, username: true },
    });

    if (club.privacy === ClubPrivacy.APPROVAL) {
      await prisma.$transaction(async (tx) => {
        await tx.clubMember.create({
          data: {
            clubId: club.id,
            userId: caller.id,
            role: ClubRole.MEMBER,
            status: ClubMemberStatus.PENDING,
          },
        });
        await notifyClubManagers(
          tx,
          club.id,
          {
            type: NotificationType.CLUB_JOIN_REQUEST,
            title: `New request to join ${club.name}`,
            body: `${actor?.name || 'An athlete'} (@${actor?.username || 'user'}) requested to join ${club.name}.`,
            data: { clubId: club.id, requesterId: caller.id },
          },
          caller.id
        );
      });

      return reply.status(202).send({
        success: true,
        data: {
          isMember: false,
          status: ClubMemberStatus.PENDING,
          message: 'Join request sent to club admins',
        },
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.clubMember.create({
        data: {
          clubId: club.id,
          userId: caller.id,
          role: ClubRole.MEMBER,
          status: ClubMemberStatus.ACTIVE,
        },
      });
      await tx.club.update({
        where: { id: club.id },
        data: { memberCount: { increment: 1 } },
      });
    });

    return reply.status(201).send({
      success: true,
      data: {
        isMember: true,
        status: ClubMemberStatus.ACTIVE,
        role: ClubRole.MEMBER,
        message: 'Joined club',
      },
    });
  });

  // DELETE /clubs/:id/leave - leave club or cancel pending join request
  fastify.delete<{ Params: { id: string } }>('/:id/leave', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const { id } = request.params;

    const club = await resolveClubByIdOrSlug(id);
    if (!club) {
      return reply.status(404).send({ success: false, message: 'Club not found' });
    }

    const existing = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId: club.id, userId: caller.id } },
    });

    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Not a member of this club' });
    }
    if (existing.status === ClubMemberStatus.BANNED) {
      return reply.status(403).send({ success: false, message: 'Banned members cannot leave cleanly' });
    }
    if (existing.role === ClubRole.OWNER && existing.status === ClubMemberStatus.ACTIVE) {
      return reply.status(400).send({
        success: false,
        message: 'Club owner cannot leave without transferring ownership',
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.clubMember.delete({
        where: { clubId_userId: { clubId: club.id, userId: caller.id } },
      });
      if (existing.status === ClubMemberStatus.ACTIVE) {
        const count = await tx.clubMember.count({
          where: { clubId: club.id, status: ClubMemberStatus.ACTIVE },
        });
        await tx.club.update({
          where: { id: club.id },
          data: { memberCount: count },
        });
      }
    });

    return reply.send({
      success: true,
      data: { isMember: false, status: null, message: 'Left club' },
    });
  });

  // GET /clubs/:id/requests - pending membership requests (managers/SUPER_ADMIN only)
  fastify.get<{ Params: { id: string } }>('/:id/requests', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const club = await resolveClubByIdOrSlug(request.params.id);
    if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

    if (caller.role !== UserRole.SUPER_ADMIN) {
      const mine = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: club.id, userId: caller.id } },
      });
      if (!mine || mine.status !== ClubMemberStatus.ACTIVE || !hasClubManagerRole(mine.role)) {
        return reply.status(403).send({ success: false, message: 'Club manager role required' });
      }
    }

    const pending = await prisma.clubMember.findMany({
      where: { clubId: club.id, status: ClubMemberStatus.PENDING },
      orderBy: { joinedAt: 'asc' },
      include: {
        user: {
          select: { id: true, name: true, username: true, avatar: true, city: true, rankScore: true },
        },
      },
    });

    return reply.send({ success: true, data: pending });
  });

  // POST /clubs/:id/requests/:userId/approve
  fastify.post<{ Params: { id: string; userId: string } }>(
    '/:id/requests/:userId/approve',
    async (request, reply) => {
      const caller = await getCallerIdentity(request);
      const { id, userId } = request.params;
      const club = await resolveClubByIdOrSlug(id);
      if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

      if (caller.role !== UserRole.SUPER_ADMIN) {
        const mine = await prisma.clubMember.findUnique({
          where: { clubId_userId: { clubId: club.id, userId: caller.id } },
        });
        if (!mine || mine.status !== ClubMemberStatus.ACTIVE || !hasClubManagerRole(mine.role)) {
          return reply.status(403).send({ success: false, message: 'Club manager role required' });
        }
      }

      const target = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: club.id, userId } },
      });
      if (!target || target.status !== ClubMemberStatus.PENDING) {
        return reply.status(404).send({ success: false, message: 'Pending join request not found' });
      }

      const updated = await prisma.$transaction(async (tx) => {
        const member = await tx.clubMember.update({
          where: { clubId_userId: { clubId: club.id, userId } },
          data: { status: ClubMemberStatus.ACTIVE, joinedAt: new Date() },
        });
        const count = await tx.clubMember.count({
          where: { clubId: club.id, status: ClubMemberStatus.ACTIVE },
        });
        await tx.club.update({ where: { id: club.id }, data: { memberCount: count } });
        await tx.notification.create({
          data: {
            userId,
            type: NotificationType.CLUB_REQUEST_APPROVED,
            title: `Approved: ${club.name}`,
            body: `Your request to join ${club.name} was approved! Welcome to the club.`,
            data: { clubId: club.id },
          },
        });
        return member;
      });

      return reply.send({ success: true, data: updated, message: 'Join request approved' });
    }
  );

  // POST /clubs/:id/requests/:userId/reject
  fastify.post<{ Params: { id: string; userId: string } }>(
    '/:id/requests/:userId/reject',
    async (request, reply) => {
      const caller = await getCallerIdentity(request);
      const { id, userId } = request.params;
      const club = await resolveClubByIdOrSlug(id);
      if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

      if (caller.role !== UserRole.SUPER_ADMIN) {
        const mine = await prisma.clubMember.findUnique({
          where: { clubId_userId: { clubId: club.id, userId: caller.id } },
        });
        if (!mine || mine.status !== ClubMemberStatus.ACTIVE || !hasClubManagerRole(mine.role)) {
          return reply.status(403).send({ success: false, message: 'Club manager role required' });
        }
      }

      const target = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: club.id, userId } },
      });
      if (!target || target.status !== ClubMemberStatus.PENDING) {
        return reply.status(404).send({ success: false, message: 'Pending join request not found' });
      }

      await prisma.$transaction(async (tx) => {
        await tx.clubMember.delete({
          where: { clubId_userId: { clubId: club.id, userId } },
        });
        await tx.notification.create({
          data: {
            userId,
            type: NotificationType.CLUB_REQUEST_REJECTED,
            title: `Join request update`,
            body: `Your request to join ${club.name} was not approved at this time.`,
            data: { clubId: club.id },
          },
        });
      });

      return reply.send({ success: true, message: 'Join request rejected' });
    }
  );

  // GET /clubs/:id/members - list club members (privacy respected)
  fastify.get<{ Params: { id: string } }>('/:id/members', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const club = await resolveClubByIdOrSlug(request.params.id);
    if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

    const allowed = await canViewPrivateClubContent(prisma, club, caller.id);
    if (!allowed) {
      return reply.status(403).send({ success: false, message: 'Members list is private to members' });
    }

    const mine = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId: club.id, userId: caller.id } },
    });
    const isManager =
      caller.role === UserRole.SUPER_ADMIN ||
      (mine?.status === ClubMemberStatus.ACTIVE && hasClubManagerRole(mine.role));

    const q = (request.query || {}) as { search?: string; page?: string; limit?: string };
    const page = Math.max(1, parseInt(q.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(q.limit || '50', 10) || 50));
    const searchNorm = q.search ? normalizeSearchText(q.search) : '';

    const where: any = {
      clubId: club.id,
      status: isManager
        ? { in: [ClubMemberStatus.ACTIVE, ClubMemberStatus.BANNED] }
        : ClubMemberStatus.ACTIVE,
      user: {
        isActive: true,
        ...(!isManager
          ? {
              OR: [
                { settings: null },
                { settings: { is: { showOnLeaderboard: true } } },
              ],
            }
          : {}),
      },
    };

    const allMembers = await prisma.clubMember.findMany({
      where,
      orderBy: [{ status: 'asc' }, { role: 'desc' }, { joinedAt: 'asc' }],
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            avatar: true,
            city: true,
            rankScore: true,
          },
        },
      },
    });

    const filtered = searchNorm
      ? allMembers.filter((m) => normalizeSearchText(m.user.name).includes(searchNorm))
      : allMembers;

    const total = filtered.length;
    const start = (page - 1) * limit;
    const paged = filtered.slice(start, start + limit);

    return reply.send({
      success: true,
      data: paged,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: start + paged.length < total,
      },
    });
  });

  // POST /clubs/:id/invite - invite / enroll a user into club (for INVITE_ONLY or open onboarding)
  fastify.post<{ Params: { id: string } }>('/:id/invite', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const club = await resolveClubByIdOrSlug(request.params.id);
    if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

    if (caller.role !== UserRole.SUPER_ADMIN) {
      const mine = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: club.id, userId: caller.id } },
      });
      if (!mine || mine.status !== ClubMemberStatus.ACTIVE || !hasClubAdminRole(mine.role)) {
        return reply.status(403).send({ success: false, message: 'Club admin role required' });
      }
    }

    const { userId } = inviteClubMemberSchema.parse(request.body);
    const targetUser = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!targetUser) return reply.status(404).send({ success: false, message: 'User not found' });

    const existing = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId: club.id, userId } },
    });
    if (existing?.status === ClubMemberStatus.BANNED) {
      return reply.status(400).send({ success: false, message: 'User is banned; unban first' });
    }

    const member = await prisma.$transaction(async (tx) => {
      const upserted = await tx.clubMember.upsert({
        where: { clubId_userId: { clubId: club.id, userId } },
        create: {
          clubId: club.id,
          userId,
          role: ClubRole.MEMBER,
          status: ClubMemberStatus.ACTIVE,
        },
        update: { status: ClubMemberStatus.ACTIVE },
      });
      const count = await tx.clubMember.count({
        where: { clubId: club.id, status: ClubMemberStatus.ACTIVE },
      });
      await tx.club.update({ where: { id: club.id }, data: { memberCount: count } });
      await tx.notification.create({
        data: {
          userId,
          type: NotificationType.CLUB_REQUEST_APPROVED,
          title: `Added to ${club.name}`,
          body: `You were added as a member of ${club.name}.`,
          data: { clubId: club.id },
        },
      });
      return upserted;
    });

    return reply.status(201).send({ success: true, data: member });
  });

  // PATCH /clubs/:id/members/:userId/role - promote / demote member
  fastify.patch<{ Params: { id: string; userId: string } }>(
    '/:id/members/:userId/role',
    async (request, reply) => {
      const caller = await getCallerIdentity(request);
      const { id, userId } = request.params;
      const body = updateClubMemberRoleSchema.parse(request.body);
      const club = await resolveClubByIdOrSlug(id);
      if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

      if (caller.role !== UserRole.SUPER_ADMIN) {
        const mine = await prisma.clubMember.findUnique({
          where: { clubId_userId: { clubId: club.id, userId: caller.id } },
        });
        if (!mine || mine.status !== ClubMemberStatus.ACTIVE || !hasClubAdminRole(mine.role)) {
          return reply.status(403).send({ success: false, message: 'Club admin role required' });
        }
      }

      const target = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: club.id, userId } },
      });
      if (!target || target.status !== ClubMemberStatus.ACTIVE) {
        return reply.status(404).send({ success: false, message: 'Active club member not found' });
      }
      if (target.role === ClubRole.OWNER) {
        return reply.status(400).send({ success: false, message: 'Cannot change club owner role directly' });
      }

      const updated = await prisma.clubMember.update({
        where: { clubId_userId: { clubId: club.id, userId } },
        data: { role: body.role as ClubRole },
      });

      return reply.send({ success: true, data: updated });
    }
  );

  // DELETE /clubs/:id/members/:userId - remove member
  fastify.delete<{ Params: { id: string; userId: string } }>(
    '/:id/members/:userId',
    async (request, reply) => {
      const caller = await getCallerIdentity(request);
      const { id, userId } = request.params;
      const club = await resolveClubByIdOrSlug(id);
      if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

      if (caller.role !== UserRole.SUPER_ADMIN) {
        const mine = await prisma.clubMember.findUnique({
          where: { clubId_userId: { clubId: club.id, userId: caller.id } },
        });
        if (!mine || mine.status !== ClubMemberStatus.ACTIVE || !hasClubAdminRole(mine.role)) {
          return reply.status(403).send({ success: false, message: 'Club admin role required' });
        }
      }

      const target = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: club.id, userId } },
      });
      if (!target) return reply.status(404).send({ success: false, message: 'Member not found' });
      if (target.role === ClubRole.OWNER) {
        return reply.status(400).send({ success: false, message: 'Cannot remove club owner' });
      }

      await prisma.$transaction(async (tx) => {
        await tx.clubMember.delete({ where: { clubId_userId: { clubId: club.id, userId } } });
        const count = await tx.clubMember.count({
          where: { clubId: club.id, status: ClubMemberStatus.ACTIVE },
        });
        await tx.club.update({ where: { id: club.id }, data: { memberCount: count } });
      });

      return reply.send({ success: true, message: 'Member removed from club' });
    }
  );

  // POST /clubs/:id/members/:userId/ban
  fastify.post<{ Params: { id: string; userId: string } }>(
    '/:id/members/:userId/ban',
    async (request, reply) => {
      const caller = await getCallerIdentity(request);
      const { id, userId } = request.params;
      banClubMemberSchema.parse(request.body || {});
      const club = await resolveClubByIdOrSlug(id);
      if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

      if (caller.role !== UserRole.SUPER_ADMIN) {
        const mine = await prisma.clubMember.findUnique({
          where: { clubId_userId: { clubId: club.id, userId: caller.id } },
        });
        if (!mine || mine.status !== ClubMemberStatus.ACTIVE || !hasClubAdminRole(mine.role)) {
          return reply.status(403).send({ success: false, message: 'Club admin role required' });
        }
      }

      const target = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: club.id, userId } },
      });
      if (target?.role === ClubRole.OWNER) {
        return reply.status(400).send({ success: false, message: 'Cannot ban club owner' });
      }

      const banned = await prisma.$transaction(async (tx) => {
        const row = await tx.clubMember.upsert({
          where: { clubId_userId: { clubId: club.id, userId } },
          create: {
            clubId: club.id,
            userId,
            role: ClubRole.MEMBER,
            status: ClubMemberStatus.BANNED,
          },
          update: {
            role: ClubRole.MEMBER,
            status: ClubMemberStatus.BANNED,
          },
        });
        const count = await tx.clubMember.count({
          where: { clubId: club.id, status: ClubMemberStatus.ACTIVE },
        });
        await tx.club.update({ where: { id: club.id }, data: { memberCount: count } });
        return row;
      });

      return reply.send({ success: true, data: banned, message: 'Member banned' });
    }
  );

  // POST /clubs/:id/members/:userId/unban
  fastify.post<{ Params: { id: string; userId: string } }>(
    '/:id/members/:userId/unban',
    async (request, reply) => {
      const caller = await getCallerIdentity(request);
      const { id, userId } = request.params;
      const club = await resolveClubByIdOrSlug(id);
      if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

      if (caller.role !== UserRole.SUPER_ADMIN) {
        const mine = await prisma.clubMember.findUnique({
          where: { clubId_userId: { clubId: club.id, userId: caller.id } },
        });
        if (!mine || mine.status !== ClubMemberStatus.ACTIVE || !hasClubAdminRole(mine.role)) {
          return reply.status(403).send({ success: false, message: 'Club admin role required' });
        }
      }

      await prisma.clubMember.deleteMany({
        where: { clubId: club.id, userId, status: ClubMemberStatus.BANNED },
      });

      return reply.send({ success: true, message: 'User unbanned from club' });
    }
  );

  // GET /clubs/:id/events - upcoming & past club events (privacy respected)
  fastify.get<{ Params: { id: string } }>('/:id/events', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const club = await resolveClubByIdOrSlug(request.params.id);
    if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

    const allowed = await canViewPrivateClubContent(prisma, club, caller.id);
    if (!allowed) {
      return reply.status(403).send({
        success: false,
        message: 'Must be an active club member to view private club events',
      });
    }

    const events = await prisma.event.findMany({
      where: { clubId: club.id, status: { not: 'CANCELLED' } },
      orderBy: { startAt: 'asc' },
      include: {
        sport: true,
        organizer: { select: { id: true, name: true, username: true, avatar: true } },
        _count: { select: { participants: { where: { status: 'CONFIRMED' } } } },
      },
    });

    return reply.send({ success: true, data: events });
  });

  // POST /clubs/:id/events - create a club-linked event (club manager or SUPER_ADMIN only)
  fastify.post<{ Params: { id: string } }>('/:id/events', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const club = await resolveClubByIdOrSlug(request.params.id);
    if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

    if (caller.role !== UserRole.SUPER_ADMIN) {
      const mine = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: club.id, userId: caller.id } },
      });
      if (!mine || mine.status !== ClubMemberStatus.ACTIVE || !hasClubManagerRole(mine.role)) {
        return reply.status(403).send({
          success: false,
          message: 'Only club admins or moderators can create club events',
        });
      }
    }

    const body = createClubEventSchema.parse(request.body);
    let sportId: string | null = body.sportId || club.sportId;
    if (!sportId) {
      const sport = await resolveSportByIdOrName(prisma, sportSlugFromActivityType(club.sportType));
      sportId = sport?.id || (await prisma.sport.findFirst())?.id || null;
    }
    if (!sportId) {
      return reply.status(400).send({ success: false, message: 'Valid sport is required' });
    }
    const sport = await prisma.sport.findUnique({ where: { id: sportId } });
    if (!sport) return reply.status(400).send({ success: false, message: 'Sport not found' });

    const created = await prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          title: body.title,
          description: body.description,
          sportId: sport.id,
          clubId: club.id,
          organizerId: caller.id,
          difficulty: body.difficulty as any,
          maxParticipants: body.maxParticipants,
          distanceKm: body.distanceKm,
          startAt: new Date(body.startAt),
          endAt: body.endAt ? new Date(body.endAt) : undefined,
          durationMin: body.durationMin,
          locationName: body.locationName,
          city: body.city ?? club.city,
          region: body.region ?? club.region,
          country: body.country ?? club.country,
          lat: body.lat,
          lng: body.lng,
          coverImage: body.coverImage,
          status: 'PUBLISHED',
          metadata: validateEventExtra(sport.name, {}) as any,
        },
        include: {
          sport: true,
          organizer: { select: { id: true, name: true, username: true, avatar: true } },
        },
      });

      await tx.eventParticipant.create({
        data: { eventId: event.id, userId: caller.id, status: 'CONFIRMED' },
      });

      await notifyActiveClubMembers(
        tx,
        club.id,
        {
          type: NotificationType.CLUB_EVENT_CREATED,
          title: `New event in ${club.name}`,
          body: `${event.title} scheduled for ${event.startAt.toDateString()}.`,
          data: { clubId: club.id, eventId: event.id },
        },
        caller.id
      );

      return event;
    });

    return reply.status(201).send({ success: true, data: created });
  });

  // GET /clubs/:id/posts - club wall posts + announcements (privacy respected)
  fastify.get<{ Params: { id: string } }>('/:id/posts', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const club = await resolveClubByIdOrSlug(request.params.id);
    if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

    const allowed = await canViewPrivateClubContent(prisma, club, caller.id);
    if (!allowed) {
      return reply.status(403).send({
        success: false,
        message: 'Must be an active club member to view private club feed',
      });
    }

    const posts = await prisma.clubPost.findMany({
      where: { clubId: club.id },
      include: {
        author: {
          select: { id: true, name: true, username: true, avatar: true },
        },
      },
      orderBy: [{ isAnnouncement: 'desc' }, { createdAt: 'desc' }],
      take: 40,
    });

    return reply.send({ success: true, data: posts });
  });

  // POST /clubs/:id/posts - post to club or send club announcement (admins/moderators)
  fastify.post<{ Params: { id: string } }>('/:id/posts', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const club = await resolveClubByIdOrSlug(request.params.id);
    if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

    const body = createClubPostSchema.parse(request.body);
    const membership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId: club.id, userId: caller.id } },
    });

    const isSuperAdmin = caller.role === UserRole.SUPER_ADMIN;
    if (!isSuperAdmin && (!membership || membership.status !== ClubMemberStatus.ACTIVE)) {
      return reply.status(403).send({ success: false, message: 'Must be an active club member to post' });
    }

    if (body.isAnnouncement && !isSuperAdmin && !hasClubManagerRole(membership?.role)) {
      return reply.status(403).send({
        success: false,
        message: 'Only club admins or moderators can post announcements',
      });
    }

    const post = await prisma.$transaction(async (tx) => {
      const created = await tx.clubPost.create({
        data: {
          clubId: club.id,
          authorId: caller.id,
          content: body.content,
          mediaUrls: body.mediaUrls,
          isAnnouncement: body.isAnnouncement,
        },
        include: {
          author: {
            select: { id: true, name: true, username: true, avatar: true },
          },
        },
      });

      if (body.isAnnouncement) {
        await notifyActiveClubMembers(
          tx,
          club.id,
          {
            type: NotificationType.CLUB_ANNOUNCEMENT,
            title: `Announcement · ${club.name}`,
            body: body.content.slice(0, 140),
            data: { clubId: club.id, clubPostId: created.id },
          },
          caller.id
        );
      }

      return created;
    });

    return reply.status(201).send({ success: true, data: post });
  });

  // GET /clubs/:id/leaderboard - per-sport points leaderboard for active club members
  fastify.get<{ Params: { id: string } }>('/:id/leaderboard', async (request, reply) => {
    const caller = await getCallerIdentity(request);
    const club = await resolveClubByIdOrSlug(request.params.id);
    if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });

    const allowed = await canViewPrivateClubContent(prisma, club, caller.id);
    if (!allowed) {
      return reply.status(403).send({
        success: false,
        message: 'Must be an active club member to view private club leaderboard',
      });
    }

    if (!(await isFeatureEnabledForUser('leaderboard', caller.id))) {
      return reply.send({ success: true, data: [], leaderboardDisabled: true });
    }

    const members = await prisma.clubMember.findMany({
      where: { clubId: club.id, status: ClubMemberStatus.ACTIVE },
      select: {
        userId: true,
        role: true,
        user: {
          select: { id: true, name: true, username: true, avatar: true, rankScore: true },
        },
      },
    });

    const memberIds = members.map((m) => m.userId);
    const startOfWeek = new Date();
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    startOfWeek.setHours(0, 0, 0, 0);

    const [pointsRows, activities] = await Promise.all([
      memberIds.length
        ? prisma.pointsTransaction.groupBy({
          by: ['userId'],
          where: {
            userId: { in: memberIds },
            voidedAt: null,
            ...(club.sportId ? { sportId: club.sportId } : {}),
          },
          _sum: { points: true },
        })
        : Promise.resolve([]),
      memberIds.length
        ? prisma.runSession.findMany({
          where: {
            userId: { in: memberIds },
            startTime: { gte: startOfWeek },
          },
          select: {
            userId: true,
            distanceKm: true,
            durationSec: true,
          },
        })
        : Promise.resolve([]),
    ]);

    const pointsMap = new Map<string, number>();
    for (const p of pointsRows) {
      pointsMap.set(p.userId, Math.max(0, p._sum.points || 0));
    }

    const userStats = new Map<
      string,
      { sportPoints: number; totalDistanceKm: number; activitiesCount: number; totalDurationSec: number }
    >();
    for (const m of members) {
      userStats.set(m.userId, {
        sportPoints: pointsMap.get(m.userId) ?? 0,
        totalDistanceKm: 0,
        activitiesCount: 0,
        totalDurationSec: 0,
      });
    }

    for (const act of activities) {
      const stat = userStats.get(act.userId);
      if (stat) {
        stat.totalDistanceKm += act.distanceKm;
        stat.activitiesCount += 1;
        stat.totalDurationSec += act.durationSec;
      }
    }

    const leaderboard = members
      .map((m) => {
        const stats = userStats.get(m.userId) || {
          sportPoints: 0,
          totalDistanceKm: 0,
          activitiesCount: 0,
          totalDurationSec: 0,
        };
        return {
          user: m.user,
          role: m.role,
          points: stats.sportPoints,
          sportPoints: stats.sportPoints,
          totalDistanceKm: stats.totalDistanceKm,
          activitiesCount: stats.activitiesCount,
          totalDurationSec: stats.totalDurationSec,
        };
      })
      .sort((a, b) => b.points - a.points || b.totalDistanceKm - a.totalDistanceKm)
      .map((item, idx) => ({ rank: idx + 1, ...item }));

    return reply.send({
      success: true,
      data: leaderboard,
    });
  });
};
