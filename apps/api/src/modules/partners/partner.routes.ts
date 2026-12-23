import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import { enqueueFollowerNotifications } from '../../lib/jobs';
import {
  createPartnerRequestSchema,
  joinPartnerRequestSchema,
  partnerQuerySchema,
  respondJoinRequestSchema,
  buildDirectChatKey,
  haversineDistance,
  scorePartnerMatch,
} from '@sportup/shared';
import { isFeatureEnabledForUser, requireFeature } from '../../lib/featureFlags';

export async function partnerRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireFeature('partners'));

  // ─── Browse Partner Requests (Paginated + Nearby + Filters) ──
  app.get('/', async (request, reply) => {
    const query = partnerQuerySchema.parse(request.query);
    const { page, limit, sportId, clubId, level, status, lat, lng, radiusKm } = query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (sportId) where.sportId = sportId;
    if (clubId) where.clubId = clubId;
    if (level) where.level = level;
    if (status) {
      where.status = status;
    } else {
      where.status = { not: 'CLOSED' };
    }

    const [items, total] = await Promise.all([
      prisma.partnerRequest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          author: {
            select: {
              id: true,
              name: true,
              username: true,
              avatar: true,
              runningLevel: true,
            },
          },
          sport: true,
          club: { select: { id: true, name: true, slug: true } },
          _count: { select: { joinRequests: true } },
        },
      }),
      prisma.partnerRequest.count({ where }),
    ]);

    let enriched = items.map((item) => {
      const distanceKm =
        lat != null && lng != null
          ? parseFloat((haversineDistance(lat, lng, item.lat, item.lng) / 1000).toFixed(1))
          : null;
      return {
        ...item,
        requestsCount: item._count.joinRequests,
        distanceKm,
        _count: undefined,
      };
    });

    if (lat != null && lng != null) {
      enriched = enriched
        .filter((i) => i.distanceKm == null || i.distanceKm <= radiusKm)
        .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    }

    return reply.send({
      success: true,
      data: enriched,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  });

  // ─── Partner Match Suggestions ─────────────────────────
  app.get('/suggestions', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };

    const viewer = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        lat: true,
        lng: true,
        runningLevel: true,
        preferredSports: true,
        preferredSportsList: { select: { sportId: true } },
      },
    });

    if (!viewer) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    const preferredSportIds = Array.from(
      new Set([
        ...viewer.preferredSports,
        ...viewer.preferredSportsList.map((p) => p.sportId),
      ])
    );

    const candidates = await prisma.partnerRequest.findMany({
      where: {
        status: 'OPEN',
        authorId: { not: userId },
        scheduledAt: { gte: new Date() },
      },
      take: 50,
      orderBy: { createdAt: 'desc' },
      include: {
        author: {
          select: { id: true, name: true, username: true, avatar: true, runningLevel: true },
        },
        sport: true,
        club: { select: { id: true, name: true, slug: true } },
      },
    });

    const scored = candidates
      .map((c) => {
        const { score, distanceKm } = scorePartnerMatch(
          {
            id: c.id,
            sportId: c.sportId,
            level: c.level,
            lat: c.lat,
            lng: c.lng,
            metadata: (c.metadata as Record<string, unknown> | null) ?? null,
          },
          {
            preferredSportIds,
            level: viewer.runningLevel,
            lat: viewer.lat,
            lng: viewer.lng,
          }
        );
        return { ...c, matchScore: score, distanceKm };
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 10);

    return reply.send({ success: true, data: scored });
  });

  // ─── Get Partner Request Detail ────────────────────────
  app.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    let currentUserId: string | null = null;
    try {
      await request.jwtVerify();
      currentUserId = (request.user as { id: string }).id;
    } catch {
      // Optional auth
    }

    const item = await prisma.partnerRequest.findUnique({
      where: { id },
      include: {
        author: {
          select: { id: true, name: true, username: true, avatar: true, runningLevel: true },
        },
        sport: true,
        joinRequests: {
          orderBy: { createdAt: 'desc' },
          include: {
            requester: {
              select: { id: true, name: true, username: true, avatar: true, runningLevel: true },
            },
          },
        },
      },
    });

    if (!item) {
      return reply.status(404).send({ success: false, message: 'Partner request not found' });
    }

    const isAuthor = currentUserId === item.authorId;
    const visibleJoinRequests = isAuthor
      ? item.joinRequests
      : item.joinRequests.filter((r) => r.requesterId === currentUserId);

    return reply.send({
      success: true,
      data: {
        ...item,
        joinRequests: visibleJoinRequests,
        myJoinRequest: currentUserId
          ? item.joinRequests.find((r) => r.requesterId === currentUserId) ?? null
          : null,
      },
    });
  });

  // ─── Create Partner Request ────────────────────────────
  app.post('/', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: authorId } = request.user as { id: string };
    const body = createPartnerRequestSchema.parse(request.body);

    const sport = await prisma.sport.findFirst({
      where: { OR: [{ id: body.sportId }, { name: body.sportId }] },
    });
    if (!sport) {
      return reply.status(400).send({ success: false, message: 'Invalid sport' });
    }

    if (body.clubId) {
      const clubExists = await prisma.club.findUnique({
        where: { id: body.clubId },
        select: { id: true },
      });
      if (!clubExists) {
        return reply.status(404).send({ success: false, message: 'Club not found' });
      }
    }

    const created = await prisma.partnerRequest.create({
      data: {
        authorId,
        sportId: sport.id,
        clubId: body.clubId ?? null,
        title: body.title,
        description: body.description,
        scheduledAt: new Date(body.scheduledAt),
        locationName: body.locationName,
        city: body.city,
        lat: body.lat,
        lng: body.lng,
        level: body.level as any,
        maxPartners: body.maxPartners,
        metadata: (body.metadata ?? undefined) as any,
      },
      include: {
        author: {
          select: { id: true, name: true, username: true, avatar: true, runningLevel: true },
        },
        sport: true,
        club: { select: { id: true, name: true, slug: true } },
      },
    });

    enqueueFollowerNotifications({
      actorId: authorId,
      type: 'NEW_FOLLOWER_PARTNER',
      title: `New ${sport.label} Partner Request`,
      body: `${created.author.name} is looking for a partner: ${created.title}`,
      data: { partnerRequestId: created.id, sportId: sport.id },
    });

    return reply.status(201).send({ success: true, data: created });
  });

  // ─── "I'm in" (Request to Join) ────────────────────────
  app.post('/:id/join', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: requesterId } = request.user as { id: string };
    const body = joinPartnerRequestSchema.parse(request.body ?? {});

    const partnerReq = await prisma.partnerRequest.findUnique({
      where: { id },
      include: { sport: true },
    });
    if (!partnerReq) {
      return reply.status(404).send({ success: false, message: 'Partner request not found' });
    }
    if (partnerReq.authorId === requesterId) {
      return reply.status(400).send({ success: false, message: 'Cannot join your own request' });
    }
    if (partnerReq.status !== 'OPEN') {
      return reply.status(400).send({ success: false, message: 'This request is no longer open' });
    }

    const requester = await prisma.user.findUnique({
      where: { id: requesterId },
      select: { name: true, username: true },
    });

    const joinReq = await prisma.partnerJoinRequest.upsert({
      where: {
        partnerRequestId_requesterId: { partnerRequestId: id, requesterId },
      },
      create: {
        partnerRequestId: id,
        requesterId,
        message: body.message,
        status: 'PENDING',
      },
      update: {
        message: body.message,
        status: 'PENDING',
      },
      include: {
        requester: {
          select: { id: true, name: true, username: true, avatar: true, runningLevel: true },
        },
      },
    });

    await prisma.notification.create({
      data: {
        userId: partnerReq.authorId,
        type: 'PARTNER_INTEREST',
        title: `New ${partnerReq.sport.label} Partner Interest!`,
        body: `${requester?.name ?? 'An athlete'} wants to join "${partnerReq.title}"`,
        data: { partnerRequestId: id, requesterId },
      },
    });

    return reply.status(201).send({ success: true, data: joinReq });
  });

  // ─── Accept / Decline Join Request (Author Only) ───────
  app.patch('/:id/requests/:requestId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id, requestId } = request.params as { id: string; requestId: string };
    const { id: userId } = request.user as { id: string };
    const body = respondJoinRequestSchema.parse(request.body);

    const partnerReq = await prisma.partnerRequest.findUnique({
      where: { id },
      include: { sport: true },
    });
    if (!partnerReq) {
      return reply.status(404).send({ success: false, message: 'Partner request not found' });
    }
    if (partnerReq.authorId !== userId) {
      return reply.status(403).send({ success: false, message: 'Forbidden: author only' });
    }

    const joinReq = await prisma.partnerJoinRequest.findUnique({
      where: { id: requestId },
    });
    if (!joinReq || joinReq.partnerRequestId !== id) {
      return reply.status(404).send({ success: false, message: 'Join request not found' });
    }

    const updatedJoin = await prisma.partnerJoinRequest.update({
      where: { id: requestId },
      data: { status: body.status },
      include: {
        requester: {
          select: { id: true, name: true, username: true, avatar: true, runningLevel: true },
        },
      },
    });

    let updatedPartnerReq = partnerReq;
    let conversationId: string | null = null;
    if (body.status === 'ACCEPTED' && joinReq.status !== 'ACCEPTED') {
      const nextCount = partnerReq.acceptedCount + 1;
      const nextStatus = nextCount >= partnerReq.maxPartners ? 'FULL' : 'OPEN';
      updatedPartnerReq = await prisma.partnerRequest.update({
        where: { id },
        data: { acceptedCount: nextCount, status: nextStatus },
        include: { sport: true },
      });

      if (await isFeatureEnabledForUser('chat', userId)) {
        const directKey = buildDirectChatKey(userId, joinReq.requesterId);
        const conv = await prisma.conversation.upsert({
          where: { directKey },
          create: {
            type: 'DIRECT',
            directKey,
            members: {
              create: [
                { userId, role: 'MEMBER' },
                { userId: joinReq.requesterId, role: 'MEMBER' },
              ],
            },
          },
          update: {},
        });
        conversationId = conv.id;
      }

      await prisma.notification.create({
        data: {
          userId: joinReq.requesterId,
          type: 'PARTNER_ACCEPTED',
          title: 'Partner Request Accepted! 🤝',
          body: `You're in for "${partnerReq.title}" (${partnerReq.sport.label})`,
          data: { partnerRequestId: id, partnerUserId: userId, conversationId },
        },
      });
    }

    return reply.send({
      success: true,
      data: {
        joinRequest: updatedJoin,
        partnerRequest: updatedPartnerReq,
        chatPartnerId: body.status === 'ACCEPTED' ? joinReq.requesterId : null,
        conversationId,
      },
    });
  });

  // ─── Close Partner Request (Author Only) ───────────────
  app.patch('/:id/close', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const partnerReq = await prisma.partnerRequest.findUnique({ where: { id } });
    if (!partnerReq) {
      return reply.status(404).send({ success: false, message: 'Not found' });
    }
    if (partnerReq.authorId !== userId) {
      return reply.status(403).send({ success: false, message: 'Forbidden' });
    }

    const updated = await prisma.partnerRequest.update({
      where: { id },
      data: { status: 'CLOSED' },
    });
    return reply.send({ success: true, data: updated });
  });
}
