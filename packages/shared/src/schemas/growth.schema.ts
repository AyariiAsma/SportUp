import { z } from 'zod';
import { SportActivityType } from '../types/enums';

export const importActivityFileSchema = z.object({
  filename: z.string().min(1).max(255),
  format: z.enum(['gpx', 'tcx', 'fit', 'zip', 'auto']).default('auto'),
  contentBase64: z.string().min(8, 'Activity file payload is empty'),
  title: z.string().min(1).max(200).optional(),
  sportType: z.nativeEnum(SportActivityType).optional(),
});

export type ImportActivityFileInput = z.input<typeof importActivityFileSchema>;

export const FeedbackCategoryValues = ['BUG', 'FEATURE', 'GENERAL'] as const;
export const FeedbackStatusValues = ['NEW', 'IN_REVIEW', 'RESOLVED', 'CLOSED'] as const;

export const submitFeedbackSchema = z.object({
  category: z.enum(FeedbackCategoryValues),
  subject: z.string().trim().min(3, 'Subject must be at least 3 characters').max(120),
  message: z.string().trim().min(5, 'Please include more details').max(4000),
  appVersion: z.string().max(40).optional(),
  deviceInfo: z.record(z.unknown()).optional(),
});

export type SubmitFeedbackInput = z.infer<typeof submitFeedbackSchema>;

export const adminFeedbackQuerySchema = z.object({
  status: z.enum(FeedbackStatusValues).optional(),
  category: z.enum(FeedbackCategoryValues).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const updateFeedbackStatusSchema = z.object({
  status: z.enum(FeedbackStatusValues),
  adminNotes: z.string().max(1000).optional(),
});

export const reviewPromptCheckSchema = z.object({
  trigger: z.enum(['PR', 'EVENT_FINISHED', 'STREAK_7D']),
  recordPrompt: z.boolean().optional(),
});

export type ReviewPromptCheckInput = z.infer<typeof reviewPromptCheckSchema>;
