import { z } from 'zod';

export const registerPushTokenSchema = z.object({
  token: z.string().min(10).max(300),
});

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
});

export type RegisterPushTokenInput = z.infer<typeof registerPushTokenSchema>;
export type NotificationSettingsInput = z.infer<typeof notificationSettingsSchema>;
