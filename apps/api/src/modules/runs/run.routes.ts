import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import { enqueueFollowerNotifications } from '../../lib/jobs';
import { pointsService } from '../points/points.service';
import { evaluateMilestoneBadges } from '../../lib/retentionHelpers';
import { canDispatchPushToUser, sendExpoPushBatch } from '../../lib/push';
import { parseActivityUploadPayload } from '../../lib/zipImport';
import { getUserEntitlement } from '../../lib/entitlements';
import { isFeatureEnabledForUser, requireFeature } from '../../lib/featureFlags';
import { recomputePersonalRecordsForUser } from '../../lib/personalRecords';
import {
  canViewActivity,
  applyActivityRoutePrivacy,
} from '../../lib/privacyHelpers';
import {
  syncActivitySchema,
  updateActivitySchema,
  activityQuerySchema,
  importGpxSchema,
  importActivityFileSchema,
  exportToGpx,
  parseGpx,
  haversineDistance,
  calculateElevationGainLoss,
  calculateCalories,
  matchSegment,
  detectPersonalRecords,
  PRType,
  LocationPoint,
  ActivitySplit,
  SportActivityType,
  ParsedImportedActivity,
  FREE_HISTORY_WINDOW_DAYS,
} from '@sportup/shared';

export async function runRoutes(app: FastifyInstance) {
  // Authentication middleware
  app.addHook('onRequest', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      reply.status(401).send({ success: false, message: 'Unauthorized' });
    }
  });

  // ─── 1. Idempotent Activity Sync ────────────────────────
  app.post('/sync', async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = syncActivitySchema.parse(request.body);

    // Idempotency check: if clientSessionId was already uploaded, return existing without double-counting
    if (body.clientSessionId) {
      const existing = await prisma.runSession.findUnique({
        where: { clientSessionId: body.clientSessionId },
      });

      if (existing) {
        return reply.status(200).send({
          success: true,
          data: existing,
          isDuplicate: true,
          message: 'Activity already synced',
        });
      }
    }

    // Compute derived metrics if missing
    const durationSec = body.durationSec;
    const movingDurationSec = body.movingDurationSec ?? durationSec;
    const distanceKm = body.distanceKm;

    let avgSpeedKmh = body.avgSpeedKmh ?? 0;
    if (!avgSpeedKmh && movingDurationSec > 0 && distanceKm > 0) {
      avgSpeedKmh = parseFloat(((distanceKm / (movingDurationSec / 3600))).toFixed(2));
    }

    let calories = body.calories;
    if (!calories && distanceKm > 0 && durationSec > 0) {
      calories = calculateCalories({
        sportType: body.sportType,
        distanceKm,
        durationSec,
      });
    }

    let elevationGainM = body.elevationGainM ?? 0;
    let elevationLossM = body.elevationLossM ?? 0;
    if (!elevationGainM && !elevationLossM && body.route.length > 0) {
      const altitudes = body.route.map((p) => p.altitude);
      const ele = calculateElevationGainLoss(altitudes);
      elevationGainM = ele.gainM;
      elevationLossM = ele.lossM;
    }

    // Save session in transaction to ensure user stats consistency
    const runSession = await prisma.$transaction(async (tx) => {
      const session = await tx.runSession.create({
        data: {
          clientSessionId: body.clientSessionId,
          title: body.title || 'Workout',
          sportId: body.sportId ?? null,
          sportType: body.sportType as any,
          trackingMode: body.trackingMode,
          metadata: (body.metadata ?? undefined) as any,
          visibility: body.visibility as any,
          status: body.status as any,
          userId,
          eventId: body.eventId ?? null,
          startTime: new Date(body.startTime),
          endTime: new Date(body.endTime),
          distanceKm,
          durationSec,
          movingDurationSec,
          avgPaceSec: Math.round(body.avgPaceSec),
          avgSpeedKmh,
          maxSpeedKmh: body.maxSpeedKmh ?? avgSpeedKmh,
          elevationGainM,
          elevationLossM,
          calories,
          avgCadence: body.avgCadence ?? null,
          avgHeartRate: body.avgHeartRate ?? null,
          maxHeartRate: body.maxHeartRate ?? null,
          isManual: body.isManual,
          sourceDevice: body.sourceDevice,
          notes: body.notes ?? null,
          hideMap: body.hideMap,
          route: body.route,
          splits: body.splits,
        },
      });

      // Increment user cumulative distance
      await tx.user.update({
        where: { id: userId },
        data: {
          totalDistanceKm: {
            increment: distanceKm,
          },
        },
      });

      return session;
    });

    // ─── Auto-match Segments ─────────────────────────────────
    let matchedEffortsCount = 0;
    if (body.route.length >= 2) {
      try {
        const candidateSegments = await prisma.segment.findMany({
          where: { sportType: body.sportType as any },
        });

        for (const seg of candidateSegments) {
          const match = matchSegment(body.route, {
            startLat: seg.startLat,
            startLng: seg.startLng,
            endLat: seg.endLat,
            endLng: seg.endLng,
            distanceM: seg.distanceM,
          });

          if (match) {
            await prisma.segmentEffort.create({
              data: {
                segmentId: seg.id,
                activityId: runSession.id,
                userId,
                elapsedTimeSec: match.elapsedTimeSec,
                movingTimeSec: match.movingTimeSec,
                avgSpeedKmh: match.avgSpeedKmh,
                avgPaceSec: match.avgPaceSec,
                startDate: new Date(body.startTime),
              },
            });
            matchedEffortsCount++;
          }
        }
      } catch (err) {
        app.log.warn({ err }, 'Segment matching error');
      }
    }

    // ─── Auto-detect Personal Records ────────────────────────
    const newPRs: Array<{ type: PRType; value: number }> = [];
    try {
      const existingRecords = await prisma.personalRecord.findMany({
        where: { userId, sportType: body.sportType as any },
      });
      const prMap: Partial<Record<PRType, number>> = {};
      for (const r of existingRecords) {
        prMap[r.type as PRType] = r.value;
      }

      const detected = detectPersonalRecords(
        {
          distanceKm,
          durationSec,
          avgPaceSec:
            body.avgPaceSec > 0
              ? Math.round(body.avgPaceSec)
              : distanceKm > 0 && durationSec > 0
                ? Math.round(durationSec / distanceKm)
                : 0,
          splits: body.splits,
          sportType: body.sportType,
        },
        prMap
      );

      for (const pr of detected) {
        await prisma.personalRecord.upsert({
          where: {
            userId_sportType_type: {
              userId,
              sportType: body.sportType as any,
              type: pr.type as any,
            },
          },
          update: {
            value: pr.value,
            activityId: runSession.id,
            achievedAt: new Date(body.startTime),
          },
          create: {
            userId,
            sportType: body.sportType as any,
            type: pr.type as any,
            value: pr.value,
            activityId: runSession.id,
            achievedAt: new Date(body.startTime),
          },
        });
        newPRs.push(pr);
      }
    } catch (err) {
      app.log.warn({ err }, 'PR detection error');
    }

    // ─── Auto-post to Feed ───────────────────────────────────
    if (body.visibility !== 'ONLY_ME') {
      const { resolveSportByIdOrName, sportSlugFromActivityType } = await import(
        '../../lib/sportResolver'
      );
      const resolvedFeedSport =
        (await resolveSportByIdOrName(
          prisma,
          body.sportId || sportSlugFromActivityType(body.sportType)
        )) || (await resolveSportByIdOrName(prisma, 'general'));

      if (resolvedFeedSport) {
        try {
          await prisma.post.create({
            data: {
              authorId: userId,
              sportId: resolvedFeedSport.id,
              runSessionId: runSession.id,
              category: 'ACHIEVEMENT',
              content: body.title || 'Completed an activity',
              activityCardData: {
                title: body.title,
                sportType: body.sportType,
                trackingMode: body.trackingMode,
                distanceKm,
                durationSec,
                avgPaceSec: Math.round(body.avgPaceSec),
                avgSpeedKmh,
                elevationGainM: body.elevationGainM,
                calories: body.calories,
                metadata: body.metadata,
              } as any,
            },
          });
        } catch (err) {
          app.log.warn({ err }, 'Auto-post feed error');
        }
      }

      enqueueFollowerNotifications({
        actorId: userId,
        type: 'NEW_FOLLOWER_ACTIVITY',
        title: resolvedFeedSport
          ? `New ${resolvedFeedSport.label} Activity Completed`
          : 'New Activity Completed',
        body: `${body.title || 'Completed a workout'}`,
        data: {
          runSessionId: runSession.id,
          userId,
          ...(resolvedFeedSport
            ? {
                sportId: resolvedFeedSport.id,
                sportName: resolvedFeedSport.name,
                sportLabel: resolvedFeedSport.label,
              }
            : {}),
        },
      });
    }

    // ─── Update User Challenge Progress ──────────────────────
    try {
      const challengesEnabled = await isFeatureEnabledForUser('challenges', userId);
      const activeChallenges = challengesEnabled
        ? await prisma.userChallenge.findMany({
            where: {
              userId,
              isCompleted: false,
              challenge: {
                startDate: { lte: new Date() },
                endDate: { gte: new Date() },
              },
            },
            include: { challenge: true },
          })
        : [];

      for (const uc of activeChallenges) {
        let addedVal = 0;
        if (uc.challenge.type === 'MONTHLY_DISTANCE') {
          addedVal = distanceKm;
        } else if (uc.challenge.type === 'SINGLE_ACTIVITY_DISTANCE') {
          addedVal = distanceKm >= uc.challenge.targetValue ? uc.challenge.targetValue : distanceKm;
        } else if (uc.challenge.type === 'ELEVATION_GAIN') {
          addedVal = body.elevationGainM || 0;
        } else if (uc.challenge.type === 'WEEKLY_STREAK') {
          // Matches 5K streak or activity count challenges
          const requires5k = uc.challenge.title.toLowerCase().includes('5k');
          if (!requires5k || distanceKm >= 5) {
            addedVal = 1;
          }
        }

        const newProg =
          uc.challenge.type === 'SINGLE_ACTIVITY_DISTANCE'
            ? Math.max(uc.progress, addedVal)
            : uc.progress + addedVal;
        const reached = newProg >= uc.challenge.targetValue;
        await prisma.userChallenge.update({
          where: { id: uc.id },
          data: {
            progress: newProg,
            isCompleted: reached,
            completedAt: reached ? new Date() : undefined,
          },
        });

        if (reached) {
          if (uc.challenge.badgeKey) {
            await prisma.userBadge.upsert({
              where: { userId_badgeKey: { userId, badgeKey: uc.challenge.badgeKey } },
              update: {},
              create: {
                userId,
                badgeKey: uc.challenge.badgeKey,
                title: uc.challenge.title,
                description: uc.challenge.description,
                iconUrl: uc.challenge.badgeIconUrl,
              },
            });
          }
          await prisma.notification.create({
            data: {
              userId,
              type: 'CHALLENGE_COMPLETED' as any,
              title: 'Challenge Completed! 🏆',
              body: `Congratulations! You completed "${uc.challenge.title}"!`,
              data: { challengeId: uc.challengeId },
            },
          });

          const pushPerm = await canDispatchPushToUser(prisma, userId, 'notifyChallenges');
          if (pushPerm.allowed && pushPerm.expoPushToken) {
            sendExpoPushBatch([
              {
                to: pushPerm.expoPushToken,
                title: 'Challenge Completed! 🏆',
                body: `You completed "${uc.challenge.title}"!`,
                data: { type: 'CHALLENGE_COMPLETED', challengeId: uc.challengeId },
                sound: 'default',
              },
            ]).catch(() => {});
          }
        }
      }
    } catch (err) {
      app.log.warn({ err }, 'Challenge progress update error');
    }

    // ─── Evaluate Automatic Milestone Badges ──────────────────
    let newBadges: Array<{ badgeKey: string; title: string; description: string }> = [];
    if (body.status === 'COMPLETED') {
      try {
        newBadges = await evaluateMilestoneBadges(prisma, userId, {
          id: runSession.id,
          distanceKm,
          startTime: runSession.startTime,
        });
      } catch (err) {
        app.log.warn({ err }, 'Milestone badge evaluation error');
      }
    }

    // ─── Calculate & Record Per-Sport Points ──────────────────
    let pointsResult: Awaited<ReturnType<typeof pointsService.recordActivityPoints>> | null = null;
    try {
      if (await isFeatureEnabledForUser('points', userId)) {
        pointsResult = await pointsService.recordActivityPoints(runSession.id, undefined, { notify: true });
      }
    } catch (err) {
      app.log.warn({ err }, 'Points calculation error');
    }

    return reply.status(201).send({
      success: true,
      data: runSession,
      matchedEffortsCount,
      newPersonalRecords: newPRs,
      newBadges,
      pointsAwarded: pointsResult?.scoring.totalPoints ?? 0,
      pointsBreakdown: pointsResult?.scoring ?? null,
      isDuplicate: false,
    });
  });

  // ─── 2. List User Activities (Paginated + Filtered, 90d Free / Unlimited Pro) ─────
  app.get('/my-runs', async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const query = activityQuerySchema.parse(request.query);
    const { page, limit, sportType, startDate, endDate } = query;
    const skip = (page - 1) * limit;

    const entitlement = await getUserEntitlement(prisma, userId);
    const cutoffDate = new Date(Date.now() - FREE_HISTORY_WINDOW_DAYS * 86_400_000);

    const where: any = { userId };
    if (sportType) where.sportType = sportType;
    if (startDate || endDate || !entitlement.isPremium) {
      where.startTime = {};
      if (startDate) where.startTime.gte = new Date(startDate);
      if (endDate) where.startTime.lte = new Date(endDate);
      if (!entitlement.isPremium) {
        if (!where.startTime.gte || where.startTime.gte < cutoffDate) {
          where.startTime.gte = cutoffDate;
        }
      }
    }

    const [activities, total, olderCount, aggregateStats] = await Promise.all([
      prisma.runSession.findMany({
        where,
        skip,
        take: limit,
        orderBy: { startTime: 'desc' },
        select: {
          id: true,
          clientSessionId: true,
          title: true,
          sportType: true,
          visibility: true,
          status: true,
          startTime: true,
          endTime: true,
          distanceKm: true,
          durationSec: true,
          movingDurationSec: true,
          avgPaceSec: true,
          avgSpeedKmh: true,
          maxSpeedKmh: true,
          elevationGainM: true,
          elevationLossM: true,
          calories: true,
          avgCadence: true,
          avgHeartRate: true,
          maxHeartRate: true,
          isManual: true,
          sourceDevice: true,
          notes: true,
          eventId: true,
          createdAt: true,
          // Return splits for summary, but omit heavy full route array from list view for performance
          splits: true,
        },
      }),
      prisma.runSession.count({ where }),
      entitlement.isPremium
        ? Promise.resolve(0)
        : prisma.runSession.count({
            where: {
              userId,
              ...(sportType ? { sportType } : {}),
              startTime: { lt: cutoffDate },
            },
          }),
      prisma.runSession.aggregate({
        where: { userId },
        _sum: {
          distanceKm: true,
          durationSec: true,
          elevationGainM: true,
          calories: true,
        },
        _count: {
          id: true,
        },
      }),
    ]);

    return reply.status(200).send({
      success: true,
      data: activities,
      isPremium: entitlement.isPremium,
      historyTruncated: !entitlement.isPremium && olderCount > 0,
      hiddenOlderCount: entitlement.isPremium ? 0 : olderCount,
      freeWindowDays: FREE_HISTORY_WINDOW_DAYS,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      summary: {
        totalDistanceKm: aggregateStats._sum.distanceKm ?? 0,
        totalDurationSec: aggregateStats._sum.durationSec ?? 0,
        totalElevationGainM: aggregateStats._sum.elevationGainM ?? 0,
        totalCalories: aggregateStats._sum.calories ?? 0,
        totalActivities: aggregateStats._count.id ?? 0,
      },
    });
  });

  // ─── 3. Get Single Activity Details ─────────────────────
  app.get('/:id', async (request, reply) => {
    const { id: currentUserId } = request.user as { id: string };
    const { id } = request.params as { id: string };

    const activity = await prisma.runSession.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            avatar: true,
          },
        },
        event: {
          select: {
            id: true,
            title: true,
            startAt: true,
          },
        },
        segmentEfforts: {
          include: {
            segment: {
              select: {
                id: true,
                name: true,
                distanceM: true,
                elevationGainM: true,
              },
            },
          },
        },
        personalRecords: true,
        kudos: {
          select: {
            id: true,
            userId: true,
            user: {
              select: {
                id: true,
                name: true,
                username: true,
                avatar: true,
              },
            },
          },
        },
      },
    });

    if (!activity) {
      return reply.status(404).send({ success: false, message: 'Activity not found' });
    }

    // Visibility / privacy check (ONLY_ME + FOLLOWERS)
    if (!(await canViewActivity(prisma, activity, currentUserId))) {
      return reply.status(403).send({ success: false, message: 'This activity is private' });
    }

    const sanitized = await applyActivityRoutePrivacy(prisma, activity, currentUserId);
    const kudosList = activity.kudos || [];
    return reply.status(200).send({
      success: true,
      data: {
        ...sanitized,
        kudosCount: kudosList.length,
        hasKudos: kudosList.some((k) => k.userId === currentUserId),
      },
    });
  });

  // ─── 4. Upload / attach photos to activity ──────────────
  app.post('/:id/photos', async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const { id } = request.params as { id: string };
    const { photoUrls } = request.body as { photoUrls: string[] };

    const session = await prisma.runSession.findUnique({ where: { id } });
    if (!session || session.userId !== userId) {
      return reply.status(404).send({ success: false, message: 'Activity not found' });
    }

    const updated = await prisma.runSession.update({
      where: { id },
      data: {
        photos: {
          push: photoUrls,
        },
      },
    });

    return reply.send({ success: true, data: updated });
  });

  // ─── 4. Export Activity as GPX File ─────────────────────
  app.get('/:id/gpx', async (request, reply) => {
    const { id: currentUserId } = request.user as { id: string };
    const { id } = request.params as { id: string };

    const activity = await prisma.runSession.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        visibility: true,
        hideMap: true,
        title: true,
        sportType: true,
        startTime: true,
        route: true,
      },
    });

    if (!activity) {
      return reply.status(404).send({ success: false, message: 'Activity not found' });
    }

    if (!(await canViewActivity(prisma, activity, currentUserId))) {
      return reply.status(403).send({ success: false, message: 'Unauthorized access to private activity' });
    }

    if (activity.hideMap && activity.userId !== currentUserId) {
      return reply.status(403).send({ success: false, message: 'Route map is hidden by the owner' });
    }

    const sanitized = await applyActivityRoutePrivacy(prisma, activity, currentUserId);
    const routePoints = (sanitized.route as unknown as LocationPoint[]) || [];
    const gpxXml = exportToGpx({
      title: activity.title,
      sportType: activity.sportType,
      startTime: activity.startTime.toISOString(),
      route: routePoints,
    });

    const safeTitle = activity.title.toLowerCase().replace(/[^a-z0-9]/g, '_');
    reply.header('Content-Type', 'application/gpx+xml; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="sportup-${safeTitle}-${activity.id}.gpx"`);
    return reply.send(gpxXml);
  });

  // ─── Helper to persist parsed GPX/TCX/FIT route cleanly ──
  async function persistImportedParsedActivity(
    userId: string,
    parsed: ParsedImportedActivity,
    options: { title?: string; sportType?: SportActivityType; sourceDevice: string }
  ) {
    const altitudes = parsed.points.map((p) => p.altitude);
    const { gainM, lossM } = calculateElevationGainLoss(altitudes);

    const distanceKm = parsed.distanceKm;
    const durationSec = parsed.durationSec;
    const avgPaceSec = distanceKm > 0 ? Math.round(durationSec / distanceKm) : 0;
    const avgSpeedKmh = durationSec > 0 ? parseFloat((distanceKm / (durationSec / 3600)).toFixed(2)) : 0;
    const sportType = options.sportType ?? parsed.sportType;

    const calories = calculateCalories({
      sportType,
      distanceKm,
      durationSec,
    });

    const splits: ActivitySplit[] = [];
    let splitStartIdx = 0;
    let accumulatedDistM = 0;
    let currentKm = 1;

    for (let i = 1; i < parsed.points.length; i++) {
      const prev = parsed.points[i - 1];
      const curr = parsed.points[i];
      const d = haversineDistance(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
      accumulatedDistM += d;

      if (accumulatedDistM >= currentKm * 1000) {
        const splitDurationSec = Math.max(
          1,
          Math.round((curr.timestamp - parsed.points[splitStartIdx].timestamp) / 1000)
        );
        splits.push({
          km: currentKm,
          timeSec: splitDurationSec,
          paceSec: splitDurationSec,
          speedKmh: parseFloat((3600 / splitDurationSec).toFixed(2)),
          elevationGainM: 0,
          elevationLossM: 0,
        });
        currentKm++;
        splitStartIdx = i;
      }
    }

    const activity = await prisma.$transaction(async (tx) => {
      const session = await tx.runSession.create({
        data: {
          title: options.title || parsed.title || `Imported ${parsed.format} Activity`,
          sportType: sportType as any,
          userId,
          startTime: new Date(parsed.startTime),
          endTime: new Date(parsed.endTime),
          distanceKm,
          durationSec,
          movingDurationSec: durationSec,
          avgPaceSec,
          avgSpeedKmh,
          maxSpeedKmh: avgSpeedKmh,
          elevationGainM: gainM,
          elevationLossM: lossM,
          calories,
          isManual: false,
          sourceDevice: options.sourceDevice,
          route: parsed.points as any,
          splits: splits as any,
        },
      });

      await tx.user.update({
        where: { id: userId },
        data: {
          totalDistanceKm: { increment: distanceKm },
        },
      });

      return session;
    });

    let pointsResult: Awaited<ReturnType<typeof pointsService.recordActivityPoints>> | null = null;
    try {
      if (await isFeatureEnabledForUser('points', userId)) {
        pointsResult = await pointsService.recordActivityPoints(activity.id, undefined, { notify: true });
      }
    } catch (err) {
      app.log.warn({ err }, 'Imported activity points calculation error');
    }

    try {
      await evaluateMilestoneBadges(prisma, userId, {
        id: activity.id,
        distanceKm,
        startTime: activity.startTime,
      });
    } catch (err) {
      app.log.warn({ err }, 'Imported activity milestone badge error');
    }

    try {
      await recomputePersonalRecordsForUser(prisma, userId, sportType);
    } catch (err) {
      app.log.warn({ err }, 'Imported activity PR computation error');
    }

    return { activity, pointsResult };
  }

  // ─── 5. Import GPX File as Activity ──────────────────────
  app.post('/import-gpx', { preHandler: [requireFeature('stravaImport')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = importGpxSchema.parse(request.body);

    const parsed = parseGpx(body.gpxXml);
    if (parsed.points.length < 2) {
      return reply.status(400).send({
        success: false,
        message: 'Invalid GPX file: route must contain at least 2 trackpoints',
      });
    }

    const { activity, pointsResult } = await persistImportedParsedActivity(
      userId,
      { ...parsed, sportType: body.sportType, format: 'GPX' },
      { title: body.title || 'Imported GPX Activity', sportType: body.sportType, sourceDevice: 'GPX File Import' }
    );

    return reply.status(201).send({
      success: true,
      data: activity,
      pointsAwarded: pointsResult?.scoring.totalPoints ?? 0,
      pointsBreakdown: pointsResult?.scoring ?? null,
      message: 'GPX activity successfully imported',
    });
  });

  // ─── 5b. Import GPX / TCX / FIT / Strava Export ZIP ─────
  app.post('/import-file', { bodyLimit: 10 * 1024 * 1024, preHandler: [requireFeature('stravaImport')] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = importActivityFileSchema.parse(request.body);

    const buffer = Buffer.from(body.contentBase64, 'base64');
    if (buffer.length === 0) {
      return reply.status(400).send({ success: false, message: 'Decoded file is empty' });
    }

    let parsedList: ParsedImportedActivity[];
    try {
      parsedList = parseActivityUploadPayload(body.filename, buffer, body.format);
    } catch (err: any) {
      return reply.status(400).send({
        success: false,
        message: err?.message || 'Failed to parse activity file',
      });
    }

    const valid = parsedList.filter((p) => p.points.length >= 2);
    if (valid.length === 0) {
      return reply.status(400).send({
        success: false,
        message: 'No valid GPS trackpoints (minimum 2 points) found in upload',
      });
    }

    const importedActivities = [];
    let totalPointsAwarded = 0;

    for (const item of valid) {
      // Prevent accidental double import of exact same timestamp + distance
      const existing = await prisma.runSession.findFirst({
        where: {
          userId,
          startTime: new Date(item.startTime),
          distanceKm: item.distanceKm,
        },
        select: { id: true },
      });
      if (existing) continue;

      const { activity, pointsResult } = await persistImportedParsedActivity(userId, item, {
        title: valid.length === 1 ? body.title || item.title : item.title,
        sportType: body.sportType,
        sourceDevice: `${item.format} Import`,
      });
      importedActivities.push(activity);
      totalPointsAwarded += pointsResult?.scoring.totalPoints ?? 0;
    }

    return reply.status(201).send({
      success: true,
      data: importedActivities[0] ?? null,
      importedCount: importedActivities.length,
      activities: importedActivities,
      pointsAwarded: totalPointsAwarded,
      message:
        importedActivities.length === 0
          ? 'Activities were already imported previously'
          : `Imported ${importedActivities.length} activit${importedActivities.length === 1 ? 'y' : 'ies'}`,
    });
  });

  // ─── 6. Edit Activity (Void & Recompute Points) ───────────
  app.patch('/:id', async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const { id } = request.params as { id: string };
    const body = updateActivitySchema.parse(request.body);

    const existing = await prisma.runSession.findUnique({ where: { id } });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Activity not found' });
    }
    if (existing.userId !== userId) {
      return reply.status(403).send({ success: false, message: 'Forbidden' });
    }

    const distanceDelta =
      body.distanceKm !== undefined ? body.distanceKm - existing.distanceKm : 0;

    const updated = await prisma.$transaction(async (tx) => {
      const session = await tx.runSession.update({
        where: { id },
        data: {
          title: body.title ?? existing.title,
          notes: body.notes !== undefined ? body.notes : existing.notes,
          visibility: (body.visibility as any) ?? existing.visibility,
          hideMap: body.hideMap !== undefined ? body.hideMap : existing.hideMap,
          sportId: body.sportId ?? existing.sportId,
          distanceKm: body.distanceKm ?? existing.distanceKm,
          durationSec: body.durationSec ?? existing.durationSec,
          elevationGainM: body.elevationGainM ?? existing.elevationGainM,
          avgSpeedKmh: body.avgSpeedKmh ?? existing.avgSpeedKmh,
          maxSpeedKmh: body.maxSpeedKmh ?? existing.maxSpeedKmh,
          metadata: (body.metadata ?? existing.metadata ?? undefined) as any,
        },
      });

      if (distanceDelta !== 0) {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { totalDistanceKm: true },
        });
        await tx.user.update({
          where: { id: userId },
          data: {
            totalDistanceKm: Math.max(0, (user?.totalDistanceKm ?? 0) + distanceDelta),
          },
        });
      }

      return session;
    });

    // Void and recompute points transactions for the edited activity
    const pointsResult = await pointsService.recordActivityPoints(updated.id, undefined, { notify: false });
    await recomputePersonalRecordsForUser(prisma, userId, updated.sportType).catch((err) => {
      app.log.warn({ err }, 'PR recompute after edit error');
    });

    return reply.send({
      success: true,
      data: updated,
      pointsAwarded: pointsResult.scoring.totalPoints,
      pointsBreakdown: pointsResult.scoring,
    });
  });

  // ─── 7. Delete Activity (Void Points) ───────────────────────
  app.delete('/:id', async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const { id } = request.params as { id: string };

    const existing = await prisma.runSession.findUnique({ where: { id } });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Activity not found' });
    }
    if (existing.userId !== userId) {
      return reply.status(403).send({ success: false, message: 'Forbidden' });
    }

    await prisma.$transaction(async (tx) => {
      await pointsService.voidActivityPoints(id, tx);
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { totalDistanceKm: true },
      });
      await tx.user.update({
        where: { id: userId },
        data: {
          totalDistanceKm: Math.max(0, (user?.totalDistanceKm ?? 0) - existing.distanceKm),
        },
      });
      await tx.runSession.delete({ where: { id } });
      await recomputePersonalRecordsForUser(tx, userId, existing.sportType);
    });

    return reply.send({ success: true, message: 'Activity deleted and points voided' });
  });
}
