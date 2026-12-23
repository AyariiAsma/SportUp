import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import {
  buildInviteLinks,
  reviewPromptCheckSchema,
  STORE_LISTING_COPY,
  STORE_SCREENSHOT_CHECKLIST,
  submitFeedbackSchema,
} from '@sportup/shared';
import { requireFeature } from '../../lib/featureFlags';

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

export const PRIVACY_POLICY_SECTIONS = [
  {
    title: '1. Information We Collect',
    body: 'SportUp collects account profile details, sport preferences, GPS route tracks when you start a recording or import an activity, club/event participation, and device push tokens.',
  },
  {
    title: '2. Location & Privacy Zones',
    body: 'Home Privacy Zones are enabled by default and trim the start and finish of public/follower GPS routes. You can toggle Hide Map or set activity visibility to Only Me, Followers, or Everyone at any time.',
  },
  {
    title: '3. Live Beacon Safety Sharing',
    body: 'Live Beacon shares temporary GPS pings strictly with up to 3 trusted contacts you select and stops automatically upon expiry or finishing your activity.',
  },
  {
    title: '4. Data Export & Account Deletion',
    body: 'You may export a copy of your activities and personal records in JSON or GPX format and permanently delete your account from Settings.',
  },
];

export const TERMS_OF_SERVICE_SECTIONS = [
  {
    title: '1. Community & Fair Play',
    body: 'Activities uploaded to SportUp must reflect authentic human athletic efforts. Club administrators and platform moderators may review flagged content or void unfair ledger transactions.',
  },
  {
    title: '2. Safety Disclaimer',
    body: 'SportUp tracking, weather previews, and Live Beacon are informational tools and do not replace emergency services. Always verify local weather and route conditions.',
  },
  {
    title: '3. Clubs, Events & User Content',
    body: 'You retain ownership of routes, photos, and posts you share, granting SportUp a limited license to display them according to your selected privacy settings.',
  },
];

