import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import {
  createEventSchema,
  updateEventSchema,
  createRouteSchema,
  createCommentSchema,
  eventQuerySchema,
  markAttendanceSchema,
  runningLateSchema,
  validateEventExtra,
} from '@sportup/shared';
import { applyAttendanceDecision } from '../rank/rank.service';
import { enqueueFollowerNotifications } from '../../lib/jobs';
import { sendExpoPushBatch } from '../../lib/push';
import {
  buildPublicClubVisibilityCondition,
  canViewPrivateClubContent,
} from '../../lib/clubHelpers';
import { requireFeature } from '../../lib/featureFlags';

// Helper: compute event status from current time
function computeEventStatus(startAt: Date, endAt: Date | null, durationMin: number | null): string {
  const now = new Date();
  const end = endAt ?? (durationMin ? new Date(startAt.getTime() + durationMin * 60000) : null);

  if (now < startAt) return 'UPCOMING';
  if (end && now >= startAt && now < end) return 'STARTED';
  if (end && now >= end) return 'COMPLETED';
  if (!end && now >= startAt) return 'STARTED'; // no end time, started
  return 'UPCOMING';
}

// Helper: format an event row for API response
function formatEvent(event: any, currentUserId?: string | null) {
  const computedStatus =
    event.status === 'CANCELLED'
      ? 'CANCELLED'
      : computeEventStatus(event.startAt, event.endAt, event.durationMin);
  const participantCount = event._count?.participants ?? event.participantCount ?? 0;
  const myParticipant = currentUserId
    ? event.participants?.find((p: any) => p.userId === currentUserId)
    : null;
  const isJoined = myParticipant?.status === 'CONFIRMED';
  const myStatus = myParticipant?.status ?? null;
  const isRunningLate = Boolean(myParticipant?.isRunningLate);
  const likesCount = event._count?.likes ?? event.likesCount ?? 0;
  const isLiked = currentUserId
    ? (event.likes?.some((l: any) => l.userId === currentUserId) ?? false)
    : false;

  // Augment comments with likesCount and isLiked
  const comments = event.comments?.map((c: any) => ({
    ...c,
    likesCount: c._count?.likes ?? c.likes?.length ?? 0,
    isLiked: currentUserId ? (c.likes?.some((l: any) => l.userId === currentUserId) ?? false) : false,
    likes: undefined,
    _count: undefined,
    replies: c.replies?.map((r: any) => ({
      ...r,
      likesCount: r._count?.likes ?? r.likes?.length ?? 0,
      isLiked: currentUserId ? (r.likes?.some((l: any) => l.userId === currentUserId) ?? false) : false,
      likes: undefined,
      _count: undefined,
    })),
  }));

  return {
    ...event,
    status: computedStatus,
    participantCount,
    isJoined,
    myStatus,
    isRunningLate,
    likesCount,
    isLiked,
    likes: undefined,
    _count: undefined,
    participants: event.participants,
    comments,
  };
}

