import { Prisma, PrismaClient } from '@prisma/client';
import { detectPersonalRecords, PRType, SportActivityType } from '@sportup/shared';

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Idempotently recomputes Personal Records for a user (optionally scoped to one sportType)
 * from all remaining COMPLETED activities. Removes stale PRs when activities are edited or deleted.
 */
export async function recomputePersonalRecordsForUser(
  db: DbClient,
  userId: string,
  sportType?: SportActivityType | string,
  options: { dryRun?: boolean } = {}
): Promise<{ upserted: number; deleted: number }> {
  const actWhere: any = { userId, status: 'COMPLETED' };
  const prWhere: any = { userId };
  if (sportType) {
    actWhere.sportType = sportType;
    prWhere.sportType = sportType;
  }

  const [activities, existingPRs] = await Promise.all([
    db.runSession.findMany({
      where: actWhere,
      orderBy: { startTime: 'asc' },
      select: {
        id: true,
        sportType: true,
        distanceKm: true,
        durationSec: true,
        avgPaceSec: true,
        splits: true,
        startTime: true,
      },
    }),
    db.personalRecord.findMany({ where: prWhere }),
  ]);

  // Group best values by sportType -> PRType
  const bestBySport = new Map<
    string,
    Map<PRType, { value: number; activityId: string; achievedAt: Date }>
  >();

  for (const act of activities) {
    const sportKey = act.sportType as string;
    let map = bestBySport.get(sportKey);
    if (!map) {
      map = new Map();
      bestBySport.set(sportKey, map);
    }

    const currentVals: Partial<Record<PRType, number>> = {};
    for (const [k, v] of map.entries()) currentVals[k] = v.value;

    const splits = Array.isArray(act.splits)
      ? (act.splits as Array<{ km: number; timeSec: number; paceSec?: number }>)
      : [];
    const avgPaceSec =
      act.avgPaceSec && act.avgPaceSec > 0
        ? Math.round(act.avgPaceSec)
        : act.distanceKm > 0 && act.durationSec > 0
          ? Math.round(act.durationSec / act.distanceKm)
          : 0;

    const detected = detectPersonalRecords(
      {
        distanceKm: act.distanceKm,
        durationSec: act.durationSec,
        avgPaceSec,
        splits,
        sportType: act.sportType as SportActivityType,
      },
      currentVals
    );

    for (const pr of detected) {
      map.set(pr.type, {
        value: pr.value,
        activityId: act.id,
        achievedAt: act.startTime,
      });
    }
  }

  let upserted = 0;
  let deleted = 0;

  if (!options.dryRun) {
    for (const [sportKey, map] of bestBySport.entries()) {
      for (const [type, best] of map.entries()) {
        await db.personalRecord.upsert({
          where: {
            userId_sportType_type: {
              userId,
              sportType: sportKey as any,
              type: type as any,
            },
          },
          update: {
            value: best.value,
            activityId: best.activityId,
            achievedAt: best.achievedAt,
          },
          create: {
            userId,
            sportType: sportKey as any,
            type: type as any,
            value: best.value,
            activityId: best.activityId,
            achievedAt: best.achievedAt,
          },
        });
        upserted += 1;
      }
    }

    for (const existing of existingPRs) {
      const sportMap = bestBySport.get(existing.sportType as string);
      if (!sportMap || !sportMap.has(existing.type as PRType)) {
        await db.personalRecord.delete({ where: { id: existing.id } });
        deleted += 1;
      }
    }
  } else {
    for (const map of bestBySport.values()) upserted += map.size;
    for (const existing of existingPRs) {
      const sportMap = bestBySport.get(existing.sportType as string);
      if (!sportMap || !sportMap.has(existing.type as PRType)) deleted += 1;
    }
  }

  return { upserted, deleted };
}
