import { PrismaClient } from '@prisma/client';
import {
  BadgeProgressItem,
  SportActivityType,
  SportStreakItem,
  StreakSummary,
  WeeklyRecapData,
} from '@sportup/shared';

export interface BadgeDefinition {
  badgeKey: string;
  title: string;
  description: string;
  target: number;
  icon: string;
}

export const MILESTONE_BADGE_CATALOG: BadgeDefinition[] = [
  {
    badgeKey: 'FIRST_5K',
    title: 'First 5K',
    description: 'Complete your first 5 km activity.',
    target: 5,
    icon: 'medal-outline',
  },
  {
    badgeKey: 'TOTAL_100K',
    title: '100 km Club',
    description: 'Reach 100 km cumulative lifetime distance.',
    target: 100,
    icon: 'ribbon-outline',
  },
  {
    badgeKey: 'STREAK_7_DAYS',
    title: '7-Day Streak',
    description: 'Log completed activities on 7 consecutive days.',
    target: 7,
    icon: 'flame-outline',
  },
  {
    badgeKey: 'EARLY_BIRD',
    title: 'Early Bird',
    description: 'Start a completed workout between 04:00 and 07:30.',
    target: 1,
    icon: 'sunny-outline',
  },
];

function toUtcDayKey(date: Date, offsetMin = 0): string {
  const shifted = new Date(date.getTime() + offsetMin * 60_000);
  return shifted.toISOString().slice(0, 10);
}

function toIsoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function calculateConsecutiveDayStreaks(
  dayKeys: string[],
  todayKey: string,
  yesterdayKey: string
): { current: number; longest: number } {
  if (dayKeys.length === 0) return { current: 0, longest: 0 };
  const sorted = Array.from(new Set(dayKeys)).sort(); // ascending YYYY-MM-DD

  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = Date.parse(sorted[i - 1] + 'T00:00:00Z');
    const curr = Date.parse(sorted[i] + 'T00:00:00Z');
    const diffDays = Math.round((curr - prev) / 86_400_000);
    if (diffDays === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }

  const latest = sorted[sorted.length - 1];
  if (latest !== todayKey && latest !== yesterdayKey) {
    return { current: 0, longest };
  }

  // Count backwards from the end of sorted
  let current = 1;
  for (let i = sorted.length - 1; i > 0; i--) {
    const prev = Date.parse(sorted[i - 1] + 'T00:00:00Z');
    const curr = Date.parse(sorted[i] + 'T00:00:00Z');
    if (Math.round((curr - prev) / 86_400_000) === 1) {
      current += 1;
    } else {
      break;
    }
  }
  return { current, longest };
}

/**
 * Computes overall and per-sport activity streaks (day streak, longest streak, weekly streak, 5K runs).
 */
