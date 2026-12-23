import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import {
  PREMIUM_ENTITLEMENT_ID,
  revenueCatWebhookSchema,
  syncEntitlementSchema,
} from '@sportup/shared';
import {
  fetchRevenueCatEntitlement,
  getUserEntitlement,
} from '../../lib/entitlements';
import { requireFeature } from '../../lib/featureFlags';

function mapStoreProvider(store?: string) {
  const upper = (store || '').toUpperCase();
  if (upper === 'APP_STORE' || upper === 'MAC_APP_STORE') return 'APPLE' as const;
  if (upper === 'PLAY_STORE') return 'GOOGLE' as const;
  return 'REVENUECAT' as const;
}

export async function billingRoutes(app: FastifyInstance) {
  // ─── Current User Subscription & Entitlements ───────────
  app.get('/status', { preHandler: [app.authenticate, requireFeature('premium')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const status = await getUserEntitlement(prisma, userId);
    return reply.send({ success: true, data: status });
  });

  // ─── Sync Live Entitlement via RevenueCat REST API ──────
  app.post('/sync-entitlement', { preHandler: [app.authenticate, requireFeature('premium')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = syncEntitlementSchema.parse(request.body || {});
    const lookupId = body.revenueCatAppUserId || userId;

    // Only allow syncing for the authenticated user's own appUserId
    if (lookupId !== userId) {
      return reply.status(403).send({
        success: false,
        message: 'Cannot sync entitlements for a different user ID',
      });
    }

    if (process.env.REVENUECAT_SECRET_API_KEY) {
      try {
        const rc = await fetchRevenueCatEntitlement(userId);
        if (rc.verified) {
          await prisma.userSubscription.upsert({
            where: { userId },
            create: {
              userId,
              tier: rc.isPremium ? 'PREMIUM' : 'FREE',
              provider: rc.isPremium ? 'REVENUECAT' : 'NONE',
              entitlementId: rc.isPremium ? PREMIUM_ENTITLEMENT_ID : null,
              productId: rc.productId,
              expiresAt: rc.expiresAt,
              willRenew: rc.willRenew,
              rawPayload: rc.rawPayload as any,
            },
            update: {
              tier: rc.isPremium ? 'PREMIUM' : 'FREE',
              provider: rc.isPremium ? 'REVENUECAT' : 'NONE',
              entitlementId: rc.isPremium ? PREMIUM_ENTITLEMENT_ID : null,
              productId: rc.productId,
              expiresAt: rc.expiresAt,
              willRenew: rc.willRenew,
              rawPayload: rc.rawPayload as any,
            },
          });
        }
      } catch (err: any) {
        app.log.warn({ err }, 'RevenueCat verification error');
        return reply.status(502).send({
          success: false,
          message: 'Could not verify subscription with billing provider right now',
        });
      }
    }

    const status = await getUserEntitlement(prisma, userId);
    return reply.send({ success: true, data: status });
  });

  // ─── RevenueCat Server-to-Server Webhook ────────────────
  app.post('/webhooks/revenuecat', async (request, reply) => {
    const webhookSecret = process.env.REVENUECAT_WEBHOOK_SECRET;
    if (webhookSecret) {
      const authHeader = request.headers.authorization || '';
      if (authHeader !== `Bearer ${webhookSecret}` && authHeader !== webhookSecret) {
        return reply.status(401).send({ success: false, message: 'Invalid webhook signature' });
      }
    }

    const parsed = revenueCatWebhookSchema.parse(request.body);
    const evt = parsed.event;
    const candidateUserId = evt.app_user_id;

    const user = await prisma.user.findUnique({
      where: { id: candidateUserId },
      select: { id: true },
    });
    if (!user) {
      // Acknowledge cleanly so RevenueCat does not endlessly retry deleted/anonymous users
      return reply.status(200).send({ success: true, ignored: true });
    }

    const evtType = evt.type.toUpperCase();
    const expiresAt = evt.expiration_at_ms ? new Date(evt.expiration_at_ms) : null;
    const entitlementId =
      evt.entitlement_id || evt.entitlement_ids?.[0] || PREMIUM_ENTITLEMENT_ID;
    const provider = mapStoreProvider(evt.store);

    if (evtType === 'EXPIRATION') {
      await prisma.userSubscription.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          tier: 'FREE',
          provider: 'NONE',
          willRenew: false,
          expiresAt,
          rawPayload: parsed as any,
        },
        update: {
          tier: 'FREE',
          willRenew: false,
          expiresAt,
          rawPayload: parsed as any,
        },
      });
    } else if (evtType === 'CANCELLATION') {
      // Cancelled auto-renew: keep PREMIUM until expiration date
      await prisma.userSubscription.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          tier: !expiresAt || expiresAt.getTime() > Date.now() ? 'PREMIUM' : 'FREE',
          provider,
          entitlementId,
          productId: evt.product_id ?? null,
          expiresAt,
          willRenew: false,
          rawPayload: parsed as any,
        },
        update: {
          willRenew: false,
          expiresAt,
          rawPayload: parsed as any,
        },
      });
    } else if (
      ['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE'].includes(
        evtType
      )
    ) {
      await prisma.userSubscription.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          tier: 'PREMIUM',
          provider,
          entitlementId,
          productId: evt.product_id ?? null,
          expiresAt,
          willRenew: evtType !== 'NON_RENEWING_PURCHASE',
          rawPayload: parsed as any,
        },
        update: {
          tier: 'PREMIUM',
          provider,
          entitlementId,
          productId: evt.product_id ?? null,
          expiresAt,
          willRenew: evtType !== 'NON_RENEWING_PURCHASE',
          rawPayload: parsed as any,
        },
      });
    }

    return reply.status(200).send({ success: true });
  });
}
