import { FastifyInstance } from 'fastify';
import { resolveFeaturesForUser } from '../../lib/featureFlags';

export async function configRoutes(app: FastifyInstance) {
  app.get('/features', async (request, reply) => {
    let userId: string | null = null;
    if (request.headers.authorization) {
      try {
        await request.jwtVerify();
        userId = (request.user as { id?: string })?.id ?? null;
      } catch {
        // Treat invalid/missing auth as anonymous for config fetch
        userId = null;
      }
    }

    const { features, etag, authenticated } = await resolveFeaturesForUser(userId);

    reply.header('ETag', etag);
    reply.header('Cache-Control', 'private, max-age=60');
    reply.header('Vary', 'Authorization');

    const ifNoneMatch = request.headers['if-none-match'];
    if (ifNoneMatch && ifNoneMatch === etag) {
      return reply.status(304).send();
    }

    return reply.status(200).send({
      success: true,
      data: {
        features,
        authenticated,
      },
    });
  });
}
