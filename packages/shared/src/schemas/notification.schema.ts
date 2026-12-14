import { z } from 'zod';

export const registerPushTokenSchema = z.object({
  token: z.string().min(10).max(300),
});

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const notificationSettingsSchema = z.object({
  notifyEventInvite: z.boolean().optional(),
  notifyEventReminder: z.boolean().optional(),
  notifyPostLike: z.boolean().optional(),
  notifyNewFollower: z.boolean().optional(),
  notifyNearbyEvent: z.boolean().optional(),
  notifyMentions: z.boolean().optional(),
  notifyPartnerRequest: z.boolean().optional(),
  notifyMessages: z.boolean().optional(),
  notifyFollowActivity: z.boolean().optional(),
  notifyKudos: z.boolean().optional(),
  notifyComments: z.boolean().optional(),
  notifyChallenges: z.boolean().optional(),
  notifyWeeklyRecap: z.boolean().optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietHoursStart: z.string().regex(hhmmRegex, 'Use HH:mm format').optional(),
  quietHoursEnd: z.string().regex(hhmmRegex, 'Use HH:mm format').optional(),
  timezoneOffsetMin: z.number().int().min(-720).max(840).optional(),
});

export type RegisterPushTokenInput = z.infer<typeof registerPushTokenSchema>;
export type NotificationSettingsInput = z.infer<typeof notificationSettingsSchema>;
