import { FEATURE_MAP, FeatureKey } from '@sportup/shared';
import { prisma } from '../prisma/client';
import { invalidateFeatureFlagsCache } from './featureFlags';

/**
 * Temporarily enables the specified feature flags for integration tests
 * that exercise default-OFF features, and returns a restore() callback.
 */
export async function enableTestFeatures(keys: FeatureKey[]): Promise<() => Promise<void>> {
  const existing = await prisma.featureFlag.findMany({
    where: { key: { in: keys } },
  });
  const byKey = new Map(existing.map((r) => [r.key, r]));

  for (const key of keys) {
    const def = FEATURE_MAP[key];
    await prisma.featureFlag.upsert({
      where: { key },
      create: {
        key,
        enabled: true,
        rolloutPercent: 100,
        allowUserIds: [],
        denyUserIds: [],
      },
      update: {
        enabled: true,
        rolloutPercent: 100,
        denyUserIds: [],
      },
    });
    if (!byKey.has(key) && def) {
      byKey.set(key, {
        key,
        enabled: def.defaultEnabled,
        rolloutPercent: 100,
        allowUserIds: [],
        denyUserIds: [],
        updatedBy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        note: null,
      });
    }
  }

  invalidateFeatureFlagsCache();

  return async () => {
    for (const key of keys) {
      const prev = byKey.get(key);
      if (!prev) continue;
      await prisma.featureFlag.upsert({
        where: { key },
        create: {
          key,
          enabled: prev.enabled,
          rolloutPercent: prev.rolloutPercent,
          allowUserIds: prev.allowUserIds,
          denyUserIds: prev.denyUserIds,
          updatedBy: prev.updatedBy,
          note: prev.note,
        },
        update: {
          enabled: prev.enabled,
          rolloutPercent: prev.rolloutPercent,
          allowUserIds: prev.allowUserIds,
          denyUserIds: prev.denyUserIds,
          updatedBy: prev.updatedBy,
          note: prev.note,
        },
      });
    }
    invalidateFeatureFlagsCache();
  };
}
