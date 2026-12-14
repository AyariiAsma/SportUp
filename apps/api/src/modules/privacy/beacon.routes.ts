import crypto from 'crypto';
import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import { startBeaconSchema, pingBeaconSchema } from '@sportup/shared';
import { sendExpoPushBatch } from '../../lib/push';

export async function beaconRoutes(app: FastifyInstance) {
  // Start sharing live location with up to 3 trusted contacts
  app.post('/start', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = startBeaconSchema.parse(request.body);
    const trustedUserIds = Array.from(new Set(body.trustedUserIds)).filter((id) => id !== userId);

    if (trustedUserIds.length === 0 || trustedUserIds.length > 3) {
      return reply.status(400).send({
        success: false,
        message: 'Select between 1 and 3 trusted contacts.',
      });
    }

    const [owner, contacts] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true } }),
      prisma.user.findMany({
        where: { id: { in: trustedUserIds }, isActive: true },
        select: { id: true, name: true, username: true, expoPushToken: true },
      }),
    ]);

    if (contacts.length === 0) {
      return reply.status(400).send({ success: false, message: 'No valid trusted contacts found' });
    }

    const shareToken = crypto.randomBytes(12).toString('hex');
    const expiresAt = new Date(Date.now() + body.expiresInMinutes * 60_000);

    const beacon = await prisma.$transaction(async (tx) => {
      await tx.liveBeacon.updateMany({
        where: { userId, isActive: true },
        data: { isActive: false },
      });

      return tx.liveBeacon.create({
        data: {
          userId,
          runSessionId: body.runSessionId ?? null,
          shareToken,
          trustedUserIds: contacts.map((c) => c.id),
          lat: body.lat ?? null,
          lng: body.lng ?? null,
          isActive: true,
          expiresAt,
        },
      });
    });

    await prisma.notification
      .createMany({
        data: contacts.map((c) => ({
          userId: c.id,
          type: 'LIVE_BEACON_STARTED',
          title: 'Live Beacon Shared 🛡️',
          body: `${owner?.name || 'An athlete'} is sharing their live workout location with you.`,
          data: { beaconId: beacon.id, shareToken, userId },
        })),
      })
      .catch(() => {});

    sendExpoPushBatch(
      contacts
        .filter((c) => !!c.expoPushToken)
        .map((c) => ({
          to: c.expoPushToken!,
          title: 'Live Beacon Shared',
          body: `${owner?.name || 'An athlete'} shared their live activity location with you.`,
          data: { screen: 'beacon', shareToken },
        }))
    ).catch(() => {});

    return reply.status(201).send({
      success: true,
      data: beacon,
    });
  });

  // Update active beacon coordinates
  app.patch('/ping', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = pingBeaconSchema.parse(request.body);
    const now = new Date();

    const active = await prisma.liveBeacon.findFirst({
      where: { userId, isActive: true, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
    });

    if (!active) {
      return reply.status(404).send({ success: false, message: 'No active beacon session' });
    }

    const updated = await prisma.liveBeacon.update({
      where: { id: active.id },
      data: { lat: body.lat, lng: body.lng, lastUpdatedAt: now },
    });

    return reply.send({ success: true, data: updated });
  });

  // Stop sharing live location
  app.post('/stop', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    await prisma.liveBeacon.updateMany({
      where: { userId, isActive: true },
      data: { isActive: false },
    });
    return reply.send({ success: true, message: 'Live Beacon stopped' });
  });

  // Get own active beacon
  app.get('/active', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const active = await prisma.liveBeacon.findFirst({
      where: { userId, isActive: true, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    return reply.send({ success: true, data: active });
  });

  // List active beacons shared with caller
  app.get('/shared-with-me', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const list = await prisma.liveBeacon.findMany({
      where: {
        isActive: true,
        expiresAt: { gt: new Date() },
        trustedUserIds: { has: userId },
      },
      include: {
        user: { select: { id: true, name: true, username: true, avatar: true } },
      },
      orderBy: { lastUpdatedAt: 'desc' },
    });
    return reply.send({ success: true, data: list });
  });

  // Inspect shared beacon by token
  app.get('/:shareToken', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: viewerId } = request.user as { id: string };
    const { shareToken } = request.params as { shareToken: string };

    const beacon = await prisma.liveBeacon.findUnique({
      where: { shareToken },
      include: {
        user: { select: { id: true, name: true, username: true, avatar: true } },
      },
    });

    if (!beacon) {
      return reply.status(404).send({ success: false, message: 'Beacon not found' });
    }
    if (beacon.userId !== viewerId && !beacon.trustedUserIds.includes(viewerId)) {
      return reply.status(403).send({ success: false, message: 'Not authorized to view this beacon' });
    }
    if (!beacon.isActive || beacon.expiresAt <= new Date()) {
      return reply.status(410).send({ success: false, message: 'This Live Beacon has ended or expired' });
    }

    return reply.send({ success: true, data: beacon });
  });
}
