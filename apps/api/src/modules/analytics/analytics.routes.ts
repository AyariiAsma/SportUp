import { FastifyInstance } from 'fastify';
import * as Sentry from '@sentry/node';
import { prisma } from '../../prisma/client';
import {
  analyticsDashboardQuerySchema,
  createGoalSchema,
  goalQuerySchema,
  weeklyRecapQuerySchema,
  telemetryEventSchema,
  calculateWeeklyTrainingLoad,
  formatPace,
  PRType,
  SportActivityType,
  PersonalRecordItem,
} from '@sportup/shared';
import { computeActivityStreaks, computeWeeklyRecap } from '../../lib/retentionHelpers';
import { canDispatchPushToUser, sendExpoPushBatch } from '../../lib/push';
import { getUserEntitlement, requirePremiumFeature } from '../../lib/entitlements';
import { requireFeature } from '../../lib/featureFlags';

function formatPRValue(type: PRType, val: number): string {
  switch (type) {
    case PRType.LONGEST_DISTANCE:
      return `${val.toFixed(2)} KM`;
    case PRType.FASTEST_PACE:
      return `${formatPace(val)} /km`;
    case PRType.BEST_1K:
    case PRType.BEST_5K:
    case PRType.BEST_10K:
    case PRType.HALF_MARATHON:
    case PRType.MARATHON: {
      const hours = Math.floor(val / 3600);
      const min = Math.floor((val % 3600) / 60);
      const sec = Math.floor(val % 60);
      if (hours > 0) {
        return `${hours}:${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
      }
      return `${min}:${sec.toString().padStart(2, '0')}`;
    }
    default:
      return `${val}`;
  }
}

export async function analyticsRoutes(app: FastifyInstance) {
  app.addHook('onRequest', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      reply.status(401).send({ success: false, message: 'Unauthorized' });
    }
  });

  // ─── 1. Athlete Performance Dashboard ────────────────────
  app.get('/dashboard', { preHandler: [requireFeature('analytics')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const query = analyticsDashboardQuerySchema.parse(request.query);
    const { period, sportType } = query;

    const now = new Date();
    let startDate = new Date();
    let dayCount = 7;

    if (period === 'week') {
      startDate.setDate(now.getDate() - 7);
      dayCount = 7;
    } else if (period === 'month') {
      startDate.setDate(now.getDate() - 30);
      dayCount = 30;
    } else {
      startDate.setFullYear(now.getFullYear() - 1);
      dayCount = 365;
    }

    const where: any = {
      userId,
      startTime: { gte: startDate, lte: now },
    };
    if (sportType) where.sportType = sportType;

    const activities = await prisma.runSession.findMany({
      where,
      orderBy: { startTime: 'asc' },
      select: {
        id: true,
        startTime: true,
        distanceKm: true,
        durationSec: true,
        movingDurationSec: true,
        avgPaceSec: true,
        elevationGainM: true,
        calories: true,
        sportType: true,
        route: true,
      },
    });

    // 1. Compute Totals
    let totalDistanceKm = 0;
    let totalDurationSec = 0;
    let totalElevationGainM = 0;
    let totalCalories = 0;
    const heatmapPoints: Array<{ lat: number; lng: number }> = [];

    for (const act of activities) {
      totalDistanceKm += act.distanceKm;
      totalDurationSec += act.durationSec;
      totalElevationGainM += act.elevationGainM;
      totalCalories += act.calories;

      if (Array.isArray(act.route)) {
        for (let i = 0; i < act.route.length; i += 5) {
          const pt = act.route[i] as any;
          if (pt?.latitude && pt?.longitude) {
            heatmapPoints.push({ lat: pt.latitude, lng: pt.longitude });
          }
        }
      }
    }

    // 2. Compute Training Load
    const trainingLoad = calculateWeeklyTrainingLoad(
      activities.map((a) => ({
        durationSec: a.durationSec,
        distanceKm: a.distanceKm,
      }))
    );

    // 3. Build Timeline Chart Bars
    const timelineMap = new Map<string, { distanceKm: number; durationSec: number; elevationGainM: number }>();
    for (let i = 0; i < (period === 'year' ? 12 : dayCount); i++) {
      const d = new Date(startDate);
      if (period === 'year') {
        d.setMonth(startDate.getMonth() + i);
        const key = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
        timelineMap.set(key, { distanceKm: 0, durationSec: 0, elevationGainM: 0 });
      } else {
        d.setDate(startDate.getDate() + i);
        const key = d.toISOString().split('T')[0];
        timelineMap.set(key, { distanceKm: 0, durationSec: 0, elevationGainM: 0 });
      }
    }

    for (const act of activities) {
      const dateKey =
        period === 'year'
          ? `${act.startTime.getFullYear()}-${(act.startTime.getMonth() + 1).toString().padStart(2, '0')}`
          : act.startTime.toISOString().split('T')[0];

      const entry = timelineMap.get(dateKey);
      if (entry) {
        entry.distanceKm += act.distanceKm;
        entry.durationSec += act.durationSec;
        entry.elevationGainM += act.elevationGainM;
      }
    }

    const timeline = Array.from(timelineMap.entries()).map(([date, stats]) => ({
      date,
      distanceKm: parseFloat(stats.distanceKm.toFixed(2)),
      durationMin: Math.round(stats.durationSec / 60),
      elevationGainM: Math.round(stats.elevationGainM),
    }));

    const entitlement = await getUserEntitlement(prisma, userId);

    return reply.status(200).send({
      success: true,
      data: {
        period,
        isPremium: entitlement.isPremium,
        heatmapLocked: !entitlement.isPremium && heatmapPoints.length > 0,
        summary: {
          totalDistanceKm: parseFloat(totalDistanceKm.toFixed(2)),
          totalDurationSec,
          totalElevationGainM: Math.round(totalElevationGainM),
          totalCalories,
          totalWorkouts: activities.length,
          avgPaceSec: totalDistanceKm > 0 ? Math.round(totalDurationSec / totalDistanceKm) : 0,
        },
        trainingLoad,
        timeline,
        heatmapPoints: entitlement.isPremium ? heatmapPoints.slice(0, 2000) : heatmapPoints.slice(0, 15),
      },
    });
  });

  // ─── 1b. Optional Premium Analytics (ACWR Training Load & Full Heatmap) ──
  app.get('/premium-insights', { preHandler: [requireFeature('premium')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    if (!(await requirePremiumFeature(prisma, userId, 'advanced_analytics', reply))) {
      return;
    }

    const query = analyticsDashboardQuerySchema.parse(request.query);
    const now = new Date();
    const days28Ago = new Date(now.getTime() - 28 * 86_400_000);
    const days7Ago = new Date(now.getTime() - 7 * 86_400_000);

    const where: any = { userId, status: 'COMPLETED' };
    if (query.sportType) where.sportType = query.sportType;

    const allActivities = await prisma.runSession.findMany({
      where,
      orderBy: { startTime: 'desc' },
      take: 250,
      select: {
        startTime: true,
        distanceKm: true,
        durationSec: true,
        avgPaceSec: true,
        elevationGainM: true,
        route: true,
      },
    });

    const acuteActivities = allActivities.filter((a) => a.startTime >= days7Ago);
    const chronicActivities = allActivities.filter((a) => a.startTime >= days28Ago);

    const acuteLoad = calculateWeeklyTrainingLoad(
      acuteActivities.map((a) => ({ durationSec: a.durationSec, distanceKm: a.distanceKm }))
    ).score;
    const chronicTotal = calculateWeeklyTrainingLoad(
      chronicActivities.map((a) => ({ durationSec: a.durationSec, distanceKm: a.distanceKm }))
    ).score;
    const chronicWeeklyAvg = chronicTotal > 0 ? parseFloat((chronicTotal / 4).toFixed(1)) : 0;
    const acwrRatio =
      chronicWeeklyAvg > 0 ? parseFloat((acuteLoad / chronicWeeklyAvg).toFixed(2)) : acuteLoad > 0 ? 1.2 : 0;

    const acwrZone =
      acwrRatio === 0
        ? 'IDLE'
        : acwrRatio < 0.8
          ? 'DETRAINING'
          : acwrRatio <= 1.3
            ? 'SWEET_SPOT'
            : 'HIGH_STRAIN';

    const heatmapPoints: Array<{ lat: number; lng: number }> = [];
    for (const act of allActivities) {
      if (Array.isArray(act.route)) {
        for (let i = 0; i < act.route.length; i++) {
          if (i !== 0 && i !== act.route.length - 1 && i % 4 !== 0) continue;
          const pt = act.route[i] as any;
          if (pt?.latitude != null && pt?.longitude != null) {
            heatmapPoints.push({ lat: pt.latitude, lng: pt.longitude });
            if (heatmapPoints.length >= 3000) break;
          }
        }
      }
      if (heatmapPoints.length >= 3000) break;
    }

    return reply.status(200).send({
      success: true,
      data: {
        acuteLoad,
        chronicWeeklyAvg,
        acwrRatio,
        acwrZone,
        analyzedActivities: allActivities.length,
        heatmapPoints,
      },
    });
  });

  // ─── 2. Personal Records ─────────────────────────────────
  app.get('/personal-records', { preHandler: [requireFeature('goals')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };

    const prs = await prisma.personalRecord.findMany({
      where: { userId },
      include: {
        activity: {
          select: { id: true, title: true, startTime: true },
        },
      },
      orderBy: { achievedAt: 'desc' },
    });

    const formatted: PersonalRecordItem[] = prs.map((pr) => ({
      id: pr.id,
      type: pr.type as PRType,
      sportType: pr.sportType as SportActivityType,
      value: pr.value,
      formattedValue: formatPRValue(pr.type as PRType, pr.value),
      activityId: pr.activityId,
      activityTitle: pr.activity.title,
      achievedAt: pr.achievedAt.toISOString(),
    }));

    return reply.status(200).send({
      success: true,
      data: formatted,
    });
  });

  // ─── 3. Athlete Goals Management & Streaks ─────────────────
  app.get('/goals', { preHandler: [requireFeature('goals')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const query = goalQuerySchema.parse(request.query);

    const goalWhere: any = { userId };
    if (query.sportType) goalWhere.sportType = query.sportType;

    const [goals, streaks] = await Promise.all([
      prisma.athleteGoal.findMany({
        where: goalWhere,
        orderBy: { startDate: 'desc' },
      }),
      computeActivityStreaks(prisma, userId, query.sportType),
    ]);

    // Refresh current values from completed activities
    const updatedGoals = await Promise.all(
      goals.map(async (goal) => {
        const activities = await prisma.runSession.findMany({
          where: {
            userId,
            status: 'COMPLETED',
            sportType: goal.sportType,
            startTime: { gte: goal.startDate, lte: goal.endDate },
          },
          select: { distanceKm: true, durationSec: true },
        });

        let currentVal = 0;
        if (goal.targetType === 'DISTANCE_KM') {
          currentVal = activities.reduce((sum, a) => sum + a.distanceKm, 0);
        } else if (goal.targetType === 'DURATION_MIN') {
          currentVal = activities.reduce((sum, a) => sum + a.durationSec / 60, 0);
        } else {
          currentVal = activities.length;
        }

        const isCompleted = currentVal >= goal.targetValue;
        return {
          ...goal,
          currentValue: parseFloat(currentVal.toFixed(1)),
          progressPercentage: Math.min(100, Math.round((currentVal / goal.targetValue) * 100)),
          isCompleted,
        };
      })
    );

    return reply.status(200).send({ success: true, data: updatedGoals, streaks });
  });

  app.post('/goals', { preHandler: [requireFeature('goals')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = createGoalSchema.parse(request.body);

    const goal = await prisma.athleteGoal.create({
      data: {
        userId,
        sportType: body.sportType as any,
        period: body.period as any,
        targetType: body.targetType as any,
        targetValue: body.targetValue,
        startDate: new Date(body.startDate),
        endDate: new Date(body.endDate),
      },
    });

    return reply.status(201).send({ success: true, data: goal });
  });

  app.delete<{ Params: { id: string } }>('/goals/:id', { preHandler: [requireFeature('goals')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const { id } = request.params;

    const deleted = await prisma.athleteGoal.deleteMany({
      where: { id, userId },
    });

    if (deleted.count === 0) {
      return reply.status(404).send({ success: false, message: 'Goal not found' });
    }

    return reply.status(200).send({ success: true });
  });

  // ─── 3b. Activity Streaks & Weekly Recap ─────────────────
  app.get('/streaks', { preHandler: [requireFeature('goals')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const query = goalQuerySchema.parse(request.query);
    const streaks = await computeActivityStreaks(prisma, userId, query.sportType);
    return reply.status(200).send({ success: true, data: streaks });
  });

  app.get('/weekly-recap', { preHandler: [requireFeature('weeklyRecap')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const query = weeklyRecapQuerySchema.parse(request.query);
    const recap = await computeWeeklyRecap(prisma, userId, query.sportType);
    return reply.status(200).send({ success: true, data: recap });
  });

  app.post('/weekly-recap/dispatch', { preHandler: [requireFeature('weeklyRecap')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const recap = await computeWeeklyRecap(prisma, userId);

    const settings = await prisma.userSettings.findUnique({ where: { userId } });
    if (settings && settings.notifyWeeklyRecap === false) {
      return reply.status(200).send({
        success: true,
        dispatched: false,
        reason: 'Weekly recap disabled by user settings',
        data: recap,
      });
    }

    const title = 'Your Weekly Recap 📊';
    await prisma.notification.create({
      data: {
        userId,
        type: 'POINTS_EARNED',
        title,
        body: recap.headline,
        data: { kind: 'WEEKLY_RECAP', weekEnd: recap.weekEnd, pointsEarned: recap.pointsEarned },
      },
    });

    const pushPerm = await canDispatchPushToUser(prisma, userId, 'notifyWeeklyRecap');
    let pushSent = false;
    if (pushPerm.allowed && pushPerm.expoPushToken) {
      await sendExpoPushBatch([
        {
          to: pushPerm.expoPushToken,
          title,
          body: recap.headline,
          data: { kind: 'WEEKLY_RECAP' },
          sound: 'default',
        },
      ]);
      pushSent = true;
    }

    return reply.status(200).send({
      success: true,
      dispatched: true,
      pushSent,
      data: recap,
    });
  });

  // ─── 3. Lightweight Product Telemetry Events ───────────
  app.post('/events', async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = telemetryEventSchema.parse(request.body);

    app.log.info(
      { telemetryEvent: body.name, userId, properties: body.properties ?? {} },
      'product_telemetry_event'
    );

    if (process.env.SENTRY_DSN) {
      Sentry.addBreadcrumb({
        category: 'telemetry',
        message: body.name,
        level: 'info',
        data: { userId, ...(body.properties ?? {}) },
      });
    }

    return reply.status(202).send({ success: true });
  });
}
