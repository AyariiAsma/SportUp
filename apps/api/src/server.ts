import Fastify from 'fastify';
import * as Sentry from '@sentry/node';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import { prisma } from './prisma/client';
import { authRoutes } from './modules/auth/auth.routes';
import { userRoutes } from './modules/users/user.routes';
import { sportRoutes } from './modules/sports/sport.routes';
import { eventRoutes } from './modules/events/event.routes';
import { postRoutes } from './modules/posts/post.routes';
import { mediaRoutes } from './modules/media/media.routes';
import { notificationRoutes } from './modules/notifications/notification.routes';
import { reportRoutes } from './modules/reports/report.routes';
import { rankRoutes } from './modules/rank/rank.routes';
import { motivationRoutes } from './modules/motivation/motivation.routes';
import { runRoutes } from './modules/runs/run.routes';
import { segmentRoutes } from './modules/segments/segment.routes';
import { analyticsRoutes } from './modules/analytics/analytics.routes';
import { clubRoutes, meClubsRoutes } from './modules/clubs/club.routes';
import { challengeRoutes } from './modules/challenges/challenge.routes';
import { privacyRoutes } from './modules/privacy/privacy.routes';
import { kudosRoutes } from './modules/kudos/kudos.routes';
import { eventExtRoutes } from './modules/events/eventExt.routes';
import { partnerRoutes } from './modules/partners/partner.routes';
import { chatRoutes } from './modules/chat/chat.routes';
import { pointsRoutes } from './modules/points/points.routes';
import { adminRoutes } from './modules/admin/admin.routes';
import { beaconRoutes } from './modules/privacy/beacon.routes';
import { growthRoutes, legalRoutes } from './modules/growth/growth.routes';
import { billingRoutes } from './modules/billing/billing.routes';
import { routeBuilderRoutes } from './modules/routes/routeBuilder.routes';
import { configRoutes } from './modules/config/config.routes';
import { requireAdmin } from './lib/requireAdmin';
import { autoMigrate } from './prisma/autoMigrate';
import { getMailDiagnosticStatus } from './lib/mailer';

const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '0.0.0.0';

