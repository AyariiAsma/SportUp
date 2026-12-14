import { PrismaClient } from '@prisma/client';
import { POST_CATEGORY_SPORTS } from '@sportup/shared';
import { ensureAllSportCommunitiesSeeded } from './sportCommunitySync';

export function sportSlugFromActivityType(sportType?: string | null): string {
  switch (sportType) {
    case 'RUN':
    case 'TRAIL_RUN':
    case 'WALK':
      return 'running';
    case 'RIDE':
      return 'cycling';
    case 'HIKE':
      return 'hiking';
    default:
      return 'general';
  }
}

export async function ensureAllSportsSeeded(db: PrismaClient): Promise<void> {
  for (const cfg of POST_CATEGORY_SPORTS) {
    await db.sport.upsert({
      where: { name: cfg.id },
      update: {
        label: cfg.name,
        icon: cfg.icon,
        color: cfg.color,
        trackingMode: cfg.trackingMode,
        metadata: {
          metrics: cfg.metrics,
          eventExtraFields: cfg.eventExtraFields,
          partnerFields: cfg.partnerFields,
          filters: cfg.filters,
        } as any,
      },
      create: {
        name: cfg.id,
        label: cfg.name,
        icon: cfg.icon,
        color: cfg.color,
        trackingMode: cfg.trackingMode,
        metadata: {
          metrics: cfg.metrics,
          eventExtraFields: cfg.eventExtraFields,
          partnerFields: cfg.partnerFields,
          filters: cfg.filters,
        } as any,
      },
    });
  }
  await ensureAllSportCommunitiesSeeded(db);
}

/**
 * Resolves a sport by DB ID or canonical slug name (e.g., "running", "general").
 * Automatically ensures built-in sports exist if missing.
 */
export async function resolveSportByIdOrName(db: PrismaClient, idOrName: string) {
  const normalized = idOrName.trim().toLowerCase();
  if (!normalized) return null;

  let sport = await db.sport.findFirst({
    where: {
      OR: [{ id: idOrName.trim() }, { name: { equals: normalized, mode: 'insensitive' } }],
    },
  });

  if (!sport && POST_CATEGORY_SPORTS.some((s) => s.id === normalized)) {
    await ensureAllSportsSeeded(db);
    sport = await db.sport.findUnique({ where: { name: normalized } });
  }

  return sport;
}

/**
 * Backfills posts with NULL sportId using linked Event sport, linked RunSession sport/sportType,
 * or falling back to "General". Safe to run repeatedly.
 */
export async function backfillNullPostSports(db: PrismaClient): Promise<{
  updatedFromEvent: number;
  updatedFromActivity: number;
  updatedToGeneral: number;
}> {
  await ensureAllSportsSeeded(db);

  const generalSport = await db.sport.findUnique({ where: { name: 'general' } });
  if (!generalSport) {
    throw new Error('Failed to resolve or create "general" sport record');
  }

  const allSports = await db.sport.findMany({ select: { id: true, name: true } });
  const sportByName = new Map(allSports.map((s) => [s.name.toLowerCase(), s.id]));

  const nullPosts = await db.$queryRawUnsafe<
    Array<{
      id: string;
      eventId: string | null;
      runSessionId: string | null;
      eventSportId: string | null;
      runSportId: string | null;
      runSportType: string | null;
    }>
  >(`
    SELECT
      p.id,
      p."eventId",
      p."runSessionId",
      e."sportId" AS "eventSportId",
      r."sportId" AS "runSportId",
      r."sportType"::text AS "runSportType"
    FROM "posts" p
    LEFT JOIN "events" e ON p."eventId" = e."id"
    LEFT JOIN "run_sessions" r ON p."runSessionId" = r."id"
    WHERE p."sportId" IS NULL
  `);

  let updatedFromEvent = 0;
  let updatedFromActivity = 0;
  let updatedToGeneral = 0;

  for (const row of nullPosts) {
    let targetSportId: string | null = null;

    if (row.eventSportId) {
      targetSportId = row.eventSportId;
      updatedFromEvent++;
    } else if (row.runSportId) {
      targetSportId = row.runSportId;
      updatedFromActivity++;
    } else if (row.runSportType) {
      const mappedSlug = sportSlugFromActivityType(row.runSportType);
      targetSportId = sportByName.get(mappedSlug) || generalSport.id;
      if (mappedSlug === 'general') updatedToGeneral++;
      else updatedFromActivity++;
    } else {
      targetSportId = generalSport.id;
      updatedToGeneral++;
    }

    await db.$executeRawUnsafe(
      `UPDATE "posts" SET "sportId" = $1 WHERE "id" = $2 AND "sportId" IS NULL`,
      targetSportId,
      row.id
    );
  }

  return { updatedFromEvent, updatedFromActivity, updatedToGeneral };
}
