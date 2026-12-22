import { z } from 'zod';
import { FEATURE_CATEGORIES, FEATURE_KEYS } from '../config/features';

export const featurePresetSchema = z.enum(['MINIMAL', 'STANDARD', 'FULL']);
export const featureCategorySchema = z.enum(FEATURE_CATEGORIES);
export const featureKeySchema = z.enum(FEATURE_KEYS as [string, ...string[]]);

export const featureFlagStateSchema = z.object({
  key: z.string().min(1),
  enabled: z.boolean(),
  rolloutPercent: z.number().int().min(0).max(100).default(100),
  allowUserIds: z.array(z.string()).default([]),
  denyUserIds: z.array(z.string()).default([]),
  updatedBy: z.string().nullable().optional(),
  updatedAt: z.union([z.string(), z.date()]).optional(),
  note: z.string().nullable().optional(),
});

export const updateFeatureFlagSchema = z.object({
  enabled: z.boolean().optional(),
  rolloutPercent: z.number().int().min(0).max(100).optional(),
  allowUserIds: z.array(z.string().trim().min(1)).max(500).optional(),
  denyUserIds: z.array(z.string().trim().min(1)).max(500).optional(),
  note: z.string().max(500).nullable().optional(),
});

export const applyFeaturePresetSchema = z.object({
  preset: featurePresetSchema,
  note: z.string().max(500).optional(),
});

export type UpdateFeatureFlagInput = z.infer<typeof updateFeatureFlagSchema>;
export type ApplyFeaturePresetInput = z.infer<typeof applyFeaturePresetSchema>;
