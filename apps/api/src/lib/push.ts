import { PrismaClient } from '@prisma/client';
import { FeatureKey } from '@sportup/shared';
import { isFeatureEnabledForUser } from './featureFlags';

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
}

export type PushCategoryKey =
  | 'notifyEventInvite'
  | 'notifyEventReminder'
  | 'notifyPostLike'
  | 'notifyNewFollower'
  | 'notifyNearbyEvent'
  | 'notifyMentions'
  | 'notifyPartnerRequest'
  | 'notifyMessages'
  | 'notifyFollowActivity'
  | 'notifyKudos'
  | 'notifyComments'
  | 'notifyChallenges'
  | 'notifyWeeklyRecap';

function parseHHMMToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return ((h * 60 + m) % 1440 + 1440) % 1440;
}

/**
 * Checks if `now` falls within user's configured quiet hours (in their timezone offset).
 * Handles overnight intervals such as 22:00 -> 07:00 cleanly.
 */
export function isWithinQuietHours(
  settings: {
    quietHoursEnabled?: boolean;
    quietHoursStart?: string;
    quietHoursEnd?: string;
    timezoneOffsetMin?: number;
  } | null | undefined,
  now: Date = new Date()
): boolean {
  if (!settings?.quietHoursEnabled) return false;

  const startMin = parseHHMMToMinutes(settings.quietHoursStart || '22:00');
  const endMin = parseHHMMToMinutes(settings.quietHoursEnd || '07:00');
  if (startMin === endMin) return false;

  const offsetMin = settings.timezoneOffsetMin ?? 0;
  // timezoneOffsetMin uses JS getTimezoneOffset convention or signed UTC offset:
  // we treat timezoneOffsetMin as signed minutes east of UTC (e.g. +60 for CET)
  const localMs = now.getTime() + offsetMin * 60_000;
  const localDate = new Date(localMs);
  const currentMin = localDate.getUTCHours() * 60 + localDate.getUTCMinutes();

  if (startMin < endMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight wrap (e.g., 22:00 -> 07:00)
  return currentMin >= startMin || currentMin < endMin;
}

const CATEGORY_FEATURE_MAP: Partial<Record<PushCategoryKey, FeatureKey>> = {
  notifyEventInvite: 'events',
  notifyEventReminder: 'events',
  notifyNearbyEvent: 'events',
  notifyPostLike: 'feed',
  notifyMentions: 'feed',
  notifyComments: 'feed',
  notifyPartnerRequest: 'partners',
  notifyMessages: 'chat',
  notifyKudos: 'kudos',
  notifyChallenges: 'challenges',
  notifyWeeklyRecap: 'weeklyRecap',
};

/**
 * Checks whether a single user should receive an Expo push for a given notification category,
 * honoring feature flags, per-category opt-outs and quiet hours.
 */
export async function canDispatchPushToUser(
  prisma: PrismaClient,
  userId: string,
  category?: PushCategoryKey,
  now: Date = new Date()
): Promise<{ allowed: boolean; expoPushToken: string | null }> {
  if (!(await isFeatureEnabledForUser('notifications', userId))) {
    return { allowed: false, expoPushToken: null };
  }
  const categoryFeature = category ? CATEGORY_FEATURE_MAP[category] : undefined;
  if (categoryFeature && !(await isFeatureEnabledForUser(categoryFeature, userId))) {
    return { allowed: false, expoPushToken: null };
  }

  const [user, settings] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { expoPushToken: true, isActive: true } }),
    prisma.userSettings.findUnique({ where: { userId } }),
  ]);

  if (!user || !user.isActive || !user.expoPushToken) {
    return { allowed: false, expoPushToken: null };
  }

  if (category && settings && settings[category] === false) {
    return { allowed: false, expoPushToken: user.expoPushToken };
  }

  if (isWithinQuietHours(settings, now)) {
    return { allowed: false, expoPushToken: user.expoPushToken };
  }

  return { allowed: true, expoPushToken: user.expoPushToken };
}

/**
 * Dispatches push notifications via Expo's Push API in batches of 100.
 * Fails silently in dev/offline environments so API requests never fail.
 */
export async function sendExpoPushBatch(messages: ExpoPushMessage[]): Promise<void> {
  const valid = messages.filter(
    (m) => m.to && (m.to.startsWith('ExponentPushToken[') || m.to.startsWith('ExpoPushToken['))
  );
  if (valid.length === 0) return;

  for (let i = 0; i < valid.length; i += 100) {
    const chunk = valid.slice(i, i + 100);
    try {
      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chunk),
      });
    } catch {
      // Non-fatal in dev or offline environments
    }
  }
}
