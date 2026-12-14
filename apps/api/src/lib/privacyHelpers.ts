import type { PrismaClient } from '@prisma/client';
import { LocationPoint, trimRouteWithPrivacyZones } from '@sportup/shared';

/**
 * Checks whether viewerId is allowed to view an activity with the given visibility.
 */
export async function canViewActivity(
  prisma: PrismaClient,
  activity: { userId: string; visibility: string },
  viewerId: string | null
): Promise<boolean> {
  if (viewerId && activity.userId === viewerId) return true;
  if (activity.visibility === 'ONLY_ME') return false;
  if (activity.visibility === 'FOLLOWERS') {
    if (!viewerId) return false;
    const follow = await prisma.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId: viewerId,
          followingId: activity.userId,
        },
      },
      select: { followerId: true },
    });
    return Boolean(follow);
  }
  return true;
}

/**
 * Applies owner hideMap & PrivacyZone route trimming for non-owner viewers.
 * Activity totals (distance, duration, pace, points) stay intact.
 */
export async function applyActivityRoutePrivacy<
  T extends { userId: string; hideMap?: boolean; route: unknown }
>(prisma: PrismaClient, activity: T, viewerId: string | null): Promise<T> {
  if (viewerId && activity.userId === viewerId) {
    return activity;
  }

  if (activity.hideMap) {
    return {
      ...activity,
      route: [],
    };
  }

  const route = Array.isArray(activity.route)
    ? (activity.route as LocationPoint[])
    : [];
  if (route.length === 0) {
    return activity;
  }

  const zones = await prisma.privacyZone.findMany({
    where: { userId: activity.userId },
    select: { lat: true, lng: true, radiusMeters: true },
  });
  if (zones.length === 0) {
    return activity;
  }

  return {
    ...activity,
    route: trimRouteWithPrivacyZones(route, zones),
  };
}

/**
 * Builds a Prisma filter enforcing RunSession visibility (`ONLY_ME`, `FOLLOWERS`) on feed posts.
 */
export function buildActivityPostVisibilityCondition(viewerId: string | null) {
  return {
    OR: [
      { runSessionId: null },
      ...(viewerId ? [{ authorId: viewerId }] : []),
      { runSession: { is: { visibility: 'PUBLIC' as const } } },
      ...(viewerId
        ? [
            {
              runSession: {
                is: {
                  visibility: 'FOLLOWERS' as const,
                  user: {
                    followers: {
                      some: { followerId: viewerId },
                    },
                  },
                },
              },
            },
          ]
        : []),
    ],
  };
}
