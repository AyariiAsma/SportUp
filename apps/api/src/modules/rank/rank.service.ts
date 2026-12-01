import { AttendanceStatus, Difficulty, Prisma, RunningLevel } from '@prisma/client';
import { levelForScore, rankProgress } from '@sportup/shared';
import { prisma } from '../../prisma/client';
import { pointsService } from '../points/points.service';

export interface AttendanceChangeResult {
  attendance: AttendanceStatus;
  pointsAwarded: number;
  rankScore: number;
  runningLevel: RunningLevel;
  previousRunningLevel: RunningLevel;
}

/**
 * Apply an organizer's attendance decision for one participant and keep the
 * runner's per-sport ledger & global rank score in sync.
 */
export async function applyAttendanceDecision(params: {
  participantId: string;
  attendance: AttendanceStatus;
  event: { id: string; title: string; distanceKm: number | null; difficulty: Difficulty | null };
}): Promise<AttendanceChangeResult> {
  const { participantId, attendance, event } = params;

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const participant = await tx.eventParticipant.findUniqueOrThrow({
      where: { id: participantId },
      include: { user: { select: { id: true, rankScore: true, totalDistanceKm: true, runningLevel: true } } },
    });

    const distanceKm = attendance === 'PRESENT' ? (event.distanceKm ?? 0) : 0;
    const totalDistanceKm = Math.max(
      0,
      participant.user.totalDistanceKm - participant.distanceAwardedKm + distanceKm,
    );
    const previousRunningLevel = participant.user.runningLevel;

    await tx.eventParticipant.update({
      where: { id: participantId },
      data: {
        attendance,
        attendanceAt: attendance === 'PENDING' ? null : new Date(),
        distanceAwardedKm: distanceKm,
      },
    });

    const { pointsAwarded } = await pointsService.recordEventAttendancePoints(
      {
        userId: participant.userId,
        eventId: event.id,
        attendance,
        notify: true,
      },
      tx
    );

    await tx.eventParticipant.update({
      where: { id: participantId },
      data: { pointsAwarded },
    });

    const rankScore = await pointsService.syncUserGlobalRankScore(participant.userId, tx);
    const runningLevel = levelForScore(rankScore) as RunningLevel;

    await tx.user.update({
      where: { id: participant.userId },
      data: { rankScore, totalDistanceKm, runningLevel },
    });

    if (attendance === 'PRESENT') {
      await tx.notification.create({
        data: {
          userId: participant.userId,
          type: 'ATTENDANCE_CONFIRMED',
          title: 'Presence Confirmed ✅',
          body: `Your presence at "${event.title}" was confirmed — you earned +${pointsAwarded} points!`,
          data: { eventId: event.id, points: pointsAwarded, rankScore, screen: 'points' },
        },
      });
    }

    return { attendance, pointsAwarded, rankScore, runningLevel, previousRunningLevel };
  });
}

export function buildRank(score: number) {
  const progress = rankProgress(score);
  return { score, ...progress };
}
