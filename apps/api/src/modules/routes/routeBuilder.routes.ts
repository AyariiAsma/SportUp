import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import {
  createCustomRouteSchema,
  exportToGpx,
  haversineDistance,
  LocationPoint,
} from '@sportup/shared';
import { getUserEntitlement, requirePremiumFeature } from '../../lib/entitlements';
import { requireFeature } from '../../lib/featureFlags';

export async function routeBuilderRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireFeature('routeBuilder'));

  app.addHook('onRequest', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      reply.status(401).send({ success: false, message: 'Unauthorized' });
    }
  });

  // GET /api/v1/custom-routes - list saved route builder routes
  app.get('/', async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const [routes, entitlement] = await Promise.all([
      prisma.customRoute.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      }),
      getUserEntitlement(prisma, userId),
    ]);

    return reply.send({
      success: true,
      data: routes,
      isPremium: entitlement.isPremium,
    });
  });

  // POST /api/v1/custom-routes - create & plan custom route (Optional Pro)
  app.post('/', async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    if (!(await requirePremiumFeature(prisma, userId, 'route_builder_extras', reply))) {
      return;
    }

    const body = createCustomRouteSchema.parse(request.body);
    let distMeters = 0;
    let elevationGainM = 0;

    for (let i = 1; i < body.waypoints.length; i++) {
      const prev = body.waypoints[i - 1];
      const curr = body.waypoints[i];
      distMeters += haversineDistance(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
      if (prev.altitude != null && curr.altitude != null && curr.altitude > prev.altitude) {
        elevationGainM += curr.altitude - prev.altitude;
      }
    }

    const route = await prisma.customRoute.create({
      data: {
        userId,
        name: body.name,
        sportType: body.sportType as any,
        distanceKm: parseFloat((distMeters / 1000).toFixed(2)),
        estimatedElevationGainM: Math.round(elevationGainM),
        targetPaceSec: body.targetPaceSec,
        waypoints: body.waypoints as any,
      },
    });

    return reply.status(201).send({ success: true, data: route });
  });

  // GET /api/v1/custom-routes/:id/gpx - export planned route to GPX
  app.get<{ Params: { id: string } }>('/:id/gpx', async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    if (!(await requirePremiumFeature(prisma, userId, 'route_builder_extras', reply))) {
      return;
    }

    const route = await prisma.customRoute.findFirst({
      where: { id: request.params.id, userId },
    });
    if (!route) {
      return reply.status(404).send({ success: false, message: 'Custom route not found' });
    }

    const pts = (route.waypoints as any[]).map((w, idx) => ({
      latitude: w.latitude,
      longitude: w.longitude,
      altitude: w.altitude ?? undefined,
      timestamp: route.createdAt.getTime() + idx * 60_000,
    })) as LocationPoint[];

    const gpx = exportToGpx({
      title: route.name,
      sportType: route.sportType,
      startTime: route.createdAt.toISOString(),
      route: pts,
    });

    reply.header('Content-Type', 'application/gpx+xml; charset=utf-8');
    return reply.send(gpx);
  });

  // DELETE /api/v1/custom-routes/:id
  app.delete<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const deleted = await prisma.customRoute.deleteMany({
      where: { id: request.params.id, userId },
    });
    if (deleted.count === 0) {
      return reply.status(404).send({ success: false, message: 'Custom route not found' });
    }
    return reply.send({ success: true });
  });
}
