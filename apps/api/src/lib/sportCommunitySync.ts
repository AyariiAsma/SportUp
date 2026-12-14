import {
  ClubMemberStatus,
  ClubPrivacy,
  ClubRole,
  ClubType,
  Prisma,
  PrismaClient,
  Sport,
  SportActivityType,
} from '@prisma/client';
import { generateUniqueClubSlug } from './clubHelpers';

type DbClient = Prisma.TransactionClient | PrismaClient;

function mapSportSlugToActivityType(slug: string): SportActivityType {
  switch (slug.toLowerCase()) {
    case 'running':
      return SportActivityType.RUN;
    case 'trail_run':
      return SportActivityType.TRAIL_RUN;
    case 'cycling':
      return SportActivityType.RIDE;
    case 'hiking':
      return SportActivityType.HIKE;
    case 'swimming':
      return SportActivityType.SWIM;
    case 'football':
      return SportActivityType.FOOTBALL;
    case 'basketball':
      return SportActivityType.BASKETBALL;
    case 'tennis':
    case 'tennis_padel':
      return SportActivityType.TENNIS;
    case 'padel':
      return SportActivityType.PADEL;
    case 'yoga':
    case 'yoga_fitness':
      return SportActivityType.YOGA;
    default:
      return SportActivityType.OTHER;
  }
}

/**
 * Idempotently ensures the single official SPORT_COMMUNITY club exists for a sport.
 */
export async function ensureOfficialSportCommunity(
  db: DbClient,
  sport: Pick<Sport, 'id' | 'name' | 'label' | 'color'>
) {
  const existing = await db.club.findFirst({
    where: {
      sportId: sport.id,
      type: ClubType.SPORT_COMMUNITY,
    },
  });

  if (existing) {
    return existing;
  }

  const slug = await generateUniqueClubSlug(db, `${sport.label} Community`, `${sport.name}-community`);
  return db.club.create({
    data: {
      name: `${sport.label} Community`,
      slug,
      type: ClubType.SPORT_COMMUNITY,
      isOfficial: true,
      description: `Official SportUp ${sport.label} community — connect with athletes, share sessions, and join events.`,
      sportId: sport.id,
      sportType: mapSportSlugToActivityType(sport.name),
      privacy: ClubPrivacy.OPEN,
      isPrivate: false,
      memberCount: 0,
    },
  });
}

/**
 * Ensures every active sport in the registry has one official SPORT_COMMUNITY club.
 */
export async function ensureAllSportCommunitiesSeeded(db: DbClient): Promise<number> {
  const sports = await db.sport.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
  });

  let created = 0;
  for (const sport of sports) {
    const existing = await db.club.findFirst({
      where: { sportId: sport.id, type: ClubType.SPORT_COMMUNITY },
      select: { id: true },
    });
    if (!existing) {
      await ensureOfficialSportCommunity(db, sport);
      created += 1;
    }
  }
  return created;
}

/**
 * Resolves preferred sport IDs/slugs, saves User.preferredSports + UserPreferredSport without duplication,
 * and auto-joins the official SPORT_COMMUNITY for any newly selected sports (respecting user leaves/bans).
 */
export async function syncUserPreferredSportsAndCommunities(
  db: PrismaClient,
  userId: string,
  inputs: string[]
): Promise<string[]> {
  const trimmed = Array.from(new Set(inputs.map((s) => s.trim()).filter(Boolean)));
  const sports = trimmed.length
    ? await db.sport.findMany({
        where: {
          OR: [
            { id: { in: trimmed } },
            { name: { in: trimmed.map((s) => s.toLowerCase()), mode: 'insensitive' } },
          ],
        },
      })
    : [];

  const resolvedSportIds = sports.map((s) => s.id);
  const existingPrefs = await db.userPreferredSport.findMany({
    where: { userId },
    select: { sportId: true },
  });
  const previousSet = new Set(existingPrefs.map((p) => p.sportId));

  // First-time selection or newly added sports trigger auto-join
  const newlyAddedSports = sports.filter((s) => !previousSet.has(s.id));

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { preferredSports: resolvedSportIds },
    });

    await tx.userPreferredSport.deleteMany({ where: { userId } });
    if (resolvedSportIds.length > 0) {
      await tx.userPreferredSport.createMany({
        data: resolvedSportIds.map((sportId) => ({ userId, sportId })),
        skipDuplicates: true,
      });
    }

    for (const sport of newlyAddedSports) {
      const community = await ensureOfficialSportCommunity(tx, sport);
      const membership = await tx.clubMember.findUnique({
        where: { clubId_userId: { clubId: community.id, userId } },
      });

      if (!membership) {
        await tx.clubMember.create({
          data: {
            clubId: community.id,
            userId,
            role: ClubRole.MEMBER,
            status: ClubMemberStatus.ACTIVE,
          },
        });
        await tx.club.update({
          where: { id: community.id },
          data: { memberCount: { increment: 1 } },
        });
      }
    }
  });

  return resolvedSportIds;
}
