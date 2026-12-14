import { z } from 'zod';
import { ActivityVisibility } from '../types/enums';

export const createPrivacyZoneSchema = z.object({
  name: z.string().min(1).max(50).default('Home'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusMeters: z.number().min(50).max(2000).default(500),
});

export type CreatePrivacyZoneInput = z.infer<typeof createPrivacyZoneSchema>;

export const updatePrivacyZoneSchema = z.object({
  name: z.string().min(1).max(50).optional(),
  radiusMeters: z.number().min(50).max(2000).optional(),
});

export type UpdatePrivacyZoneInput = z.infer<typeof updatePrivacyZoneSchema>;

export const privacySettingsSchema = z.object({
  defaultActivityVisibility: z.nativeEnum(ActivityVisibility).optional(),
  autoPrivacyZone: z.boolean().optional(),
  showOnlineStatus: z.boolean().optional(),
  showOnLeaderboard: z.boolean().optional(),
  leaderboardAlias: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v)),
});

export type PrivacySettingsInput = z.infer<typeof privacySettingsSchema>;

export const deleteAccountSchema = z.object({
  confirm: z
    .string()
    .trim()
    .refine((v) => v.toUpperCase() === 'DELETE', 'Type DELETE to confirm account deletion'),
});

export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