export async function computeActivityStreaks(
  prisma: PrismaClient,
  userId: string,
  filterSportType?: SportActivityType
): Promise<StreakSummary> {
  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { timezoneOffsetMin: true },
  });
  const offsetMin = settings?.timezoneOffsetMin ?? 0;

  const where: any = { userId, status: 'COMPLETED' };
  if (filterSportType) where.sportType = filterSportType;

  const sessions = await prisma.runSession.findMany({
    where,
    select: { startTime: true, sportType: true, distanceKm: true },
    orderBy: { startTime: 'asc' },
  });

  const now = new Date();
  const todayKey = toUtcDayKey(now, offsetMin);
  const yesterdayKey = toUtcDayKey(new Date(now.getTime() - 86_400_000), offsetMin);
  const weekAgoMs = now.getTime() - 7 * 86_400_000;

  const allDayKeys = sessions.map((s) => toUtcDayKey(s.startTime, offsetMin));
  const overallDay = calculateConsecutiveDayStreaks(allDayKeys, todayKey, yesterdayKey);

  // Distinct ISO weeks streak
  const weekKeys = Array.from(new Set(sessions.map((s) => toIsoWeekKey(s.startTime)))).sort();
  const thisWeekKey = toIsoWeekKey(now);
  const lastWeekKey = toIsoWeekKey(new Date(now.getTime() - 7 * 86_400_000));
  let currentWeekStreak = 0;
  if (weekKeys.length > 0 && (weekKeys[weekKeys.length - 1] === thisWeekKey || weekKeys[weekKeys.length - 1] === lastWeekKey)) {
    currentWeekStreak = 1;
    // Check adjacent ISO week sequence via Monday timestamps
    for (let i = weekKeys.length - 1; i > 0; i--) {
      if (weekKeys[i] === weekKeys[i - 1]) continue;
      const [y1, w1] = weekKeys[i - 1].split('-W').map(Number);
      const [y2, w2] = weekKeys[i].split('-W').map(Number);
      if ((y1 === y2 && w2 - w1 === 1) || (y2 === y1 + 1 && w2 === 1 && w1 >= 52)) {
        currentWeekStreak += 1;
      } else {
        break;
      }
    }
  }

  // Group per-sport streaks
  const bySport = new Map<SportActivityType, typeof sessions>();
  for (const s of sessions) {
    const st = s.sportType as SportActivityType;
    const arr = bySport.get(st) ?? [];
    arr.push(s);
    bySport.set(st, arr);
  }

  const perSport: SportStreakItem[] = Array.from(bySport.entries()).map(([sportType, items]) => {
    const days = items.map((i) => toUtcDayKey(i.startTime, offsetMin));
    const stats = calculateConsecutiveDayStreaks(days, todayKey, yesterdayKey);
    const activeWeekDays = new Set(
      items.filter((i) => i.startTime.getTime() >= weekAgoMs).map((i) => toUtcDayKey(i.startTime, offsetMin))
    ).size;
    const fiveKStreakCount = items.filter((i) => i.distanceKm >= 5).length;

    return {
      sportType,
      currentDayStreak: stats.current,
      longestDayStreak: stats.longest,
      activeDaysThisWeek: activeWeekDays,
      fiveKStreakCount,
    };
  });

  return {
    currentDayStreak: overallDay.current,
    longestDayStreak: overallDay.longest,
    currentWeekStreak,
    perSport,
  };
}

/**
 * Evaluates and idempotently awards milestone achievement badges after completing an activity.
 */
export async function evaluateMilestoneBadges(
  prisma: PrismaClient,
  userId: string,
  runSession: { id: string; distanceKm: number; startTime: Date }
): Promise<Array<{ badgeKey: string; title: string; description: string }>> {
  const [agg, streaks, settings, existingBadges] = await Promise.all([
    prisma.runSession.aggregate({
      where: { userId, status: 'COMPLETED' },
      _sum: { distanceKm: true },
    }),
    computeActivityStreaks(prisma, userId),
    prisma.userSettings.findUnique({ where: { userId }, select: { timezoneOffsetMin: true, notifyChallenges: true } }),
    prisma.userBadge.findMany({ where: { userId }, select: { badgeKey: true } }),
  ]);

  const existingKeys = new Set(existingBadges.map((b) => b.badgeKey));
  const totalDistanceKm = agg._sum.distanceKm ?? 0;
  const offsetMin = settings?.timezoneOffsetMin ?? 0;
  const localStart = new Date(runSession.startTime.getTime() + offsetMin * 60_000);
  const startMinutes = localStart.getUTCHours() * 60 + localStart.getUTCMinutes();
  const isEarlyBird = startMinutes >= 240 && startMinutes <= 450; // 04:00 to 07:30

  const unlocked: BadgeDefinition[] = [];
  if (!existingKeys.has('FIRST_5K') && runSession.distanceKm >= 5) {
    unlocked.push(MILESTONE_BADGE_CATALOG[0]);
  }
  if (!existingKeys.has('TOTAL_100K') && totalDistanceKm >= 100) {
    unlocked.push(MILESTONE_BADGE_CATALOG[1]);
  }
  if (!existingKeys.has('STREAK_7_DAYS') && (streaks.currentDayStreak >= 7 || streaks.longestDayStreak >= 7)) {
    unlocked.push(MILESTONE_BADGE_CATALOG[2]);
  }
  if (!existingKeys.has('EARLY_BIRD') && isEarlyBird) {
    unlocked.push(MILESTONE_BADGE_CATALOG[3]);
  }

  const newlyAwarded: Array<{ badgeKey: string; title: string; description: string }> = [];
  for (const badge of unlocked) {
    await prisma.userBadge.upsert({
      where: { userId_badgeKey: { userId, badgeKey: badge.badgeKey } },
      update: {},
      create: {
        userId,
        badgeKey: badge.badgeKey,
        title: badge.title,
        description: badge.description,
      },
    });
    newlyAwarded.push({
      badgeKey: badge.badgeKey,
      title: badge.title,
      description: badge.description,
    });

    await prisma.notification.create({
      data: {
        userId,
        type: 'BADGE_EARNED',
        title: `Badge Unlocked: ${badge.title}!`,
        body: badge.description,
        data: { badgeKey: badge.badgeKey, activityId: runSession.id },
      },
    });
  }

  return newlyAwarded;
}

