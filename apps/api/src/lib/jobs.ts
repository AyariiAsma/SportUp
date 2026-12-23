import { prisma } from '../prisma/client';
import { isWithinQuietHours, sendExpoPushBatch } from './push';
import { isFeatureEnabledForUser } from './featureFlags';

export type FollowActivityType =
  | 'NEW_FOLLOWER_POST'
  | 'NEW_FOLLOWER_EVENT'
  | 'NEW_FOLLOWER_PARTNER'
  | 'NEW_FOLLOWER_ACTIVITY';

export interface FollowerFanoutInput {
  actorId: string;
  type: FollowActivityType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/**
 * Non-blocking background job: notifies all followers of `actorId` in batches
 * after the HTTP response is sent, respecting per-category notification settings
 * and dispatching Expo push notifications where tokens exist.
 */
export function enqueueFollowerNotifications(input: FollowerFanoutInput): void {
  setImmediate(() => {
    runFollowerFanout(input).catch((err) => {
      console.error('[jobs] follower fanout failed:', err);
    });
  });
}

async function runFollowerFanout(input: FollowerFanoutInput): Promise<void> {
  if (!(await isFeatureEnabledForUser('notifications', input.actorId))) {
    return;
  }
  const sourceFeature =
    input.type === 'NEW_FOLLOWER_POST'
      ? 'feed'
      : input.type === 'NEW_FOLLOWER_EVENT'
        ? 'events'
        : input.type === 'NEW_FOLLOWER_PARTNER'
          ? 'partners'
          : null;
  if (sourceFeature && !(await isFeatureEnabledForUser(sourceFeature, input.actorId))) {
    return;
  }

  const followers = await prisma.follow.findMany({
    where: { followingId: input.actorId },
    select: {
      followerId: true,
      follower: {
        select: {
          expoPushToken: true,
          settings: {
            select: {
              notifyFollowActivity: true,
              quietHoursEnabled: true,
              quietHoursStart: true,
              quietHoursEnd: true,
              timezoneOffsetMin: true,
            },
          },
        },
      },
    },
  });

  if (followers.length === 0) return;

  const eligible = followers.filter(
    (f) => f.follower.settings?.notifyFollowActivity !== false
  );
  if (eligible.length === 0) return;

  // Batch DB inserts in chunks of 250
  for (let i = 0; i < eligible.length; i += 250) {
    const batch = eligible.slice(i, i + 250);
    await prisma.notification.createMany({
      data: batch.map((f) => ({
        userId: f.followerId,
        type: input.type,
        title: input.title,
        body: input.body,
        data: (input.data ?? {}) as any,
      })),
    });
  }

  // Dispatch Expo push notifications (honoring quiet hours)
  const pushMessages = eligible
    .filter((f) => !!f.follower.expoPushToken && !isWithinQuietHours(f.follower.settings))
    .map((f) => ({
      to: f.follower.expoPushToken!,
      title: input.title,
      body: input.body,
      data: input.data,
      sound: 'default' as const,
    }));

  await sendExpoPushBatch(pushMessages);
}
