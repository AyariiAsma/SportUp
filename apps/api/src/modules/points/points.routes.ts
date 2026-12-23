import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pointsService } from './points.service';
import { SPORT_SCORING_CONFIG, leaderboardQuerySchema } from '@sportup/shared';
import { requireFeature } from '../../lib/featureFlags';

const historyQuerySchema = z.object({
  sportId: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export async function pointsRoutes(app: FastifyInstance) {
  // ─── GET /me/points or /points/me ───────────────────────────
  const getMePoints = async (request: any, reply: any) => {
    const userId = request.user.id;
    const { sportId } = request.query as { sportId?: string };
    const data = await pointsService.getUserPointsSummary(userId, sportId);
    return reply.send({ success: true, data });
  };

  app.get('/me', { onRequest: [app.authenticate], preHandler: [requireFeature('points')] }, getMePoints);
  app.get('/me/points', { onRequest: [app.authenticate], preHandler: [requireFeature('points')] }, getMePoints);

  // ─── GET /me/points/history or /points/history ──────────────
  const getPointsHistory = async (request: any, reply: any) => {
    const userId = request.user.id;
    const parsed = historyQuerySchema.parse(request.query);
    const data = await pointsService.getPointsHistory(userId, parsed);
    return reply.send({ success: true, data: data.transactions, meta: data.meta });
  };

  app.get('/history', { onRequest: [app.authenticate], preHandler: [requireFeature('points')] }, getPointsHistory);
  app.get('/me/points/history', { onRequest: [app.authenticate], preHandler: [requireFeature('points')] }, getPointsHistory);

  // ─── GET /users/:userId/points (public athlete points breakdown) ───
  app.get('/users/:userId/points', { preHandler: [requireFeature('points')] }, async (request, reply) => {
    const { userId } = request.params as { userId: string };
    let viewerId: string | undefined;
    try {
      await request.jwtVerify();
      viewerId = (request.user as any)?.id;
    } catch {
      // Public visitor
    }
    const data = await pointsService.getPublicUserPointsBreakdown(userId, viewerId);
    if (!data) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }
    if ((data as any).isPrivate) {
      return reply.status(403).send({
        success: false,
        message: 'This athlete has hidden their leaderboard breakdown',
      });
    }
    return reply.send({ success: true, data });
  });

  // ─── GET /points/rules or /rules ─────────────────────────────
  app.get('/rules', { preHandler: [requireFeature('points')] }, async (_request, reply) => {
    return reply.send({ success: true, data: SPORT_SCORING_CONFIG });
  });

  // ─── GET /activities/:id/points ─────────────────────────────
  const getActivityPoints = async (request: any, reply: any) => {
    const { id } = request.params as { id: string };
    const data = await pointsService.getActivityPoints(id);
    return reply.send({ success: true, data });
  };

  app.get('/activities/:id', { preHandler: [requireFeature('points')] }, getActivityPoints);
  app.get('/activities/:id/points', { preHandler: [requireFeature('points')] }, getActivityPoints);

  // ─── GET /leaderboard ───────────────────────────────────────
  const getLeaderboardHandler = async (request: any, reply: any) => {
    let currentUserId: string | undefined;
    try {
      await request.jwtVerify();
      currentUserId = request.user?.id;
    } catch {
      // Unauthenticated visitor is allowed
    }

    const parsed = leaderboardQuerySchema.parse(request.query);

    const data = await pointsService.getLeaderboard({
      sportId: parsed.sportId,
      period: parsed.period,
      scope: parsed.scope,
      city: parsed.city,
      clubId: parsed.clubId,
      nearMe: parsed.nearMe,
      cursor: parsed.cursor,
      currentUserId,
      limit: parsed.limit,
      offset: parsed.offset,
    });

    return reply.send({
      success: true,
      data: data.entries,
      myRank: data.myRank,
      meta: data.meta,
    });
  };

  app.get('/leaderboard', { preHandler: [requireFeature('leaderboard')] }, getLeaderboardHandler);
}