export async function buildServer() {
  if (process.env.SENTRY_DSN && !Sentry.getClient()) {
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV || 'development',
      tracesSampleRate: 0.1,
    });
  }

  const app = Fastify({
    logger: {
      level: process.env.NODE_ENV === 'development' ? 'info' : 'warn',
      transport:
        process.env.NODE_ENV === 'development'
          ? { target: 'pino-pretty', options: { colorize: true } }
          : undefined,
    },
  });

  // ─── Plugins ─────────────────────────────────────────

  await app.register(cors, {
    origin: true, // Allow all origins in dev; restrict in production
    credentials: true,
  });

  await app.register(jwt, {
    secret: process.env.JWT_SECRET || 'dev-secret-change-me',
    sign: {
      expiresIn: process.env.JWT_ACCESS_EXPIRY || '15m',
    },
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
  });

  await app.register(websocket);

  // ─── Decorators ──────────────────────────────────────

  // Make Prisma available to all routes via app.prisma
  app.decorate('prisma', prisma);

  // Auth decorator for protected routes
  app.decorate('authenticate', async function (request: any, reply: any) {
    try {
      await request.jwtVerify();
      const payload = request.user as { id?: string; tokenVersion?: number };
      if (!payload?.id) {
        return reply.status(401).send({ success: false, message: 'Unauthorized' });
      }
      const user = await prisma.user.findUnique({
        where: { id: payload.id },
        select: { isActive: true, tokenVersion: true },
      });
      if (!user || !user.isActive || (payload.tokenVersion ?? 0) !== user.tokenVersion) {
        return reply.status(401).send({
          success: false,
          message: 'Session expired. Please log in again.',
        });
      }
    } catch (err) {
      reply.status(401).send({ success: false, message: 'Unauthorized' });
    }
  });

  // ─── Health Check ────────────────────────────────────

  app.get('/api/v1/health', async () => {
    return {
      success: true,
      data: {
        status: 'ok',
        timestamp: new Date().toISOString(),
        version: '1.0.2',
      },
    };
  });

  // ─── Admin Sync DB ───────────────────────────────────

  app.all('/api/v1/admin/sync-db', { preHandler: [requireAdmin] }, async (request, reply) => {
    try {
      await autoMigrate();
      return { success: true, message: 'Database schema synchronized and seeded successfully' };
    } catch (err: any) {
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  // ─── Global Error Handler ───────────────────────────
  // Must be registered BEFORE route plugins so child scopes inherit it.

  app.setErrorHandler((error, _request, reply) => {
    app.log.error(error);

    // Zod validation errors
    if (error.name === 'ZodError') {
      let issues: unknown = (error as any).issues;
      if (!issues) {
        try {
          issues = JSON.parse(error.message);
        } catch {
          issues = [{ message: error.message }];
        }
      }
      return reply.status(400).send({
        success: false,
        message: 'Validation error',
        errors: issues,
      });
    }

    // Prisma known errors
    if (error.name === 'PrismaClientKnownRequestError') {
      return reply.status(409).send({
        success: false,
        message: 'Database conflict',
      });
    }

    const statusCode = error.statusCode || 500;
    if (statusCode >= 500 && process.env.SENTRY_DSN) {
      Sentry.captureException(error);
    }
    return reply.status(statusCode).send({
      success: false,
      message: statusCode === 500 ? 'Internal server error' : error.message,
    });
  });

  // ─── Routes ──────────────────────────────────────────

  await app.register(authRoutes, { prefix: '/api/v1/auth' });
  await app.register(userRoutes, { prefix: '/api/v1/users' });
  await app.register(sportRoutes, { prefix: '/api/v1/sports' });
  await app.register(eventRoutes, { prefix: '/api/v1/events' });
  await app.register(postRoutes, { prefix: '/api/v1/posts' });
  await app.register(postRoutes, { prefix: '/api/v1/feed' });
  await app.register(mediaRoutes, { prefix: '/api/v1/media' });
  await app.register(notificationRoutes, { prefix: '/api/v1/notifications' });
  await app.register(reportRoutes, { prefix: '/api/v1/reports' });
  await app.register(rankRoutes, { prefix: '/api/v1/rank' });
  await app.register(motivationRoutes, { prefix: '/api/v1/motivation' });
  await app.register(runRoutes, { prefix: '/api/v1/runs' });
  await app.register(kudosRoutes, { prefix: '/api/v1/runs' });
  await app.register(segmentRoutes, { prefix: '/api/v1/segments' });
  await app.register(analyticsRoutes, { prefix: '/api/v1/analytics' });
  await app.register(clubRoutes, { prefix: '/api/v1/clubs' });
  await app.register(meClubsRoutes, { prefix: '/api/v1/me' });
  await app.register(challengeRoutes, { prefix: '/api/v1/challenges' });
  await app.register(privacyRoutes, { prefix: '/api/v1/privacy' });
  await app.register(eventExtRoutes, { prefix: '/api/v1/events' });
  await app.register(partnerRoutes, { prefix: '/api/v1/partners' });
  await app.register(chatRoutes, { prefix: '/api/v1/chat' });
  await app.register(chatRoutes, { prefix: '/api/v1' });
  await app.register(pointsRoutes, { prefix: '/api/v1/points' });
  await app.register(pointsRoutes, { prefix: '/api/v1' });
  await app.register(beaconRoutes, { prefix: '/api/v1/beacon' });
  await app.register(growthRoutes, { prefix: '/api/v1/growth' });
  await app.register(legalRoutes, { prefix: '/legal' });
  await app.register(billingRoutes, { prefix: '/api/v1/billing' });
  await app.register(routeBuilderRoutes, { prefix: '/api/v1/custom-routes' });
  await app.register(configRoutes, { prefix: '/api/v1/config' });
  await app.register(adminRoutes, { prefix: '/api/v1/admin' });

  return app;
}

// ─── Start Server ────────────────────────────────────────

async function start() {
  try {
    const app = await buildServer();

    const mailDiag = getMailDiagnosticStatus();
    console.log(
      `📧 MAIL provider configured: ${mailDiag.configured ? 'yes' : 'no'} (mode=${mailDiag.mode}, from=${mailDiag.from}, sandboxSender=${mailDiag.sandboxSender})`
    );

    // Bind port immediately so Render port scan & health checks never fail/timeout,
    // then run lightweight in-process migrations/seeding without heavy subprocesses.
    await app.listen({ port: PORT, host: HOST });
    console.log(`\n🏃 SportUp API running at http://${HOST}:${PORT}`);
    console.log(`📋 Health check: http://localhost:${PORT}/api/v1/health\n`);

    await autoMigrate();
  } catch (err) {
    console.error('❌ Failed to start server:', err);
    process.exit(1);
  }
}

const isDirectRun = Boolean(process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.js'));
if (process.env.NODE_ENV !== 'test' && isDirectRun) {
  start();
}

