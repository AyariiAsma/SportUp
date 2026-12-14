import { z } from 'zod';
import { SportActivityType } from '../types/enums';

export const FREE_HISTORY_WINDOW_DAYS = 90;

export const PREMIUM_ENTITLEMENT_ID = 'pro';

export const PREMIUM_FEATURES = [
  'advanced_analytics',
  'personal_heatmap',
  'extended_history',
  'route_builder_extras',
] as const;

export type PremiumFeatureKey = (typeof PREMIUM_FEATURES)[number];

export const FREE_FOREVER_FEATURES = [
  'GPS Activity Tracking & Crash Recovery',
  'Fair Per-Sport Points & Leaderboards',
  'Clubs, Partner Finder & Events',
  'Live Chat & Unread Badges',
  'Live Beacon Safety Sharing & Privacy Zones',
] as const;

export const routeWaypointSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  altitude: z.number().nullable().optional(),
  label: z.string().max(80).optional(),
});

export type RouteWaypointInput = z.infer<typeof routeWaypointSchema>;

export const createCustomRouteSchema = z.object({
  name: z.string().trim().min(2, 'Route name must be at least 2 characters').max(120),
  sportType: z.nativeEnum(SportActivityType).default(SportActivityType.RUN),
  targetPaceSec: z.number().int().min(60).max(3600).optional(),
  waypoints: z.array(routeWaypointSchema).min(2, 'Add at least 2 points on the map').max(250),
});

export type CreateCustomRouteInput = z.input<typeof createCustomRouteSchema>;

export const syncEntitlementSchema = z.object({
  revenueCatAppUserId: z.string().min(1).max(200).optional(),
  productId: z.string().max(120).optional(),
});

export const adminGrantPremiumSchema = z.object({
  tier: z.enum(['FREE', 'PREMIUM']),
  expiresAt: z.string().datetime().nullable().optional(),
  reason: z.string().max(500).optional(),
});

export const revenueCatWebhookSchema = z.object({
  api_version: z.string().optional(),
  event: z.object({
    id: z.string().optional(),
    type: z.string(),
    app_user_id: z.string().min(1),
    original_app_user_id: z.string().optional(),
    product_id: z.string().optional(),
    entitlement_id: z.string().nullable().optional(),
    entitlement_ids: z.array(z.string()).nullable().optional(),
    expiration_at_ms: z.number().nullable().optional(),
    store: z.string().optional(),
  }),
});

export interface PremiumStatusResponse {
  tier: 'FREE' | 'PREMIUM';
  isPremium: boolean;
  provider: string;
  productId: string | null;
  expiresAt: string | null;
  willRenew: boolean;
  freeHistoryWindowDays: number;
  unlockedFeatures: PremiumFeatureKey[];
  revenueCatConfigured: boolean;
  offerings: Array<{
    id: string;
    title: string;
    priceLabel: string;
    billingPeriod: 'monthly' | 'annual';
    badge?: string;
  }>;
}