/**
 * Returns all earned UserBadges + milestone badge progress + points ledger summary.
 */
export async function getUserBadgesAndProgress(
  prisma: PrismaClient,
  userId: string
): Promise<{
  badges: BadgeProgressItem[];
  pointsLedgerTotal: number;
  pointsThisWeek: number;
  pointsBreakdownByType: Array<{ type: string; points: number }>;
}> {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const [earnedRows, distanceAgg, streaks, ledgerRows, ledgerWeekAgg] = await Promise.all([
    prisma.userBadge.findMany({ where: { userId }, orderBy: { awardedAt: 'desc' } }),
    prisma.runSession.aggregate({
      where: { userId, status: 'COMPLETED' },
      _sum: { distanceKm: true },
      _max: { distanceKm: true },
    }),
    computeActivityStreaks(prisma, userId),
    prisma.pointsTransaction.groupBy({
      by: ['ruleKey'],
      where: { userId, voidedAt: null },
      _sum: { points: true },
    }),
    prisma.pointsTransaction.aggregate({
      where: { userId, voidedAt: null, createdAt: { gte: weekAgo } },
      _sum: { points: true },
    }),
  ]);

  const earnedMap = new Map(earnedRows.map((b) => [b.badgeKey, b]));
  const maxSingleDist = distanceAgg._max.distanceKm ?? 0;
  const totalDist = distanceAgg._sum.distanceKm ?? 0;
  const bestStreak = Math.max(streaks.currentDayStreak, streaks.longestDayStreak);

  const badges: BadgeProgressItem[] = MILESTONE_BADGE_CATALOG.map((def) => {
    const earned = earnedMap.get(def.badgeKey);
    let progress = earned ? def.target : 0;
    if (!earned) {
      if (def.badgeKey === 'FIRST_5K') progress = Math.min(maxSingleDist, def.target);
      else if (def.badgeKey === 'TOTAL_100K') progress = Math.min(totalDist, def.target);
      else if (def.badgeKey === 'STREAK_7_DAYS') progress = Math.min(bestStreak, def.target);
      else if (def.badgeKey === 'EARLY_BIRD') progress = 0;
    }

    return {
      badgeKey: def.badgeKey,
      title: def.title,
      description: def.description,
      earned: Boolean(earned),
      awardedAt: earned ? earned.awardedAt.toISOString() : null,
      progress: parseFloat(progress.toFixed(1)),
      target: def.target,
      progressPercentage: Math.min(100, Math.round((progress / def.target) * 100)),
      icon: def.icon,
    };
  });

  // Also include any custom challenge badges earned that aren't in the static catalog
  const catalogKeys = new Set(MILESTONE_BADGE_CATALOG.map((c) => c.badgeKey));
  for (const row of earnedRows) {
    if (!catalogKeys.has(row.badgeKey)) {
      badges.unshift({
        badgeKey: row.badgeKey,
        title: row.title,
        description: row.description,
        earned: true,
        awardedAt: row.awardedAt.toISOString(),
        progress: 1,
        target: 1,
        progressPercentage: 100,
        icon: 'trophy-outline',
      });
    }
  }

  const pointsBreakdownByType = ledgerRows.map((r) => ({
    type: r.ruleKey,
    points: r._sum?.points ?? 0,
  }));
  const pointsLedgerTotal = pointsBreakdownByType.reduce((sum, item) => sum + item.points, 0);

  return {
    badges,
    pointsLedgerTotal,
    pointsThisWeek: ledgerWeekAgg._sum.points ?? 0,
    pointsBreakdownByType,
  };
}

/**
 * Computes weekly recap summary card + club rank for a user.
 */
