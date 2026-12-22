import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import { notificationSettingsSchema, registerPushTokenSchema } from '@sportup/shared';
import { requireFeature } from '../../lib/featureFlags';

export async function notificationRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireFeature('notifications'));

  // ─── List Notifications ────────────────────────────────

  app.get('/', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const { page = '1', limit = '20' } = request.query as { page?: string; limit?: string };
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [notifications, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        skip,
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' },
      }),
      prisma.notification.count({ where: { userId } }),
      prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    const formattedNotifications = notifications.map((n) => ({
      ...n,
      read: n.isRead,
    }));

    return reply.send({
      success: true,
      data: formattedNotifications,
      unreadCount,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / parseInt(limit)),
      },
    });
  });

  // ─── Mark as Read ──────────────────────────────────────

  const markReadHandler = async (request: any, reply: any) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    await prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });

    return reply.send({ success: true });
  };

  app.patch('/:id/read', { preHandler: [app.authenticate] }, markReadHandler);
  app.post('/:id/read', { preHandler: [app.authenticate] }, markReadHandler);

  // ─── Mark All as Read ──────────────────────────────────

  const markAllReadHandler = async (request: any, reply: any) => {
    const { id: userId } = request.user as { id: string };

    await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });

    return reply.send({ success: true });
  };

  app.patch('/read-all', { preHandler: [app.authenticate] }, markAllReadHandler);
  app.post('/read-all', { preHandler: [app.authenticate] }, markAllReadHandler);

  // ─── Register Expo Push Token ──────────────────────────
  app.post('/push-token', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = registerPushTokenSchema.parse(request.body);

    await prisma.user.update({
      where: { id: userId },
      data: { expoPushToken: body.token },
    });

    return reply.send({ success: true });
  });

  // ─── Per-Category Notification Settings ────────────────
  app.get('/settings', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };

    const settings = await prisma.userSettings.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    return reply.send({ success: true, data: settings });
  });

  app.patch('/settings', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = notificationSettingsSchema.parse(request.body);

    const updated = await prisma.userSettings.upsert({
      where: { userId },
      create: { userId, ...body },
      update: body,
    });

    return reply.send({ success: true, data: updated });
  });
}