function renderLegalHtml(title: string, sections: Array<{ title: string; body: string }>) {
  const items = sections
    .map(
      (s) =>
        `<section style="margin-bottom:20px;"><h2 style="color:#ff5a36;font-size:18px;margin-bottom:6px;">${s.title}</h2><p style="color:#d1d5db;line-height:1.6;">${s.body}</p></section>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} — SportUp</title>
</head>
<body style="background:#0a0e1a;color:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;">
  <h1 style="font-size:28px;margin-bottom:8px;">SportUp — ${title}</h1>
  <p style="color:#9ca3af;margin-bottom:28px;">Effective December 2026</p>
  ${items}
</body>
</html>`;
}

export async function legalRoutes(app: FastifyInstance) {
  app.get('/privacy', async (request, reply) => {
    const query = request.query as { format?: string };
    if (query.format === 'json' || request.headers.accept?.includes('application/json')) {
      return reply.send({
        success: true,
        data: { title: 'Privacy Policy', updatedAt: '2026-12-14', sections: PRIVACY_POLICY_SECTIONS },
      });
    }
    reply.header('Content-Type', 'text/html; charset=utf-8');
    return reply.send(renderLegalHtml('Privacy Policy', PRIVACY_POLICY_SECTIONS));
  });

  app.get('/terms', async (request, reply) => {
    const query = request.query as { format?: string };
    if (query.format === 'json' || request.headers.accept?.includes('application/json')) {
      return reply.send({
        success: true,
        data: { title: 'Terms of Service', updatedAt: '2026-12-14', sections: TERMS_OF_SERVICE_SECTIONS },
      });
    }
    reply.header('Content-Type', 'text/html; charset=utf-8');
    return reply.send(renderLegalHtml('Terms of Service', TERMS_OF_SERVICE_SECTIONS));
  });
}

export async function growthRoutes(app: FastifyInstance) {
  // ─── In-App Feedback / Bug Report Inbox Submission ───────
  app.post(
    '/feedback',
    {
      preHandler: [app.authenticate, requireFeature('feedbackInbox')],
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
    },
    async (request, reply) => {
      const { id: userId } = request.user as { id: string };
      const body = submitFeedbackSchema.parse(request.body);

      const created = await prisma.appFeedback.create({
        data: {
          userId,
          category: body.category,
          subject: body.subject,
          message: body.message,
          appVersion: body.appVersion,
          deviceInfo: (body.deviceInfo ?? undefined) as any,
        },
      });

      return reply.status(201).send({
        success: true,
        data: created,
        message: 'Thank you! Your feedback has been sent to the SportUp team.',
      });
    }
  );

  app.get('/feedback/mine', { preHandler: [app.authenticate, requireFeature('feedbackInbox')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const items = await prisma.appFeedback.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    return reply.send({ success: true, data: items });
  });

  // ─── Store Review Prompt 90-Day Cooldown Guard ───────────
  app.post('/review-prompt/check', { preHandler: [app.authenticate, requireFeature('storeReview')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = reviewPromptCheckSchema.parse(request.body);

    const settings = await prisma.userSettings.upsert({
      where: { userId },
      create: { userId },
      update: {},
      select: { lastReviewPromptAt: true },
    });

    const now = new Date();
    const lastAt = settings.lastReviewPromptAt;
    const eligible = !lastAt || now.getTime() - lastAt.getTime() >= NINETY_DAYS_MS;

    let recordedAt = lastAt;
    if (eligible && body.recordPrompt) {
      await prisma.userSettings.update({
        where: { userId },
        data: { lastReviewPromptAt: now },
      });
      recordedAt = now;
    }

    const nextEligibleAt = recordedAt
      ? new Date(recordedAt.getTime() + NINETY_DAYS_MS).toISOString()
      : null;

    return reply.send({
      success: true,
      data: {
        eligible,
        trigger: body.trigger,
        lastPromptedAt: recordedAt ? recordedAt.toISOString() : null,
        nextEligibleAt,
      },
    });
  });

  // ─── Invite Deep Link Preview ("join club", "join event", "run with me") ──
  app.get<{ Params: { type: string; id: string } }>(
    '/invite/:type/:id',
    { preHandler: [requireFeature('inviteLinks')] },
    async (request, reply) => {
      const { type, id } = request.params;
      if (type !== 'club' && type !== 'event' && type !== 'run') {
        return reply.status(400).send({ success: false, message: 'Invalid invite type' });
      }

      if (type === 'club') {
        const club = await prisma.club.findFirst({
          where: { OR: [{ id }, { slug: id }] },
          select: {
            id: true,
            name: true,
            slug: true,
            description: true,
            city: true,
            privacy: true,
            memberCount: true,
            sportType: true,
            avatarUrl: true,
            sport: { select: { name: true, label: true, color: true } },
          },
        });
        if (!club) {
          return reply.status(404).send({ success: false, message: 'Club not found' });
        }
        return reply.send({
          success: true,
          data: {
            type: 'club',
            target: club,
            links: buildInviteLinks({ type: 'club', id: club.id, label: club.name }),
          },
        });
      }

      if (type === 'event') {
        const event = await prisma.event.findUnique({
          where: { id },
          select: {
            id: true,
            title: true,
            description: true,
            locationName: true,
            startAt: true,
            sport: { select: { name: true, label: true, color: true } },
            maxParticipants: true,
            organizer: { select: { id: true, name: true, username: true, avatar: true } },
            _count: { select: { participants: true } },
          },
        });
        if (!event) {
          return reply.status(404).send({ success: false, message: 'Event not found' });
        }
        return reply.send({
          success: true,
          data: {
            type: 'event',
            target: event,
            links: buildInviteLinks({ type: 'event', id: event.id, label: event.title }),
          },
        });
      }

      // type === 'run': invite to run with a user
      const runner = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          username: true,
          avatar: true,
          city: true,
          runningLevel: true,
          isActive: true,
        },
      });
      if (!runner || !runner.isActive) {
        return reply.status(404).send({ success: false, message: 'Athlete not found' });
      }
      return reply.send({
        success: true,
        data: {
          type: 'run',
          target: runner,
          links: buildInviteLinks({ type: 'run', id: runner.id, label: runner.name }),
        },
      });
    }
  );

  // ─── Store Listing Helpers ───────────────────────────────
  app.get('/store-helpers', async (_request, reply) => {
    return reply.send({
      success: true,
      data: {
        screenshotChecklist: STORE_SCREENSHOT_CHECKLIST,
        listingCopy: STORE_LISTING_COPY,
        legalPaths: {
          privacy: '/legal/privacy',
          terms: '/legal/terms',
        },
      },
    });
  });
}