export async function computeWeeklyRecap(
  prisma: PrismaClient,
  userId: string,
  filterSportType?: SportActivityType
): Promise<WeeklyRecapData> {
  const now = new Date();
  const weekStart = new Date(now.getTime() - 7 * 86_400_000);
  const prevWeekStart = new Date(now.getTime() - 14 * 86_400_000);

  const sessionWhere: any = {
    userId,
    status: 'COMPLETED',
    startTime: { gte: weekStart, lte: now },
  };
  const prevWhere: any = {
    userId,
    status: 'COMPLETED',
    startTime: { gte: prevWeekStart, lt: weekStart },
  };
  if (filterSportType) {
    sessionWhere.sportType = filterSportType;
    prevWhere.sportType = filterSportType;
  }

  const [sessions, prevAgg, pointsAgg, memberships, streaks] = await Promise.all([
    prisma.runSession.findMany({
      where: sessionWhere,
      select: { distanceKm: true, durationSec: true, sportType: true },
    }),
    prisma.runSession.aggregate({
      where: prevWhere,
      _sum: { distanceKm: true },
    }),
    prisma.pointsTransaction.aggregate({
      where: { userId, voidedAt: null, createdAt: { gte: weekStart, lte: now } },
      _sum: { points: true },
    }),
    prisma.clubMember.findMany({
      where: { userId, status: 'ACTIVE' },
      include: { club: { select: { id: true, name: true, type: true } } },
    }),
    computeActivityStreaks(prisma, userId, filterSportType),
  ]);

  const distanceKm = parseFloat(sessions.reduce((s, a) => s + a.distanceKm, 0).toFixed(1));
  const previousWeekDistanceKm = parseFloat((prevAgg._sum.distanceKm ?? 0).toFixed(1));
  const durationSec = sessions.reduce((s, a) => s + a.durationSec, 0);
  const activitiesCount = sessions.length;
  const pointsEarned = pointsAgg._sum.points ?? 0;

  let deltaPercent: number | null = null;
  if (previousWeekDistanceKm > 0) {
    deltaPercent = Math.round(((distanceKm - previousWeekDistanceKm) / previousWeekDistanceKm) * 100);
  }

  // Primary sport this week
  const sportCounts = new Map<SportActivityType, number>();
  for (const s of sessions) {
    const st = s.sportType as SportActivityType;
    sportCounts.set(st, (sportCounts.get(st) ?? 0) + s.distanceKm);
  }
  const topSport =
    Array.from(sportCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // Find best rank across the user's clubs (prefer LOCAL_CLUB over official SPORT_COMMUNITY)
  let clubRank: number | null = null;
  let clubName: string | null = null;
  let clubId: string | null = null;

  const sortedClubs = [...memberships].sort((a, b) =>
    a.club.type === 'LOCAL_CLUB' && b.club.type !== 'LOCAL_CLUB' ? -1 : 1
  );

  for (const m of sortedClubs.slice(0, 3)) {
    const clubMemberIds = await prisma.clubMember.findMany({
      where: { clubId: m.clubId, status: 'ACTIVE' },
      select: { userId: true },
    });
    const memberIds = clubMemberIds.map((cm) => cm.userId);
    if (memberIds.length === 0) continue;

    const grouped = await prisma.pointsTransaction.groupBy({
      by: ['userId'],
      where: {
        userId: { in: memberIds },
        voidedAt: null,
        createdAt: { gte: weekStart, lte: now },
      },
      _sum: { points: true },
      orderBy: { _sum: { points: 'desc' } },
    });

    const idx = grouped.findIndex((g) => g.userId === userId);
    if (idx >= 0) {
      const rank = idx + 1;
      if (clubRank === null || rank < clubRank) {
        clubRank = rank;
        clubName = m.club.name;
        clubId = m.club.id;
      }
    } else if (!clubName) {
      clubName = m.club.name;
      clubId = m.club.id;
    }
  }

  const ordinal = (n: number) => {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    if (n % 10 === 1) return `${n}st`;
    if (n % 10 === 2) return `${n}nd`;
    if (n % 10 === 3) return `${n}rd`;
    return `${n}th`;
  };

  const parts = [`You logged ${distanceKm} km`];
  if (clubRank !== null && clubName) {
    parts.push(`${ordinal(clubRank)} in ${clubName}`);
  } else if (activitiesCount > 0) {
    parts.push(`${activitiesCount} activit${activitiesCount === 1 ? 'y' : 'ies'}`);
  }
  parts.push(`+${pointsEarned} pts`);

  return {
    weekStart: weekStart.toISOString(),
    weekEnd: now.toISOString(),
    distanceKm,
    previousWeekDistanceKm,
    deltaPercent,
    durationSec,
    activitiesCount,
    pointsEarned,
    clubRank,
    clubName,
    clubId,
    topSport,
    currentDayStreak: streaks.currentDayStreak,
    headline: parts.join(', '),
  };
}