export async function eventRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireFeature('events'));

  // ─── List / Search Events ──────────────────────────────

  app.get('/', async (request, reply) => {
    const query = eventQuerySchema.parse(request.query);
    const { page, limit, sortBy, lat, lng, radiusKm, ...filters } = query;
    const skip = (page - 1) * limit;

    let currentUserId: string | null = null;
    try {
      await request.jwtVerify();
      currentUserId = (request.user as { id: string }).id;
    } catch { /* Not authenticated */ }

    const where: any = {};
    if (filters.sportId) where.sportId = filters.sportId;
    if (filters.clubId) where.clubId = filters.clubId;
    where.AND = [buildPublicClubVisibilityCondition(currentUserId)];
    if (filters.city || filters.region) {
      const locConditions = [];
      if (filters.city) {
        locConditions.push(
          { city: { contains: filters.city, mode: 'insensitive' } },
          { region: { contains: filters.city, mode: 'insensitive' } }
        );
      }
      if (filters.region) {
        locConditions.push(
          { region: { contains: filters.region, mode: 'insensitive' } },
          { city: { contains: filters.region, mode: 'insensitive' } }
        );
      }
      where.OR = locConditions;
    }
    if (filters.difficulty) where.difficulty = filters.difficulty;

    if (filters.startDate || filters.endDate) {
      where.startAt = {};
      if (filters.startDate) where.startAt.gte = new Date(filters.startDate);
      if (filters.endDate) where.startAt.lte = new Date(filters.endDate);
    }

    let orderBy: any = { startAt: 'asc' };
    if (sortBy === 'created') orderBy = { createdAt: 'desc' };

    const [events, total] = await Promise.all([
      prisma.event.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          sport: true,
          organizer: { select: { id: true, name: true, username: true, avatar: true } },
          _count: { select: { participants: { where: { status: 'CONFIRMED' } } } },
        },
      }),
      prisma.event.count({ where }),
    ]);

    const eventsWithMeta = events.map((event) => {
      let distanceFromUser: number | null = null;
      if (lat && lng && event.lat && event.lng) {
        distanceFromUser = calculateDistance(lat, lng, event.lat, event.lng);
      }
      return { ...formatEvent(event), distanceFromUser };
    });

    if (sortBy === 'distance' && lat && lng) {
      eventsWithMeta.sort((a, b) => (a.distanceFromUser ?? Infinity) - (b.distanceFromUser ?? Infinity));
    }

    const filteredEvents =
      lat && lng
        ? eventsWithMeta.filter((e) => e.distanceFromUser === null || e.distanceFromUser <= radiusKm)
        : eventsWithMeta;

    return reply.send({
      success: true,
      data: filteredEvents,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  });

  // ─── Get My Events ─────────────────────────────────────

  app.get('/my', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };

    const [organized, joined] = await Promise.all([
      prisma.event.findMany({
        where: { organizerId: userId },
        orderBy: { startAt: 'desc' },
        include: {
          sport: true,
          organizer: { select: { id: true, name: true, username: true, avatar: true } },
          _count: { select: { participants: { where: { status: 'CONFIRMED' } } } },
        },
      }),
      prisma.eventParticipant.findMany({
        where: { userId, status: 'CONFIRMED' },
        include: {
          event: {
            include: {
              sport: true,
              organizer: { select: { id: true, name: true, username: true, avatar: true } },
              _count: { select: { participants: { where: { status: 'CONFIRMED' } } } },
            },
          },
        },
        orderBy: { event: { startAt: 'desc' } },
      }),
    ]);

    return reply.send({
      success: true,
      data: {
        organized: organized.map((e) => formatEvent(e, userId)),
        joined: joined.map((p) => formatEvent(p.event, userId)),
      },
    });
  });

  // ─── Get Single Event ──────────────────────────────────

  app.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    let currentUserId: string | null = null;

    try {
      await request.jwtVerify();
      currentUserId = (request.user as { id: string }).id;
    } catch { /* Not authenticated */ }

    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        sport: true,
        club: { select: { id: true, name: true, slug: true, privacy: true, isPrivate: true } },
        organizer: { select: { id: true, name: true, username: true, avatar: true } },
        route: true,
        participants: {
          where: { status: 'CONFIRMED' },
          include: { user: { select: { id: true, name: true, username: true, avatar: true, isOnline: true } } },
          orderBy: { joinedAt: 'asc' },
          take: 20,
        },
        likes: { select: { userId: true } },
        comments: {
          include: { 
            author: { select: { id: true, name: true, username: true, avatar: true } },
            likes: { select: { userId: true } },
            replies: {
              include: {
                author: { select: { id: true, name: true, username: true, avatar: true } },
                likes: { select: { userId: true } },
              },
              orderBy: { createdAt: 'asc' },
            }
          },
          where: { parentCommentId: null },
          orderBy: { createdAt: 'asc' },
        },
        _count: { select: { participants: { where: { status: 'CONFIRMED' } }, likes: true } },
      },
    });

    if (!event) {
      return reply.status(404).send({ success: false, message: 'Event not found' });
    }

    if (event.club && !(await canViewPrivateClubContent(prisma, event.club, currentUserId))) {
      return reply.status(403).send({
        success: false,
        message: 'Must be an active club member to view private club events',
      });
    }

    return reply.send({ success: true, data: formatEvent(event, currentUserId) });
  });

  app.post('/', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: organizerId } = request.user as { id: string };
    const body = createEventSchema.parse(request.body);
    let targetSportId = body.sportId;
    if (!targetSportId) {
      const runningSport = await prisma.sport.findFirst({
        where: { name: { equals: 'running', mode: 'insensitive' } },
      });
      targetSportId = runningSport ? runningSport.id : (await prisma.sport.findFirst())?.id;
    }

    if (!targetSportId) {
      return reply.status(400).send({ success: false, message: 'No sport available' });
    }

    const sport = await prisma.sport.findUnique({ where: { id: targetSportId } });
    if (!sport) {
      return reply.status(400).send({ success: false, message: 'Invalid sport' });
    }

    if (body.clubId) {
      const clubMember = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: body.clubId, userId: organizerId } },
      });
      if (!clubMember || clubMember.status !== 'ACTIVE') {
        return reply.status(403).send({
          success: false,
          message: 'Must be an active club member to link an event to this club',
        });
      }
    }

    const validatedMetadata = body.metadata
      ? validateEventExtra(sport.name, body.metadata)
      : undefined;

    const {
      routeCoordinates,
      sportId: _ignored,
      metadata: _rawMeta,
      recurrenceRule,
      occurrencesCount,
      ...eventData
    } = body;

    let seriesId: string | undefined;
    if (recurrenceRule) {
      const series = await prisma.eventSeries.create({
        data: {
          title: eventData.title,
          organizerId,
          frequency: recurrenceRule,
        },
      });
      seriesId = series.id;
    }

    const baseStartAt = new Date(eventData.startAt);
    const baseEndAt = eventData.endAt ? new Date(eventData.endAt) : undefined;
    const event = await prisma.event.create({
      data: {
        ...eventData,
        recurrenceRule: recurrenceRule ?? undefined,
        seriesId,
        metadata: validatedMetadata,
        sportId: targetSportId,
        startAt: baseStartAt,
        endAt: baseEndAt,
        organizerId,
        status: 'PUBLISHED',
        route: routeCoordinates && routeCoordinates.length > 0 ? {
          create: {
            points: routeCoordinates.map((pt: Record<string, unknown>, idx: number) => ({ ...pt, order: idx })),
            distanceKm: eventData.distanceKm,
          }
        } : undefined,
      } as any,
      include: {
        sport: true,
        organizer: { select: { id: true, name: true, username: true, avatar: true } },
        route: true,
        _count: { select: { participants: { where: { status: 'CONFIRMED' } } } },
      },
    });

    // Generate future recurring occurrences when requested
    const totalOccurrences = occurrencesCount ?? 4;
    if (recurrenceRule && seriesId && totalOccurrences > 1) {
      const durationMs = baseEndAt ? baseEndAt.getTime() - baseStartAt.getTime() : null;
      const stepDays = recurrenceRule === 'BIWEEKLY' ? 14 : recurrenceRule === 'MONTHLY' ? 28 : 7;
      for (let i = 1; i < totalOccurrences; i++) {
        const nextStart = new Date(baseStartAt.getTime() + i * stepDays * 24 * 3600_000);
        const nextEnd = durationMs != null ? new Date(nextStart.getTime() + durationMs) : undefined;
        await prisma.event.create({
          data: {
            ...eventData,
            recurrenceRule,
            seriesId,
            metadata: validatedMetadata,
            sportId: targetSportId,
            startAt: nextStart,
            endAt: nextEnd,
            organizerId,
            status: 'PUBLISHED',
            participants: {
              create: [{ userId: organizerId, status: 'CONFIRMED' }],
            },
          } as any,
        }).catch(() => {});
      }
    }

    // Auto-enroll the organizer as a CONFIRMED participant so they
    // appear in the participants list and can receive rank points
    // when their own attendance is confirmed.
    await prisma.eventParticipant.create({
      data: { eventId: event.id, userId: organizerId, status: 'CONFIRMED' },
    });

    // Auto-create an EVENT group conversation for participants
    await prisma.conversation.create({
      data: {
        type: 'EVENT',
        title: event.title,
        eventId: event.id,
        members: {
          create: [{ userId: organizerId, role: 'ADMIN' }],
        },
      },
    }).catch(() => {});

    // Notify all followers asynchronously (non-blocking)
    enqueueFollowerNotifications({
      actorId: organizerId,
      type: 'NEW_FOLLOWER_EVENT',
      title: `New ${sport.label} Event!`,
      body: `${event.organizer.name} created: ${event.title}`,
      data: { eventId: event.id, sportId: sport.id },
    });

    return reply.status(201).send({ success: true, data: formatEvent(event, organizerId) });
  });

  // ─── Update Event ──────────────────────────────────────

  app.patch('/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };
    const body = updateEventSchema.parse(request.body);

    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) return reply.status(404).send({ success: false, message: 'Event not found' });
    if (event.organizerId !== userId) return reply.status(403).send({ success: false, message: 'Not authorized' });

    const { routeCoordinates, recurrenceRule: _r, occurrencesCount: _o, ...eventData } = body;

    if (routeCoordinates !== undefined) {
      await prisma.eventRoute.deleteMany({ where: { eventId: id } });
      if (routeCoordinates && routeCoordinates.length > 0) {
        await prisma.eventRoute.create({
          data: {
            eventId: id,
            points: routeCoordinates.map((pt: Record<string, unknown>, idx: number) => ({ ...pt, order: idx })),
            distanceKm: eventData.distanceKm,
          }
        });
      }
    }

    const updated = await prisma.event.update({
      where: { id },
      data: {
        ...eventData,
        startAt: eventData.startAt ? new Date(eventData.startAt) : undefined,
        endAt: eventData.endAt ? new Date(eventData.endAt) : undefined,
      } as any,
      include: {
        sport: true,
        organizer: { select: { id: true, name: true, username: true, avatar: true } },
        route: true,
        _count: { select: { participants: { where: { status: 'CONFIRMED' } } } },
      },
    });

    // Notify participants on reschedule
    const isRescheduled =
      eventData.startAt &&
      new Date(eventData.startAt).getTime() !== event.startAt.getTime();
    if (isRescheduled) {
      const participants = await prisma.eventParticipant.findMany({
        where: { eventId: id, userId: { not: userId }, status: { in: ['CONFIRMED', 'WAITLISTED'] } },
        include: { user: { select: { id: true, expoPushToken: true } } },
      });
      if (participants.length > 0) {
        await prisma.notification.createMany({
          data: participants.map((p) => ({
            userId: p.userId,
            type: 'EVENT_UPDATED',
            title: 'Event Rescheduled',
            body: `"${updated.title}" has a new time: ${updated.startAt.toLocaleString()}`,
            data: { eventId: id },
          })),
        }).catch(() => {});
        sendExpoPushBatch(
          participants
            .filter((p) => !!p.user.expoPushToken)
            .map((p) => ({
              to: p.user.expoPushToken!,
              title: 'Event Rescheduled',
              body: `"${updated.title}" moved to ${updated.startAt.toLocaleString()}`,
              data: { eventId: id },
            }))
        ).catch(() => {});
      }
    }

    return reply.send({ success: true, data: formatEvent(updated, userId) });
  });

  // ─── Cancel Event (Notify All Participants) ────────────

  app.post('/:id/cancel', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) return reply.status(404).send({ success: false, message: 'Event not found' });
    if (event.organizerId !== userId) {
      return reply.status(403).send({ success: false, message: 'Not authorized' });
    }

    const cancelled = await prisma.event.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    const participants = await prisma.eventParticipant.findMany({
      where: { eventId: id, userId: { not: userId }, status: { in: ['CONFIRMED', 'WAITLISTED'] } },
      include: { user: { select: { id: true, expoPushToken: true } } },
    });

    if (participants.length > 0) {
      await prisma.notification.createMany({
        data: participants.map((p) => ({
          userId: p.userId,
          type: 'EVENT_CANCELLED',
          title: 'Event Cancelled',
          body: `"${event.title}" has been cancelled by the organizer.`,
          data: { eventId: id },
        })),
      }).catch(() => {});

      sendExpoPushBatch(
        participants
          .filter((p) => !!p.user.expoPushToken)
          .map((p) => ({
            to: p.user.expoPushToken!,
            title: 'Event Cancelled',
            body: `"${event.title}" was cancelled.`,
            data: { eventId: id },
          }))
      ).catch(() => {});
    }

    return reply.send({ success: true, data: cancelled });
  });

  // ─── Delete Event ──────────────────────────────────────

  app.delete('/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) return reply.status(404).send({ success: false, message: 'Event not found' });
    if (event.organizerId !== userId) return reply.status(403).send({ success: false, message: 'Not authorized' });

    await prisma.event.delete({ where: { id } });
    return reply.send({ success: true, message: 'Event deleted' });
  });

  // ─── Join Event ────────────────────────────────────────

  app.post('/:id/join', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: { _count: { select: { participants: { where: { status: 'CONFIRMED' } } } } },
    });

    if (!event) return reply.status(404).send({ success: false, message: 'Event not found' });
    if (event.organizerId === userId) return reply.status(400).send({ success: false, message: 'You are the organizer of this event' });

    // Enforce computed status business rules
    const computedStatus = computeEventStatus(event.startAt, event.endAt, event.durationMin);
    if (computedStatus === 'COMPLETED') return reply.status(400).send({ success: false, message: 'This run has already completed' });
    if (computedStatus === 'CANCELLED' || event.status === 'CANCELLED') return reply.status(400).send({ success: false, message: 'This run has been cancelled' });

    // Full events place new joiners onto the WAITLIST
    const isFull = Boolean(event.maxParticipants && event._count.participants >= event.maxParticipants);
    const joinStatus = isFull ? 'WAITLISTED' : 'CONFIRMED';

    try {
      await prisma.eventParticipant.create({ data: { eventId, userId, status: joinStatus } });
      if (isFull) {
        await prisma.event.update({
          where: { id: eventId },
          data: { waitlistSize: { increment: 1 } },
        });
      } else {
        const evConv = await prisma.conversation.findUnique({ where: { eventId } });
        if (evConv) {
          await prisma.conversationMember.upsert({
            where: { conversationId_userId: { conversationId: evConv.id, userId } },
            create: { conversationId: evConv.id, userId, role: 'MEMBER' },
            update: {},
          });
        }
      }
      await prisma.notification.create({
        data: {
          userId: event.organizerId,
          type: 'EVENT_JOINED',
          title: isFull ? 'New Waitlist Request' : 'New Runner Joined!',
          body: isFull
            ? `Someone joined the waitlist for "${event.title}"`
            : `Someone joined your run "${event.title}"`,
          data: { eventId, userId },
        },
      });
    } catch {
      return reply.status(409).send({ success: false, message: 'You have already joined this run' });
    }

    return reply.status(201).send({
      success: true,
      data: { status: joinStatus, waitlisted: isFull },
      message: isFull ? 'Event is full — added to waitlist' : 'Joined successfully',
    });
  });

  // ─── Leave Event (Auto-Promote Waitlist) ──────────────

  app.delete('/:id/join', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) return reply.status(404).send({ success: false, message: 'Event not found' });

    if (event.organizerId === userId) {
      return reply.status(400).send({ success: false, message: 'The organizer cannot leave their own run' });
    }

    const computedStatus = computeEventStatus(event.startAt, event.endAt, event.durationMin);
    if (computedStatus === 'STARTED') return reply.status(400).send({ success: false, message: 'Cannot leave a run that has already started' });
    if (computedStatus === 'COMPLETED') return reply.status(400).send({ success: false, message: 'Cannot leave a completed run' });

    const existingMembership = await prisma.eventParticipant.findUnique({
      where: { eventId_userId: { eventId, userId } },
    });
    if (!existingMembership) {
      return reply.send({ success: true, message: 'Left run successfully' });
    }

    await prisma.eventParticipant.delete({ where: { id: existingMembership.id } });
    const evConv = await prisma.conversation.findUnique({ where: { eventId } });
    if (evConv) {
      await prisma.conversationMember.deleteMany({
        where: { conversationId: evConv.id, userId },
      });
    }

    if (existingMembership.status === 'WAITLISTED') {
      await prisma.event.update({
        where: { id: eventId },
        data: { waitlistSize: Math.max(0, event.waitlistSize - 1) },
      });
    } else if (existingMembership.status === 'CONFIRMED') {
      // Auto-promote oldest waitlisted participant
      const nextInLine = await prisma.eventParticipant.findFirst({
        where: { eventId, status: 'WAITLISTED' },
        orderBy: { joinedAt: 'asc' },
        include: { user: { select: { id: true, expoPushToken: true } } },
      });
      if (nextInLine) {
        await prisma.eventParticipant.update({
          where: { id: nextInLine.id },
          data: { status: 'CONFIRMED' },
        });
        await prisma.event.update({
          where: { id: eventId },
          data: { waitlistSize: Math.max(0, event.waitlistSize - 1) },
        });
        if (evConv) {
          await prisma.conversationMember.upsert({
            where: { conversationId_userId: { conversationId: evConv.id, userId: nextInLine.userId } },
            create: { conversationId: evConv.id, userId: nextInLine.userId, role: 'MEMBER' },
            update: {},
          });
        }
        await prisma.notification.create({
          data: {
            userId: nextInLine.userId,
            type: 'EVENT_WAITLIST_PROMOTED',
            title: 'Spot Opened Up! 🎉',
            body: `You moved off the waitlist and are confirmed for "${event.title}"!`,
            data: { eventId },
          },
        }).catch(() => {});
        if (nextInLine.user.expoPushToken) {
          sendExpoPushBatch([
            {
              to: nextInLine.user.expoPushToken,
              title: 'You are in!',
              body: `A spot opened up for "${event.title}".`,
              data: { eventId },
            },
          ]).catch(() => {});
        }
      }
    }

    return reply.send({ success: true, message: 'Left run successfully' });
  });

  // ─── "I'm Running Late" Status ────────────────────────

  app.post('/:id/late', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };
    const body = runningLateSchema.parse(request.body ?? {});

    const [event, participant, sender] = await Promise.all([
      prisma.event.findUnique({ where: { id: eventId }, select: { id: true, title: true, organizerId: true } }),
      prisma.eventParticipant.findUnique({ where: { eventId_userId: { eventId, userId } } }),
      prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, expoPushToken: true } }),
    ]);

    if (!event) return reply.status(404).send({ success: false, message: 'Event not found' });
    if (!participant) {
      return reply.status(403).send({ success: false, message: 'Join the event first' });
    }

    const updated = await prisma.eventParticipant.update({
      where: { id: participant.id },
      data: {
        isRunningLate: true,
        runningLateMinutes: body.minutesLate,
        runningLateAt: new Date(),
      },
    });

    if (event.organizerId !== userId) {
      const organizer = await prisma.user.findUnique({
        where: { id: event.organizerId },
        select: { id: true, expoPushToken: true },
      });
      await prisma.notification.create({
        data: {
          userId: event.organizerId,
          type: 'EVENT_RUNNING_LATE',
          title: 'Participant Running Late',
          body: `${sender?.name || 'An athlete'} is ~${body.minutesLate} min late for "${event.title}"${body.message ? `: ${body.message}` : ''}`,
          data: { eventId, userId, minutesLate: body.minutesLate },
        },
      }).catch(() => {});
      if (organizer?.expoPushToken) {
        sendExpoPushBatch([
          {
            to: organizer.expoPushToken,
            title: `${sender?.name || 'Athlete'} running late (~${body.minutesLate}m)`,
            body: `For "${event.title}"`,
            data: { eventId },
          },
        ]).catch(() => {});
      }
    }

    return reply.send({ success: true, data: updated });
  });

  // ─── Event Weather Forecast (Open-Meteo) ───────────────

  app.get('/:id/weather', async (request, reply) => {
    const { id } = request.params as { id: string };
    const event = await prisma.event.findUnique({
      where: { id },
      select: { id: true, lat: true, lng: true, startAt: true, city: true },
    });
    if (!event) return reply.status(404).send({ success: false, message: 'Event not found' });
    if (event.lat == null || event.lng == null) {
      return reply.send({ success: true, data: { available: false, reason: 'no_coordinates' } });
    }

    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${event.lat}&longitude=${event.lng}&hourly=temperature_2m,precipitation_probability,windspeed_10m,weathercode&forecast_days=14&timezone=auto`;
      const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
      if (!res.ok) {
        return reply.send({ success: true, data: { available: false, reason: 'provider_error' } });
      }
      const json: any = await res.json();
      const times: string[] = json?.hourly?.time ?? [];
      if (!times.length) {
        return reply.send({ success: true, data: { available: false, reason: 'outside_range' } });
      }

      const targetMs = event.startAt.getTime();
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < times.length; i++) {
        const diff = Math.abs(new Date(times[i]).getTime() - targetMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }

      return reply.send({
        success: true,
        data: {
          available: true,
          forecastTime: times[bestIdx],
          temperatureC: json.hourly.temperature_2m?.[bestIdx] ?? null,
          precipitationProbability: json.hourly.precipitation_probability?.[bestIdx] ?? null,
          windSpeedKmh: json.hourly.windspeed_10m?.[bestIdx] ?? null,
          weatherCode: json.hourly.weathercode?.[bestIdx] ?? null,
        },
      });
    } catch {
      return reply.send({ success: true, data: { available: false, reason: 'timeout' } });
    }
  });

  // ─── Get Participants ──────────────────────────────────

  app.get('/:id/participants', async (request, reply) => {
    const { id: eventId } = request.params as { id: string };

    const participants = await prisma.eventParticipant.findMany({
      where: { eventId, status: 'CONFIRMED' },
      include: { user: { select: { id: true, name: true, username: true, avatar: true, rankScore: true, runningLevel: true } } },
      orderBy: { joinedAt: 'asc' },
    });

    return reply.send({ success: true, data: participants });
  });

  // ─── Confirm Participant Attendance (organizer only) ───
  // Confirming presence is what grants the runner rank points.

  app.patch('/:id/participants/:userId/attendance', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId, userId: participantUserId } = request.params as { id: string; userId: string };
    const { id: currentUserId } = request.user as { id: string };
    const { attendance } = markAttendanceSchema.parse(request.body);

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) return reply.status(404).send({ success: false, message: 'Event not found' });
    if (event.organizerId !== currentUserId) {
      return reply.status(403).send({ success: false, message: 'Only the organizer can confirm attendance' });
    }

    const computedStatus = computeEventStatus(event.startAt, event.endAt, event.durationMin);
    if (computedStatus === 'UPCOMING') {
      return reply.status(400).send({ success: false, message: 'Attendance can only be confirmed once the run has started' });
    }
    if (event.status === 'CANCELLED') {
      return reply.status(400).send({ success: false, message: 'This run has been cancelled' });
    }

    const participant = await prisma.eventParticipant.findUnique({
      where: { eventId_userId: { eventId, userId: participantUserId } },
    });
    if (!participant || participant.status !== 'CONFIRMED') {
      return reply.status(404).send({ success: false, message: 'Participant not found in this run' });
    }

    if (participant.attendance === attendance) {
      return reply.send({
        success: true,
        data: { attendance, pointsAwarded: participant.pointsAwarded },
        message: 'Attendance unchanged',
      });
    }

    const result = await applyAttendanceDecision({
      participantId: participant.id,
      attendance,
      event: { id: event.id, title: event.title, distanceKm: event.distanceKm, difficulty: event.difficulty },
    });

    return reply.send({ success: true, data: result });
  });

  // ─── Get Event Comments ────────────────────────────────

  app.get('/:id/comments', async (request, reply) => {
    const { id: eventId } = request.params as { id: string };

    const comments = await prisma.comment.findMany({
      where: { eventId, parentCommentId: null },
      include: { 
        author: { select: { id: true, name: true, username: true, avatar: true } },
        replies: {
          include: {
            author: { select: { id: true, name: true, username: true, avatar: true } },
          },
          orderBy: { createdAt: 'asc' },
        }
      },
      orderBy: { createdAt: 'asc' },
    });

    return reply.send({ success: true, data: comments });
  });

  // ─── Post Event Comment ────────────────────────────────

  app.post('/:id/comments', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId } = request.params as { id: string };
    const { id: authorId } = request.user as { id: string };
    const { content } = createCommentSchema.parse(request.body);

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) return reply.status(404).send({ success: false, message: 'Event not found' });

    let targetParentId = (request.body as any)?.parentCommentId;
    if (targetParentId) {
      const parentComment = await prisma.comment.findUnique({ where: { id: targetParentId } });
      if (parentComment && parentComment.parentCommentId) {
        targetParentId = parentComment.parentCommentId;
      }
    }

    const comment = await prisma.comment.create({
      data: { eventId, authorId, content, parentCommentId: targetParentId },
      include: { 
        author: { select: { id: true, name: true, username: true, avatar: true } },
        replies: true 
      },
    });

    // Notify organizer if commenter is not the organizer
    if (authorId !== event.organizerId) {
      await prisma.notification.create({
        data: {
          userId: event.organizerId,
          type: 'POST_COMMENTED',
          title: 'New comment on your run',
          body: `Someone commented on "${event.title}"`,
          data: { eventId, commentId: comment.id },
        },
      });
    }

    // Notify @mentioned users
    const mentionMatches = content.match(/@(\w+)/g);
    if (mentionMatches && mentionMatches.length > 0) {
      const usernames = mentionMatches.map((m: string) => m.slice(1)); // strip @
      const mentionedUsers = await prisma.user.findMany({
        where: { username: { in: usernames } },
        select: { id: true, username: true },
      });

      for (const mentionedUser of mentionedUsers) {
        // Don't notify yourself or the organizer (already notified above)
        if (mentionedUser.id === authorId || mentionedUser.id === event.organizerId) continue;
        await prisma.notification.create({
          data: {
            userId: mentionedUser.id,
            type: 'COMMENT_MENTION',
            title: '💬 You were mentioned',
            body: `${comment.author.name} mentioned you in a comment on "${event.title}"`,
            data: { eventId, commentId: comment.id },
          },
        }).catch(() => {/* ignore duplicate */});
      }
    }

    return reply.status(201).send({ success: true, data: comment });
  });

  // ─── Delete Event Comment ──────────────────────────────

  app.delete('/:id/comments/:commentId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId, commentId } = request.params as { id: string; commentId: string };
    const { id: userId } = request.user as { id: string };

    const comment = await prisma.comment.findFirst({ where: { id: commentId, eventId } });
    if (!comment) return reply.status(404).send({ success: false, message: 'Comment not found' });

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    const isAuthor = comment.authorId === userId;
    const isOrganizer = event?.organizerId === userId;

    if (!isAuthor && !isOrganizer) {
      return reply.status(403).send({ success: false, message: 'Not authorized' });
    }

    await prisma.comment.delete({ where: { id: commentId } });
    return reply.send({ success: true, message: 'Comment deleted' });
  });

  // ─── Like / Unlike Event ───────────────────────────────

  app.post('/:id/like', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const liker = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });

    const existing = await prisma.like.findUnique({
      where: { userId_eventId: { userId, eventId } },
    });

    if (existing) {
      await prisma.like.delete({ where: { userId_eventId: { userId, eventId } } });
      return reply.send({ success: true, liked: false });
    } else {
      await prisma.like.create({ data: { userId, eventId } });

      // Notify organizer
      const event = await prisma.event.findUnique({ where: { id: eventId } });
      if (event && event.organizerId !== userId) {
        await prisma.notification.create({
          data: {
            userId: event.organizerId,
            type: 'EVENT_LIKED',
            title: '❤️ Run Liked',
            body: `${liker?.name || 'Someone'} liked your run "${event.title}"!`,
            data: { eventId, userId },
          },
        }).catch(() => {});
      }

      return reply.send({ success: true, liked: true });
    }
  });

  // ─── Like / Unlike Comment ────────────────────────────

  app.post('/:id/comments/:commentId/like', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId, commentId } = request.params as { id: string; commentId: string };
    const { id: userId } = request.user as { id: string };

    const liker = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });

    const existing = await prisma.like.findUnique({
      where: { userId_commentId: { userId, commentId } },
    });

    if (existing) {
      await prisma.like.delete({ where: { userId_commentId: { userId, commentId } } });
      return reply.send({ success: true, liked: false });
    } else {
      await prisma.like.create({ data: { userId, commentId } });

      // Notify comment author
      const comment = await prisma.comment.findUnique({ where: { id: commentId } });
      if (comment && comment.authorId !== userId) {
        await prisma.notification.create({
          data: {
            userId: comment.authorId,
            type: 'COMMENT_LIKED',
            title: '❤️ Comment Liked',
            body: `${liker?.name || 'Someone'} liked your comment`,
            data: { eventId, commentId },
          },
        }).catch(() => {});
      }

      return reply.send({ success: true, liked: true });
    }
  });

  // ─── Get / Save Route ──────────────────────────────────


  app.get('/:id/route', async (request, reply) => {
    const { id: eventId } = request.params as { id: string };
    const route = await prisma.eventRoute.findUnique({ where: { eventId } });
    if (!route) return reply.status(404).send({ success: false, message: 'Route not found' });
    return reply.send({ success: true, data: route });
  });

  app.post('/:id/route', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };
    const body = createRouteSchema.parse(request.body);

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.organizerId !== userId) {
      return reply.status(403).send({ success: false, message: 'Not authorized' });
    }

    const route = await prisma.eventRoute.upsert({
      where: { eventId },
      create: { eventId, points: body.points, distanceKm: body.distanceKm, encodedPath: body.encodedPath },
      update: { points: body.points, distanceKm: body.distanceKm, encodedPath: body.encodedPath },
    });

    return reply.send({ success: true, data: route });
  });

  // ─── Invitations ────────────────────────────────────────

  app.post('/:id/invitations', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId } = request.params as { id: string };
    const { id: inviterId } = request.user as { id: string };
    const { inviteeId } = request.body as { inviteeId: string };

    if (!inviteeId || inviterId === inviteeId) {
      return reply.send({ success: true, message: 'Cannot invite yourself' });
    }

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) return reply.status(404).send({ success: false, message: 'Event not found' });

    // Upsert invitation so re-inviting or duplicate invites work smoothly without crashing
    const invitation = await prisma.eventInvitation.upsert({
      where: { eventId_inviteeId: { eventId, inviteeId } },
      create: { eventId, inviterId, inviteeId, status: 'PENDING' },
      update: { inviterId, status: 'PENDING' },
    });

    // Create system notification for the invited user
    const inviter = await prisma.user.findUnique({
      where: { id: inviterId },
      select: { name: true },
    });

    await prisma.notification.create({
      data: {
        userId: inviteeId,
        type: 'EVENT_INVITE',
        title: '🏃 Event Invitation',
        body: `${inviter?.name || 'A runner'} invited you to join "${event.title}"!`,
        data: { eventId, invitationId: invitation.id },
      },
    }).catch(() => {/* Ignore duplicate notification errors */});

    return reply.status(201).send({ success: true, data: invitation });
  });

  app.get('/:id/invitations', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: eventId } = request.params as { id: string };
    
    const invitations = await prisma.eventInvitation.findMany({
      where: { eventId },
      include: {
        invitee: { select: { id: true, name: true, username: true, avatar: true } },
      }
    });

    return reply.send({ success: true, data: invitations });
  });

  // Get user's received invitations
  app.get('/invitations/my', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };

    const invitations = await prisma.eventInvitation.findMany({
      where: { inviteeId: userId, status: 'PENDING' },
      include: {
        event: {
          select: {
            id: true,
            title: true,
            startAt: true,
            distanceKm: true,
            city: true,
            region: true,
            organizer: { select: { id: true, name: true, username: true, avatar: true } },
          },
        },
        inviter: { select: { id: true, name: true, username: true, avatar: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return reply.send({ success: true, data: invitations });
  });

  // User accepts/declines invitation
  app.put('/invitations/:invitationId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { invitationId } = request.params as { invitationId: string };
    const { id: userId } = request.user as { id: string };
    const { status } = request.body as { status: 'ACCEPTED' | 'DECLINED' };

    const invitation = await prisma.eventInvitation.findUnique({ where: { id: invitationId } });
    if (!invitation) return reply.status(404).send({ success: false, message: 'Invitation not found' });
    if (invitation.inviteeId !== userId) return reply.status(403).send({ success: false, message: 'Not authorized' });

    const updated = await prisma.eventInvitation.update({
      where: { id: invitationId },
      data: { status },
    });

    if (status === 'ACCEPTED') {
      await prisma.eventParticipant.upsert({
        where: { eventId_userId: { eventId: invitation.eventId, userId } },
        create: { eventId: invitation.eventId, userId, status: 'CONFIRMED' },
        update: { status: 'CONFIRMED' },
      });
    }

    return reply.send({ success: true, data: updated });
  });
}

// ─── Haversine Distance Calculation ──────────────────────

function calculateDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function toRad(deg: number): number {
  return deg * (Math.PI / 180);
}
