import { AttendanceStatus, Prisma } from '@prisma/client';
import { prisma } from '../../prisma/client';
import {
  calculateActivityPoints,
  calculateSportLevel,
  normalizeSportScoringId,
  SPORT_LIST,
  SPORT_SCORING_CONFIG,
  SportLevel,
  SportScoringId,
} from '@sportup/shared';

const LEVEL_ORDER: Record<SportLevel, number> = {
  BEGINNER: 0,
  INTERMEDIATE: 1,
  ADVANCED: 2,
  ELITE: 3,
};

export class PointsService {
  /**
   * Resolves a canonical DB Sport record for a canonical SportScoringId.
   */
  private async getCanonicalSportRecord(
    canonicalSportId: SportScoringId,
    db: Prisma.TransactionClient | typeof prisma = prisma
  ) {
    let sportRecord = await db.sport.findFirst({
      where: { name: canonicalSportId },
    });
    if (!sportRecord) {
      const cfg = SPORT_SCORING_CONFIG[canonicalSportId];
      const uiCfg = SPORT_LIST.find((s) => s.id === canonicalSportId);
      sportRecord = await db.sport.create({
        data: {
          name: canonicalSportId,
          label: cfg.sportName,
          icon: uiCfg?.icon || 'walk',
          color: uiCfg?.color || '#FF6B35',
          trackingMode: uiCfg?.trackingMode || 'GPS',
        },
      });
    }
    return sportRecord;
  }

  /**
   * Resolves a query sportId (CUID or canonical name) to all matching DB sport IDs & canonical ID.
   */
  private async resolveSportFilter(sportIdQuery?: string): Promise<{
    canonicalId: SportScoringId | null;
    matchingSportIds: string[];
  }> {
    if (!sportIdQuery || sportIdQuery === 'all') {
      return { canonicalId: null, matchingSportIds: [] };
    }

    const allSports = await prisma.sport.findMany();
    const matched = allSports.find((s) => s.id === sportIdQuery || s.name === sportIdQuery);
    const canonicalId = normalizeSportScoringId(matched?.name || sportIdQuery);
    const matchingSportIds = allSports
      .filter((s) => normalizeSportScoringId(s.name) === canonicalId)
      .map((s) => s.id);

    return { canonicalId, matchingSportIds };
  }

