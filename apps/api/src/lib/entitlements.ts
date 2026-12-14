import { FastifyReply } from 'fastify';
import { PrismaClient } from '@prisma/client';
import {
  FREE_HISTORY_WINDOW_DAYS,
  PREMIUM_ENTITLEMENT_ID,
  PREMIUM_FEATURES,
  PremiumFeatureKey,
  PremiumStatusResponse,
} from '@sportup/shared';

export const PREMIUM_OFFERINGS: PremiumStatusResponse['offerings'] = [
  {
    id: 'sportup_pro_monthly',
    title: 'SportUp Pro Monthly',
    priceLabel: '$4.99 / month',
    billingPeriod: 'monthly',
  },
  {
    id: 'sportup_pro_annual',
    title: 'SportUp Pro Annual',
    priceLabel: '$39.99 / year',
    billingPeriod: 'annual',
    badge: 'Save 33%',
  },
];

export async function getUserEntitlement(
  prisma: PrismaClient,
  userId: string
): Promise<PremiumStatusResponse> {
  const sub = await prisma.userSubscription.findUnique({ where: { userId } });
  const now = new Date();
  const isActivePremium =
    Boolean(sub) &&
    sub!.tier === 'PREMIUM' &&
    (!sub!.expiresAt || sub!.expiresAt.getTime() > now.getTime());

  return {
    tier: isActivePremium ? 'PREMIUM' : 'FREE',
    isPremium: isActivePremium,
    provider: isActivePremium ? sub!.provider : 'NONE',
    productId: isActivePremium ? sub!.productId : null,
    expiresAt: sub?.expiresAt ? sub.expiresAt.toISOString() : null,
    willRenew: isActivePremium ? Boolean(sub!.willRenew) : false,
    freeHistoryWindowDays: FREE_HISTORY_WINDOW_DAYS,
    unlockedFeatures: isActivePremium ? [...PREMIUM_FEATURES] : [],
    revenueCatConfigured: Boolean(process.env.REVENUECAT_SECRET_API_KEY),
    offerings: PREMIUM_OFFERINGS,
  };
}

export async function requirePremiumFeature(
  prisma: PrismaClient,
  userId: string,
  feature: PremiumFeatureKey,
  reply: FastifyReply
): Promise<boolean> {
  const status = await getUserEntitlement(prisma, userId);
  if (status.isPremium) return true;

  reply.status(403).send({
    success: false,
    code: 'PREMIUM_REQUIRED',
    feature,
    message: `SportUp Pro is required for ${feature.replace(/_/g, ' ')}. Core tracking, clubs, chat, events, points, and safety features always stay free.`,
  });
  return false;
}

/**
 * Verifies live entitlement via RevenueCat REST v1 /subscribers/:app_user_id when configured.
 */
export async function fetchRevenueCatEntitlement(appUserId: string): Promise<{
  verified: boolean;
  isPremium: boolean;
  productId: string | null;
  expiresAt: Date | null;
  willRenew: boolean;
  rawPayload?: any;
}> {
  const apiKey = process.env.REVENUECAT_SECRET_API_KEY;
  if (!apiKey) {
    return { verified: false, isPremium: false, productId: null, expiresAt: null, willRenew: false };
  }

  const res = await fetch(
    `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`,
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    }
  );
  if (!res.ok) {
    throw new Error(`RevenueCat lookup failed with status ${res.status}`);
  }

  const json: any = await res.json();
  const ent = json?.subscriber?.entitlements?.[PREMIUM_ENTITLEMENT_ID];
  const expiresAt = ent?.expires_date ? new Date(ent.expires_date) : null;
  const isPremium = Boolean(ent) && (!expiresAt || expiresAt.getTime() > Date.now());
  const productId = ent?.product_identifier ?? null;
  const subRecord = productId ? json?.subscriber?.subscriptions?.[productId] : null;
  const willRenew = Boolean(isPremium && subRecord && !subRecord.unsubscribe_detected_at);

  return {
    verified: true,
    isPremium,
    productId,
    expiresAt,
    willRenew,
    rawPayload: json,
  };
}
