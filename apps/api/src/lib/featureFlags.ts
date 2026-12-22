import crypto from 'crypto';
import {
  FEATURE_MAP,
  FEATURE_REGISTRY,
  FeatureFlagState,
  FeatureKey,
  isFeatureEnabled,
  resolveAllFeatures,
} from '@sportup/shared';
import { prisma } from '../prisma/client';

const CACHE_TTL_MS = 60_000;

interface CachedFlags {
  map: Record<string, FeatureFlagState>;
  expiresAt: number;
}

let cachedFlags: CachedFlags | null = null;

function buildFallbackFlagMap(): Record<string, FeatureFlagState> {
  const map: Record<string, FeatureFlagState> = {};
  for (const def of FEATURE_REGISTRY) {
    map[def.key] = {
      key: def.key,
      enabled: def.defaultEnabled,
      rolloutPercent: 100,
      allowUserIds: [],
      denyUserIds: [],
      updatedBy: null,
      note: null,
    };
  }
  return map;
}

export function invalidateFeatureFlagsCache(): void {
  cachedFlags = null;
}

export async function getFeatureFlagsMap(): Promise<Record<string, FeatureFlagState>> {
  const now = Date.now();
  if (cachedFlags && cachedFlags.expiresAt > now) {
    return cachedFlags.map;
  }

  try {
    const rows = await prisma.featureFlag.findMany({
      orderBy: { key: 'asc' },
    });

    const map: Record<string, FeatureFlagState> = {};
    for (const row of rows) {
      map[row.key] = {
        key: row.key,
        enabled: row.enabled,
        rolloutPercent: row.rolloutPercent,
        allowUserIds: row.allowUserIds ?? [],
        denyUserIds: row.denyUserIds ?? [],
        updatedBy: row.updatedBy,
        updatedAt: row.updatedAt,
        note: row.note,
      };
    }

    cachedFlags = {
      map,
      expiresAt: now + CACHE_TTL_MS,
    };
    return map;
  } catch {
    return buildFallbackFlagMap();
  }
}

export async function isFeatureEnabledForUser(
  key: FeatureKey | string,
  userId?: string | null
): Promise<boolean> {
  const map = await getFeatureFlagsMap();
  return isFeatureEnabled(key, map, userId);
}

export async function resolveFeaturesForUser(userId?: string | null): Promise<{
  features: Partial<Record<FeatureKey, boolean>>;
  etag: string;
  authenticated: boolean;
}> {
  const map = await getFeatureFlagsMap();
  const resolved = resolveAllFeatures(map, userId);

  const features: Partial<Record<FeatureKey, boolean>> = userId
    ? resolved
    : { auth: resolved.auth };

  const hash = crypto
    .createHash('sha256')
    .update(`${userId ?? 'anon'}:${JSON.stringify(features)}`)
    .digest('hex')
    .slice(0, 16);

  return {
    features,
    etag: `"${hash}"`,
    authenticated: Boolean(userId),
  };
}

/**
 * Fastify preHandler that enforces a feature flag on a route or plugin.
 * Returns 404 { success: false, code: 'FEATURE_DISABLED', feature } when disabled.
 */
export function requireFeature(key: FeatureKey) {
  const def = FEATURE_MAP[key];
  return async function featureGatePreHandler(request: any, reply: any): Promise<void> {
    let userId: string | undefined = request.user?.id;
    if (!userId && request.headers?.authorization) {
      try {
        await request.jwtVerify();
        userId = request.user?.id;
      } catch {
        // Ignore invalid/expired token here; route's own auth hook handles 401 when required
      }
    }

    const enabled = await isFeatureEnabledForUser(key, userId);
    if (!enabled) {
      return reply.status(404).send({
        success: false,
        code: 'FEATURE_DISABLED',
        feature: key,
        message: `${def?.label?.en ?? key} is currently disabled`,
      });
    }
  };
}