  /**
   * Evaluates and records points for an activity session (live GPS run or manual track).
   * Idempotent: voids previous transactions for this activity before inserting new ones.
   */
  async recordActivityPoints(
    activityId: string,
    client?: Prisma.TransactionClient,
    options?: { notify?: boolean }
  ) {
    const db = client || prisma;
    const shouldNotify = options?.notify ?? true;

    const activity = await db.runSession.findUnique({
      where: { id: activityId },
      include: {
        sport: true,
        user: true,
        event: {
          include: {
            participants: true,
          },
        },
        personalRecords: true,
      },
    });

    if (!activity) {
      throw new Error(`Activity ${activityId} not found`);
    }

    const sportNameOrId = activity.sport?.name || activity.sportId || activity.sportType || 'running';
    const canonicalSportId = normalizeSportScoringId(sportNameOrId);
    const sportRecord = await this.getCanonicalSportRecord(canonicalSportId, db);

    // Measure previous level before re-scoring (for level-up notification)
    const beforeAgg = await db.pointsTransaction.aggregate({
      where: { userId: activity.userId, sportId: sportRecord.id, activityId: { not: activityId }, voidedAt: null },
      _sum: { points: true },
    });
    const beforePoints = Math.max(0, beforeAgg._sum.points || 0);
    const beforeLevel = calculateSportLevel(beforePoints, canonicalSportId).level;

    // Calculate activity day's points already earned to enforce daily caps
    const activityDate = new Date(activity.startTime);
    const startOfDay = new Date(activityDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(activityDate);
    endOfDay.setHours(23, 59, 59, 999);

    const todayAgg = await db.pointsTransaction.aggregate({
      where: {
        userId: activity.userId,
        sportId: sportRecord.id,
        activityId: { not: activityId },
        createdAt: { gte: startOfDay, lte: endOfDay },
        voidedAt: null,
      },
      _sum: { points: true },
    });

    const currentDayPointsAlreadyEarned = Math.max(0, todayAgg._sum.points || 0);

    // Context flags
    const isEventAttendee = Boolean(activity.eventId && activity.event);
    const isEventOrganizer = Boolean(activity.eventId && activity.event?.organizerId === activity.userId);
    const eventAttendeeCount = activity.event?.participants?.filter((p) => p.attendance === 'PRESENT').length
      ?? activity.event?.participants?.length
      ?? 0;
    const isPersonalRecord = activity.personalRecords.length > 0;

    // Check 7-day streak (distinct calendar days with sessions in the 7 days up to activityDate)
    const sevenDaysAgo = new Date(activityDate.getTime() - 7 * 24 * 3600_000);
    const recentSessions = await db.runSession.findMany({
      where: {
        userId: activity.userId,
        startTime: { gte: sevenDaysAgo, lte: activityDate },
        id: { not: activityId },
      },
      select: { startTime: true },
    });
    const distinctDayKeys = new Set(recentSessions.map((s) => s.startTime.toISOString().slice(0, 10)));
    distinctDayKeys.delete(activityDate.toISOString().slice(0, 10));
    const has7DayStreak = distinctDayKeys.size >= 6;

    const meta = (activity.metadata as Record<string, unknown> | null) || {};

    const scoring = calculateActivityPoints({
      sportId: canonicalSportId,
      distanceKm: activity.distanceKm,
      durationSec: activity.durationSec,
      elevationGainM: activity.elevationGainM,
      avgSpeedKmh: activity.avgSpeedKmh,
      maxSpeedKmh: activity.maxSpeedKmh,
      isGpsSpoofing: Boolean(meta.gpsSpoofing),
      metadata: meta,
      isEventAttendee,
      isEventOrganizer,
      eventAttendeeCount,
      isPersonalRecord,
      has7DayStreak,
      matchResult: (meta.result as any) || undefined,
      isGroupClass: Boolean(meta.isGroupClass),
      currentDayPointsAlreadyEarned,
    });

    // Void prior transactions for this activity
    await db.pointsTransaction.updateMany({
      where: { activityId, voidedAt: null },
      data: { voidedAt: new Date() },
    });

    // Avoid double-counting EVENT_ATTENDANCE or ORGANIZER_LARGE_EVENT for the same event
    if (activity.eventId) {
      await db.pointsTransaction.updateMany({
        where: {
          userId: activity.userId,
          eventId: activity.eventId,
          ruleKey: { in: ['EVENT_ATTENDANCE', 'ORGANIZER_LARGE_EVENT'] },
          voidedAt: null,
        },
        data: { voidedAt: new Date() },
      });
    }

    if (scoring.isFlaggedCheating) {
      await this.syncUserGlobalRankScore(activity.userId, db);
      return {
        scoring,
        transactions: [],
        message: scoring.cheatReason || 'Activity flagged for anti-cheat verification.',
      };
    }

    const createdTransactions = [];
    for (const item of scoring.lineItems) {
      if (item.points === 0) continue;
      const txRecord = await db.pointsTransaction.create({
        data: {
          userId: activity.userId,
          sportId: sportRecord.id,
          activityId: activity.id,
          eventId: activity.eventId || undefined,
          ruleKey: item.ruleKey,
          points: item.points,
          quantity: item.quantity,
          unitValue: item.unitValue,
          label: item.label,
        },
      });
      createdTransactions.push(txRecord);
    }

    await this.syncUserGlobalRankScore(activity.userId, db);

    const afterPoints = beforePoints + scoring.totalPoints;
    const afterLevel = calculateSportLevel(afterPoints, canonicalSportId).level;

    if (shouldNotify && scoring.totalPoints > 0) {
      await db.notification.create({
        data: {
          userId: activity.userId,
          type: 'POINTS_EARNED',
          title: `+${scoring.totalPoints} ${sportRecord.label} Points Earned! ⚡`,
          body: `You earned ${scoring.totalPoints} pts for "${activity.title}". Tap to view breakdown.`,
          data: {
            activityId: activity.id,
            sportId: sportRecord.id,
            points: scoring.totalPoints,
            screen: 'activity_points',
          },
        },
      });

      if (LEVEL_ORDER[afterLevel] > LEVEL_ORDER[beforeLevel]) {
        await db.notification.create({
          data: {
            userId: activity.userId,
            type: 'RANK_UP',
            title: `${sportRecord.label} Level Up: ${afterLevel}! 🏆`,
            body: `You reached ${afterLevel} in ${sportRecord.label} with ${afterPoints} pts!`,
            data: {
              activityId: activity.id,
              sportId: sportRecord.id,
              level: afterLevel,
              points: afterPoints,
              screen: 'points',
            },
          },
        });
      }
    }

    return {
      scoring,
      transactions: createdTransactions,
      message: `Awarded ${scoring.totalPoints} points!`,
    };
  }

  /**
   * Voids points for an activity (e.g. when deleted or invalidated).
   */
  async voidActivityPoints(activityId: string, client?: Prisma.TransactionClient) {
    const db = client || prisma;
    const txs = await db.pointsTransaction.findMany({
      where: { activityId, voidedAt: null },
    });

    if (txs.length === 0) return;

    await db.pointsTransaction.updateMany({
      where: { activityId, voidedAt: null },
      data: { voidedAt: new Date() },
    });

    const userId = txs[0].userId;
    await this.syncUserGlobalRankScore(userId, db);
  }

  /**
   * Records or voids attendance points (+20) for an event participant, and
   * checks/awards organizer large-event bonus (+30 when 3+ participants present).
   */
  async recordEventAttendancePoints(
    params: {
      userId: string;
      eventId: string;
      attendance?: AttendanceStatus;
      notify?: boolean;
    },
    client?: Prisma.TransactionClient
  ): Promise<{ pointsAwarded: number }> {
    const db = client || prisma;
    const { userId, eventId, attendance = 'PRESENT', notify = true } = params;

    const event = await db.event.findUnique({
      where: { id: eventId },
      include: { sport: true, participants: true },
    });

    if (!event) return { pointsAwarded: 0 };

    const canonicalSportId = normalizeSportScoringId(event.sport?.name || 'running');
    const sportRecord = await this.getCanonicalSportRecord(canonicalSportId, db);

    // Check previous points for level-up comparison
    const beforeAgg = await db.pointsTransaction.aggregate({
      where: { userId, sportId: sportRecord.id, voidedAt: null },
      _sum: { points: true },
    });
    const beforePoints = Math.max(0, beforeAgg._sum.points || 0);
    const beforeLevel = calculateSportLevel(beforePoints, canonicalSportId).level;

    // Void previous attendance points for this event + user (without an attached activity)
    await db.pointsTransaction.updateMany({
      where: {
        userId,
        eventId,
        ruleKey: 'EVENT_ATTENDANCE',
        voidedAt: null,
      },
      data: { voidedAt: new Date() },
    });

    let awarded = 0;
    if (attendance === 'PRESENT') {
      awarded = 20;
      await db.pointsTransaction.create({
        data: {
          userId,
          sportId: sportRecord.id,
          eventId,
          ruleKey: 'EVENT_ATTENDANCE',
          points: 20,
          quantity: 1,
          unitValue: 20,
          label: `Event Attendance · ${event.title}`,
        },
      });
    }

    await this.syncUserGlobalRankScore(userId, db);

    // Check level promotion
    if (notify && awarded > 0) {
      const afterPoints = beforePoints + awarded;
      const afterLevel = calculateSportLevel(afterPoints, canonicalSportId).level;
      if (LEVEL_ORDER[afterLevel] > LEVEL_ORDER[beforeLevel]) {
        await db.notification.create({
          data: {
            userId,
            type: 'RANK_UP',
            title: `${sportRecord.label} Level Up: ${afterLevel}! 🏆`,
            body: `You reached ${afterLevel} in ${sportRecord.label} with ${afterPoints} pts!`,
            data: { eventId, sportId: sportRecord.id, level: afterLevel, points: afterPoints, screen: 'points' },
          },
        });
      }
    }

    // Also evaluate organizer bonus (+30 pts when 3+ participants are PRESENT)
    const presentCount = await db.eventParticipant.count({
      where: { eventId, attendance: 'PRESENT' },
    });

    const existingOrgBonus = await db.pointsTransaction.findFirst({
      where: {
        userId: event.organizerId,
        eventId,
        ruleKey: 'ORGANIZER_LARGE_EVENT',
        voidedAt: null,
      },
    });

    if (presentCount >= 3 && !existingOrgBonus) {
      await db.pointsTransaction.create({
        data: {
          userId: event.organizerId,
          sportId: sportRecord.id,
          eventId,
          ruleKey: 'ORGANIZER_LARGE_EVENT',
          points: 30,
          quantity: 1,
          unitValue: 30,
          label: `Organized Event (3+ attendees) · ${event.title}`,
        },
      });
      await this.syncUserGlobalRankScore(event.organizerId, db);
      if (notify) {
        await db.notification.create({
          data: {
            userId: event.organizerId,
            type: 'POINTS_EARNED',
            title: `+30 Organizer Bonus Earned! 🎉`,
            body: `Your event "${event.title}" reached 3+ attendees — +30 ${sportRecord.label} points!`,
            data: { eventId, sportId: sportRecord.id, points: 30, screen: 'points' },
          },
        });
      }
    } else if (presentCount < 3 && existingOrgBonus) {
      await db.pointsTransaction.updateMany({
        where: { userId: event.organizerId, eventId, ruleKey: 'ORGANIZER_LARGE_EVENT', voidedAt: null },
        data: { voidedAt: new Date() },
      });
      await this.syncUserGlobalRankScore(event.organizerId, db);
    }

    return { pointsAwarded: awarded };
  }

  /**
   * Synchronizes user's global rankScore from all active PointsTransactions
   */
  async syncUserGlobalRankScore(userId: string, client?: Prisma.TransactionClient) {
    const db = client || prisma;
    const totalAgg = await db.pointsTransaction.aggregate({
      where: { userId, voidedAt: null },
      _sum: { points: true },
    });
    const rankScore = Math.max(0, totalAgg._sum.points || 0);

    await db.user.update({
      where: { id: userId },
      data: { rankScore },
    });

    return rankScore;
  }

  /**
   * Retrieves points summary per canonical sport (or details for one selected sport).
   */
  async getUserPointsSummary(userId: string, sportIdQuery?: string) {
    const allSports = await prisma.sport.findMany();
    const sportById = new Map(allSports.map((s) => [s.id, s]));

    // Group active points by DB sportId
    const groupAgg = await prisma.pointsTransaction.groupBy({
      by: ['sportId'],
      where: { userId, voidedAt: null },
      _sum: { points: true },
    });

    const pointsByCanonical = new Map<SportScoringId, number>();
    for (const g of groupAgg) {
      const dbSport = sportById.get(g.sportId);
      const canonical = normalizeSportScoringId(dbSport?.name || g.sportId);
      pointsByCanonical.set(canonical, (pointsByCanonical.get(canonical) || 0) + Math.max(0, g._sum.points || 0));
    }

    const perSport = SPORT_LIST.map((uiCfg) => {
      const canonicalId = uiCfg.id as SportScoringId;
      const dbSport = allSports.find((s) => s.name === canonicalId);
      const points = pointsByCanonical.get(canonicalId) || 0;
      const progress = calculateSportLevel(points, canonicalId);
      return {
        sportId: dbSport?.id || canonicalId,
        sportName: canonicalId,
        sportLabel: uiCfg.name,
        sportIcon: uiCfg.icon,
        sportColor: uiCfg.color,
        canonicalId,
        points,
        level: progress.level,
        nextLevel: progress.nextLevel,
        pointsToNextLevel: progress.pointsToNextLevel,
        progressPercent: progress.progressPercent,
        thresholds: progress.thresholds,
      };
    });

    const totalPoints = perSport.reduce((sum, s) => sum + s.points, 0);

    if (sportIdQuery) {
      const { canonicalId, matchingSportIds } = await this.resolveSportFilter(sportIdQuery);
      const match = perSport.find((s) => s.canonicalId === canonicalId);
      if (match) {
        const recentHistory = await prisma.pointsTransaction.findMany({
          where: {
            userId,
            sportId: matchingSportIds.length > 0 ? { in: matchingSportIds } : match.sportId,
            voidedAt: null,
          },
          include: {
            activity: { select: { id: true, title: true } },
            event: { select: { id: true, title: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 15,
        });

        return {
          totalPoints,
          selectedSport: match,
          sports: perSport,
          recentHistory,
        };
      }
    }

    return {
      totalPoints,
      sports: perSport,
    };
  }

  /**
   * Public athlete breakdown for Leaderboard member tap: shows points by sport + recent line items.
   */
  async getPublicUserPointsBreakdown(userId: string, viewerId?: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        username: true,
        avatar: true,
        city: true,
        region: true,
        settings: {
          select: { showOnLeaderboard: true, leaderboardAlias: true },
        },
      },
    });

    if (!user) return null;

    const isOwner = viewerId === userId;
    if (!isOwner && user.settings?.showOnLeaderboard === false) {
      return { isPrivate: true as const };
    }

    const summary = await this.getUserPointsSummary(userId);
    const history = await this.getPointsHistory(userId, { limit: 15, offset: 0 });
    const alias = !isOwner ? user.settings?.leaderboardAlias?.trim() : null;

    return {
      user: {
        id: user.id,
        name: alias || user.name,
        username: alias ? 'anonymous' : user.username,
        avatar: alias ? null : user.avatar,
        city: user.city,
        region: user.region,
      },
      totalPoints: summary.totalPoints,
      sports: summary.sports.filter((s) => s.points > 0),
      recentLineItems: history.transactions,
    };
  }

  /**
   * Paginated points history with line item labels and timestamps.
   */
  async getPointsHistory(userId: string, options: { sportId?: string; limit?: number; offset?: number }) {
    const limit = Math.min(Math.max(options.limit || 20, 1), 50);
    const offset = Math.max(options.offset || 0, 0);

    const where: Prisma.PointsTransactionWhereInput = {
      userId,
      voidedAt: null,
    };

    if (options.sportId && options.sportId !== 'all') {
      const { matchingSportIds } = await this.resolveSportFilter(options.sportId);
      if (matchingSportIds.length > 0) {
        where.sportId = { in: matchingSportIds };
      }
    }

    const [transactions, total] = await Promise.all([
      prisma.pointsTransaction.findMany({
        where,
        include: {
          sport: { select: { id: true, name: true, label: true, icon: true, color: true } },
          activity: { select: { id: true, title: true, distanceKm: true, durationSec: true } },
          event: { select: { id: true, title: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.pointsTransaction.count({ where }),
    ]);

    return {
      transactions,
      meta: { total, limit, offset },
    };
  }

  /**
   * Retrieves exact points breakdown line items for an activity.
   */
  async getActivityPoints(activityId: string) {
    const transactions = await prisma.pointsTransaction.findMany({
      where: { activityId, voidedAt: null },
      include: {
        sport: { select: { id: true, name: true, label: true, icon: true, color: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const totalPoints = transactions.reduce((sum, t) => sum + t.points, 0);

    return {
      activityId,
      sport: transactions[0]?.sport || null,
      totalPoints,
      lineItems: transactions.map((t) => ({
        id: t.id,
        ruleKey: t.ruleKey,
        label: t.label,
        quantity: t.quantity,
        unitValue: t.unitValue,
        points: t.points,
        createdAt: t.createdAt,
      })),
    };
  }

  /**
   * Per-sport leaderboard filtered by sport, period, scope (global/city/club/following),
   * Near Me (±5 around myRank), cursor pagination, and leaderboard privacy settings.
   */
  async getLeaderboard(options: {
    sportId?: string;
    period?: 'week' | 'month' | 'all';
    scope?: 'global' | 'city' | 'friends' | 'following' | 'club';
    city?: string;
    clubId?: string;
    nearMe?: boolean;
    cursor?: string;
    currentUserId?: string;
    limit?: number;
    offset?: number;
  }) {
    const limit = Math.min(Math.max(options.limit || 50, 1), 100);
    const offset = Math.max(options.offset || 0, 0);
    const period = options.period || 'all';
    const scope = options.scope || 'global';
    const nearMe = Boolean(options.nearMe);

    let startDate: Date | null = null;
    const now = new Date();

    if (period === 'week') {
      startDate = new Date(now.getTime() - 7 * 24 * 3600_000);
    } else if (period === 'month') {
      startDate = new Date(now.getTime() - 30 * 24 * 3600_000);
    }

    const { canonicalId, matchingSportIds } = await this.resolveSportFilter(options.sportId);

    // Resolve scope filter
    let resolvedCity: string | null = options.city?.trim() || null;
    let allowedUserIds: string[] | null = null;

    if ((scope === 'friends' || scope === 'following') && options.currentUserId) {
      const follows = await prisma.follow.findMany({
        where: { followerId: options.currentUserId },
        select: { followingId: true },
      });
      allowedUserIds = [options.currentUserId, ...follows.map((f) => f.followingId)];
    } else if (scope === 'club' && options.clubId) {
      const members = await prisma.clubMember.findMany({
        where: { clubId: options.clubId, status: 'ACTIVE' },
        select: { userId: true },
      });
      allowedUserIds = members.map((m) => m.userId);
    } else if (scope === 'city') {
      if (!resolvedCity && options.currentUserId) {
        const viewer = await prisma.user.findUnique({
          where: { id: options.currentUserId },
          select: { city: true },
        });
        resolvedCity = viewer?.city?.trim() || null;
      }
      if (resolvedCity) {
        const cityUsers = await prisma.user.findMany({
          where: { isActive: true, city: { equals: resolvedCity, mode: 'insensitive' } },
          select: { id: true },
        });
        allowedUserIds = cityUsers.map((u) => u.id);
      } else {
        allowedUserIds = [];
      }
    }

    const txWhere: Prisma.PointsTransactionWhereInput = {
      voidedAt: null,
      ...(startDate ? { createdAt: { gte: startDate } } : {}),
      ...(matchingSportIds.length > 0 ? { sportId: { in: matchingSportIds } } : {}),
      ...(allowedUserIds !== null ? { userId: { in: allowedUserIds } } : {}),
    };

    const userPointsGroup = await prisma.pointsTransaction.groupBy({
      by: ['userId'],
      where: txWhere,
      _sum: { points: true },
      orderBy: [{ _sum: { points: 'desc' } }, { userId: 'asc' }],
    });

    const allRankedIds = userPointsGroup.map((g) => g.userId);
    const userRecords = allRankedIds.length
      ? await prisma.user.findMany({
          where: { id: { in: allRankedIds }, isActive: true },
          select: {
            id: true,
            name: true,
            username: true,
            avatar: true,
            city: true,
            region: true,
            runningLevel: true,
            settings: {
              select: { showOnLeaderboard: true, leaderboardAlias: true },
            },
          },
        })
      : [];

    const userMap = new Map(userRecords.map((u) => [u.id, u]));
    const levelSportKey = canonicalId || 'running';

    const visibleFull = userPointsGroup
      .filter((item) => {
        const u = userMap.get(item.userId);
        if (!u) return false;
        return u.settings?.showOnLeaderboard !== false;
      })
      .map((item, idx) => {
        const u = userMap.get(item.userId)!;
        const points = Math.max(0, item._sum.points || 0);
        const levelProgress = calculateSportLevel(points, levelSportKey);
        const alias = u.settings?.leaderboardAlias?.trim();
        const isAnonymous = Boolean(alias);

        return {
          rank: idx + 1,
          id: item.userId,
          name: alias || u.name || 'Athlete',
          username: isAnonymous ? 'anonymous' : u.username || 'user',
          avatar: isAnonymous ? null : u.avatar || null,
          city: u.city || null,
          region: u.region || null,
          points,
          level: levelProgress.level,
          progressPercent: levelProgress.progressPercent,
          isAnonymous,
        };
      });

    // Compute current user's pinned rank (always visible to self even when hidden)
    let myRank: any = null;
    if (options.currentUserId) {
      const meUser = await prisma.user.findUnique({
        where: { id: options.currentUserId },
        select: {
          id: true,
          name: true,
          username: true,
          avatar: true,
          city: true,
          region: true,
          settings: { select: { showOnLeaderboard: true, leaderboardAlias: true } },
        },
      });
      if (meUser) {
        const myGroup = userPointsGroup.find((g) => g.userId === options.currentUserId);
        const myPoints = myGroup ? Math.max(0, myGroup._sum.points || 0) : 0;
        const myVisibleIdx = visibleFull.findIndex((e) => e.id === options.currentUserId);
        let computedRank = visibleFull.length + 1;
        if (myVisibleIdx >= 0) {
          computedRank = visibleFull[myVisibleIdx].rank;
        } else if (myPoints > 0) {
          const betterVisibleCount = visibleFull.filter((e) => e.points > myPoints).length;
          computedRank = betterVisibleCount + 1;
        }
        const myLevelProgress = calculateSportLevel(myPoints, levelSportKey);
        myRank = {
          rank: computedRank,
          id: meUser.id,
          name: meUser.settings?.leaderboardAlias?.trim() || meUser.name,
          username: meUser.username,
          avatar: meUser.avatar,
          city: meUser.city,
          region: meUser.region,
          points: myPoints,
          level: myLevelProgress.level,
          progressPercent: myLevelProgress.progressPercent,
          isHidden: meUser.settings?.showOnLeaderboard === false,
          isAnonymous: Boolean(meUser.settings?.leaderboardAlias?.trim()),
        };
      }
    }

    let entries = visibleFull;
    let nextCursor: string | null = null;
    let hasMore = false;
    const totalCount = visibleFull.length;

    if (nearMe && options.currentUserId) {
      const myVisibleIdx = visibleFull.findIndex((e) => e.id === options.currentUserId);
      if (myVisibleIdx >= 0) {
        const start = Math.max(0, myVisibleIdx - 5);
        const end = Math.min(visibleFull.length, myVisibleIdx + 6);
        entries = visibleFull.slice(start, end);
      } else if (myRank) {
        // User has 0 points or is hidden: return top 11 or bottom 10 near myRank
        const approxStart = Math.max(0, Math.min(myRank.rank - 6, visibleFull.length - 10));
        entries = visibleFull.slice(approxStart, approxStart + 11);
      }
    } else {
      let startIdx = offset;
      if (options.cursor) {
        const cursorIdx = visibleFull.findIndex((e) => e.id === options.cursor);
        startIdx = cursorIdx >= 0 ? cursorIdx + 1 : 0;
      }
      entries = visibleFull.slice(startIdx, startIdx + limit);
      hasMore = startIdx + limit < visibleFull.length;
      nextCursor = hasMore && entries.length > 0 ? entries[entries.length - 1].id : null;
    }

    return {
      entries,
      myRank,
      meta: {
        total: totalCount,
        limit,
        offset,
        nextCursor,
        hasMore,
        nearMe,
        period,
        scope,
        city: resolvedCity,
        sportId: canonicalId || 'all',
      },
    };
  }
}

export const pointsService = new PointsService();
