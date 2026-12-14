import { PrismaClient } from '@prisma/client';

/**
 * Idempotently seeds starter monthly/retention challenges for development and production.
 * Uses deterministic IDs so repeated startups/seeds never create duplicates.
 */
export async function ensureStarterChallengesSeeded(prisma: PrismaClient): Promise<number> {
  const now = new Date();
  const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const endDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59));

  const starterChallenges = [
    {
      id: 'challenge_starter_monthly_50k',
      title: 'Monthly 50K Explorer',
      description: 'Accumulate 50 km of distance this month across your activities.',
      badgeKey: 'CHALLENGE_MONTHLY_50K',
      type: 'MONTHLY_DISTANCE' as const,
      targetValue: 50,
      sportType: 'RUN' as const,
    },
    {
      id: 'challenge_starter_5k_streak',
      title: 'Weekly 5K Streak',
      description: 'Complete 3 separate 5K+ workouts to lock in your streak badge.',
      badgeKey: 'CHALLENGE_5K_STREAK',
      type: 'WEEKLY_STREAK' as const,
      targetValue: 3,
      sportType: 'RUN' as const,
    },
    {
      id: 'challenge_starter_elevation_1000m',
      title: '1,000m Climber',
      description: 'Climb a cumulative 1,000 meters of elevation gain this month.',
      badgeKey: 'CHALLENGE_ELEVATION_1000M',
      type: 'ELEVATION_GAIN' as const,
      targetValue: 1000,
      sportType: 'HIKE' as const,
    },
  ];

  let seeded = 0;
  for (const ch of starterChallenges) {
    const existing = await prisma.challenge.findUnique({ where: { id: ch.id } });
    if (!existing) {
      await prisma.challenge.create({
        data: {
          ...ch,
          startDate,
          endDate,
        },
      });
      seeded++;
    } else if (existing.endDate < now) {
      // Keep starter monthly challenges current without wiping historical participation
      await prisma.challenge.update({
        where: { id: ch.id },
        data: { startDate, endDate },
      });
    }
  }
  return seeded;
}
