import { PrismaClient } from '@prisma/client';
import { FEATURE_REGISTRY } from '@sportup/shared';

/**
 * Idempotently inserts any missing feature flags from FEATURE_REGISTRY.
 * Uses `update: {}` so existing SUPER_ADMIN overrides are NEVER overwritten.
 */
export async function ensureFeatureFlagsSeeded(db: PrismaClient): Promise<number> {
  let created = 0;
  for (const def of FEATURE_REGISTRY) {
    const existing = await db.featureFlag.findUnique({
      where: { key: def.key },
      select: { key: true },
    });
    if (!existing) {
      await db.featureFlag.upsert({
        where: { key: def.key },
        create: {
          key: def.key,
          enabled: def.lockedOn ? true : def.defaultEnabled,
          rolloutPercent: 100,
          allowUserIds: [],
          denyUserIds: [],
          note: 'Seeded from FEATURE_REGISTRY default',
        },
        update: {},
      });
      created++;
    }
  }
  return created;
}
