import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import {
  calculateActivityPoints,
  normalizeSportScoringId,
  SPORT_LIST,
  SPORT_SCORING_CONFIG,
  SportScoringId,
} from '@sportup/shared';

export interface UserRecalcSummary {
  userId: string;
  name: string;
  username: string;
  oldRankScore: number;
  newRankScore: number;
  delta: number;
  bySport: Record<string, number>;
}

export interface RecalculationReport {
  dryRun: boolean;
  usersTotal: number;
  usersChanged: number;
  activitiesProcessed: number;
  attendancesProcessed: number;
  organizerBonusesProcessed: number;
  transactionsCreated: number;
  changes: UserRecalcSummary[];
}

export async function recalculateAllPoints(options: {
  dryRun: boolean;
  client?: PrismaClient;
}): Promise<RecalculationReport> {
  const prisma = options.client ?? new PrismaClient();
  const shouldDisconnect = !options.client;

  try {
    const [users, allSports, activities, presentAttendances, events] = await Promise.all([
      prisma.user.findMany({
        select: { id: true, name: true, username: true, rankScore: true },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.sport.findMany(),
      prisma.runSession.findMany({
        include: {
          sport: true,
          event: { include: { participants: true } },
          personalRecords: true,
        },
        orderBy: { startTime: 'asc' },
      }),
      prisma.eventParticipant.findMany({
        where: { attendance: 'PRESENT' },
        include: { event: { include: { sport: true } } },
      }),
      prisma.event.findMany({
        include: {
          sport: true,
          participants: { where: { attendance: 'PRESENT' } },
        },
      }),
    ]);

    // Ensure canonical sport records exist when applying
    const canonicalSportRecordMap = new Map<SportScoringId, { id: string; label: string }>();
    for (const uiCfg of SPORT_LIST) {
      const canonicalId = uiCfg.id as SportScoringId;
      let existing = allSports.find((s) => s.name === canonicalId);
      if (!existing && !options.dryRun) {
        existing = await prisma.sport.create({
          data: {
            name: canonicalId,
            label: SPORT_SCORING_CONFIG[canonicalId].sportName,
            icon: uiCfg.icon,
            color: uiCfg.color,
            trackingMode: uiCfg.trackingMode,
          },
        });
      }
      if (existing) {
        canonicalSportRecordMap.set(canonicalId, { id: existing.id, label: existing.label });
      }
    }

    // Track planned transactions before persisting
    interface PlannedTx {
      userId: string;
      canonicalSportId: SportScoringId;
      sportDbId: string;
      activityId?: string;
      eventId?: string;
      ruleKey: string;
      points: number;
      quantity: number;
      unitValue: number;
      label: string;
      createdAt: Date;
    }

    const plannedTxs: PlannedTx[] = [];
    // Track daily cap per user+sport+dateKey
    const dailyEarnedMap = new Map<string, number>();
    // Track distinct activity dates per user for 7-day streaks
    const userSessionDatesMap = new Map<string, string[]>();
    // Track already-credited (userId, eventId) attendance & organizer bonuses
    const creditedAttendanceKeys = new Set<string>();
    const creditedOrganizerKeys = new Set<string>();

    for (const act of activities) {
      const sportNameOrId = act.sport?.name || act.sportId || act.sportType || 'running';
      const canonicalSportId = normalizeSportScoringId(sportNameOrId);
      const sportDbId = canonicalSportRecordMap.get(canonicalSportId)?.id || act.sportId || canonicalSportId;

      const dateKey = act.startTime.toISOString().slice(0, 10);
      const dayCapKey = `${act.userId}:${canonicalSportId}:${dateKey}`;
      const alreadyToday = dailyEarnedMap.get(dayCapKey) || 0;

      // Streak check using prior sessions in last 7 days
      const prevDates = userSessionDatesMap.get(act.userId) || [];
      const sevenDaysAgoStr = new Date(act.startTime.getTime() - 7 * 24 * 3600_000).toISOString().slice(0, 10);
      const distinctPriorDays = new Set(prevDates.filter((d) => d >= sevenDaysAgoStr && d < dateKey));
      const has7DayStreak = distinctPriorDays.size >= 6;
      prevDates.push(dateKey);
      userSessionDatesMap.set(act.userId, prevDates);

      const isEventAttendee = Boolean(act.eventId && act.event);
      const isEventOrganizer = Boolean(act.eventId && act.event?.organizerId === act.userId);
      const presentCount = act.event?.participants?.filter((p) => p.attendance === 'PRESENT').length ?? 0;

      const meta = (act.metadata as Record<string, unknown> | null) || {};
      const scoring = calculateActivityPoints({
        sportId: canonicalSportId,
        distanceKm: act.distanceKm,
        durationSec: act.durationSec,
        elevationGainM: act.elevationGainM,
        avgSpeedKmh: act.avgSpeedKmh,
        maxSpeedKmh: act.maxSpeedKmh,
        isGpsSpoofing: Boolean(meta.gpsSpoofing),
        metadata: meta,
        isEventAttendee,
        isEventOrganizer,
        eventAttendeeCount: presentCount,
        isPersonalRecord: act.personalRecords.length > 0,
        has7DayStreak,
        matchResult: (meta.result as any) || undefined,
        isGroupClass: Boolean(meta.isGroupClass),
        currentDayPointsAlreadyEarned: alreadyToday,
      });

      if (!scoring.isFlaggedCheating) {
        dailyEarnedMap.set(dayCapKey, alreadyToday + scoring.totalPoints);
        for (const item of scoring.lineItems) {
          if (item.points === 0) continue;
          if (item.ruleKey === 'EVENT_ATTENDANCE' && act.eventId) {
            creditedAttendanceKeys.add(`${act.userId}:${act.eventId}`);
          }
          if (item.ruleKey === 'ORGANIZER_LARGE_EVENT' && act.eventId) {
            creditedOrganizerKeys.add(`${act.userId}:${act.eventId}`);
          }
          plannedTxs.push({
            userId: act.userId,
            canonicalSportId,
            sportDbId,
            activityId: act.id,
            eventId: act.eventId || undefined,
            ruleKey: item.ruleKey,
            points: item.points,
            quantity: item.quantity,
            unitValue: item.unitValue,
            label: item.label,
            createdAt: act.startTime,
          });
        }
      }
    }

    // Add standalone confirmed event attendances not already awarded via activity
    let attendancesProcessed = 0;
    for (const part of presentAttendances) {
      const key = `${part.userId}:${part.eventId}`;
      if (creditedAttendanceKeys.has(key)) continue;
      creditedAttendanceKeys.add(key);

      const canonicalSportId = normalizeSportScoringId(part.event.sport?.name || 'running');
      const sportDbId = canonicalSportRecordMap.get(canonicalSportId)?.id || part.event.sportId;

      plannedTxs.push({
        userId: part.userId,
        canonicalSportId,
        sportDbId,
        eventId: part.eventId,
        ruleKey: 'EVENT_ATTENDANCE',
        points: 20,
        quantity: 1,
        unitValue: 20,
        label: `Event Attendance · ${part.event.title}`,
        createdAt: part.attendanceAt || part.joinedAt,
      });
      attendancesProcessed++;
    }

    // Add organizer 3+ attendees bonuses not already credited
    let organizerBonusesProcessed = 0;
    for (const ev of events) {
      if (ev.participants.length < 3) continue;
      const key = `${ev.organizerId}:${ev.id}`;
      if (creditedOrganizerKeys.has(key)) continue;
      creditedOrganizerKeys.add(key);

      const canonicalSportId = normalizeSportScoringId(ev.sport?.name || 'running');
      const sportDbId = canonicalSportRecordMap.get(canonicalSportId)?.id || ev.sportId;

      plannedTxs.push({
        userId: ev.organizerId,
        canonicalSportId,
        sportDbId,
        eventId: ev.id,
        ruleKey: 'ORGANIZER_LARGE_EVENT',
        points: 30,
        quantity: 1,
        unitValue: 30,
        label: `Organized Event (3+ attendees) · ${ev.title}`,
        createdAt: ev.startAt,
      });
      organizerBonusesProcessed++;
    }

    // Aggregate per user & sport
    const userTotals = new Map<string, { total: number; bySport: Record<string, number> }>();
    for (const tx of plannedTxs) {
      const entry = userTotals.get(tx.userId) || { total: 0, bySport: {} };
      entry.total += tx.points;
      entry.bySport[tx.canonicalSportId] = (entry.bySport[tx.canonicalSportId] || 0) + tx.points;
      userTotals.set(tx.userId, entry);
    }

    const changes: UserRecalcSummary[] = [];
    for (const u of users) {
      const calc = userTotals.get(u.id) || { total: 0, bySport: {} };
      const newScore = Math.max(0, calc.total);
      const delta = newScore - u.rankScore;
      if (delta !== 0 || Object.keys(calc.bySport).length > 0) {
        changes.push({
          userId: u.id,
          name: u.name,
          username: u.username,
          oldRankScore: u.rankScore,
          newRankScore: newScore,
          delta,
          bySport: calc.bySport,
        });
      }
    }

    const usersChanged = changes.filter((c) => c.delta !== 0).length;

    if (!options.dryRun) {
      await prisma.$transaction(async (tx) => {
        // Delete existing points ledger entries so recalculation is 100% idempotent
        await tx.pointsTransaction.deleteMany({});

        if (plannedTxs.length > 0) {
          await tx.pointsTransaction.createMany({
            data: plannedTxs.map((p) => ({
              userId: p.userId,
              sportId: p.sportDbId,
              activityId: p.activityId || null,
              eventId: p.eventId || null,
              ruleKey: p.ruleKey,
              points: p.points,
              quantity: p.quantity,
              unitValue: p.unitValue,
              label: p.label,
              createdAt: p.createdAt,
            })),
          });
        }

        // Sync every user's rankScore
        for (const u of users) {
          const calc = userTotals.get(u.id);
          const newScore = Math.max(0, calc?.total || 0);
          await tx.user.update({
            where: { id: u.id },
            data: { rankScore: newScore },
          });
        }

        // Update EventParticipant.pointsAwarded to reflect new +20 rule
        await tx.eventParticipant.updateMany({
          where: { attendance: 'PRESENT' },
          data: { pointsAwarded: 20 },
        });
        await tx.eventParticipant.updateMany({
          where: { attendance: { not: 'PRESENT' } },
          data: { pointsAwarded: 0 },
        });
      });
    }

    return {
      dryRun: options.dryRun,
      usersTotal: users.length,
      usersChanged,
      activitiesProcessed: activities.length,
      attendancesProcessed,
      organizerBonusesProcessed,
      transactionsCreated: plannedTxs.length,
      changes,
    };
  } finally {
    if (shouldDisconnect) {
      await prisma.$disconnect();
    }
  }
}

// CLI execution
if (require.main === module) {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const dryRun = !apply;

  console.log(`\n🔄 Running SportUp Points Recalculation [${dryRun ? 'DRY RUN' : 'APPLY MODE'}]\n`);
  recalculateAllPoints({ dryRun })
    .then((report) => {
      console.log(`Users scanned:           ${report.usersTotal}`);
      console.log(`Users score changed:     ${report.usersChanged}`);
      console.log(`Activities processed:    ${report.activitiesProcessed}`);
      console.log(`Attendances processed:   ${report.attendancesProcessed}`);
      console.log(`Organizer bonuses:       ${report.organizerBonusesProcessed}`);
      console.log(`Transactions generated:  ${report.transactionsCreated}\n`);

      if (report.changes.length === 0) {
        console.log('No user score changes detected.');
      } else {
        console.log('Per-user summary:');
        console.log('────────────────────────────────────────────────────────────────────────');
        for (const c of report.changes) {
          const sign = c.delta >= 0 ? `+${c.delta}` : `${c.delta}`;
          const sportParts = Object.entries(c.bySport)
            .map(([sp, pts]) => `${sp}:${pts}`)
            .join(', ');
          console.log(
            `• ${c.name} (@${c.username}): ${c.oldRankScore} -> ${c.newRankScore} (${sign}) [${sportParts || 'none'}]`
          );
        }
        console.log('────────────────────────────────────────────────────────────────────────\n');
      }

      if (dryRun) {
        console.log('ℹ️  Dry run complete. No database rows were modified. Pass --apply after approval to write changes.');
      } else {
        console.log('✅ Recalculation applied cleanly.');
      }
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Recalculation failed:', err);
      process.exit(1);
    });
}
