import { z } from 'zod';
import { AttendanceStatus, Difficulty, RunningLevel, PostCategory } from '../types/enums';

// ─── Auth Schemas ────────────────────────────────────────

export const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().email('Invalid email address'),
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
});

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const googleAuthSchema = z.object({
  idToken: z.string().min(10, 'Google ID token is required'),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Invalid email address')
    .transform((v) => v.toLowerCase()),
  locale: z.enum(['en', 'fr', 'ar']).optional(),
});

export const verifyResetCodeSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Invalid email address')
    .transform((v) => v.toLowerCase()),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});

export const resetPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Invalid email address')
    .transform((v) => v.toLowerCase()),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
});

// ─── User Schemas ────────────────────────────────────────

export const updateProfileSchema = z.object({
  avatar: z.string().nullable().optional(),
  name: z.string().min(2).max(100).optional(),
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/)
    .optional(),
  bio: z.string().max(500).optional(),
  city: z.string().max(100).optional(),
  region: z.string().max(100).optional(),
  locality: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  runningLevel: z.nativeEnum(RunningLevel).optional(),
  preferredSports: z.array(z.string()).optional(),
  preferredSportIds: z.array(z.string()).optional(),
});

// ─── Event Schemas ───────────────────────────────────────

export const createEventSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters').max(200),
  description: z.string().min(10, 'Description must be at least 10 characters').max(5000),
  sportId: z.string().optional(),
  clubId: z.string().optional(),
  difficulty: z.nativeEnum(Difficulty).optional(),
  maxParticipants: z.number().int().min(2).max(10000).optional(),
  distanceKm: z.number().min(0).max(1000).optional(), // running distance in km
  startAt: z.string().datetime(),
  endAt: z.string().datetime().optional(),
  durationMin: z.number().int().min(5).max(1440).optional(),
  locationName: z.string().max(200).optional(),
  city: z.string().max(100).optional(),
  region: z.string().max(100).optional(),
  locality: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  coverImage: z.string().url().optional(),
  videoUrl: z.string().url().optional(),
  recurrenceRule: z.enum(['WEEKLY', 'BIWEEKLY', 'MONTHLY']).optional(),
  occurrencesCount: z.coerce.number().int().min(1).max(8).optional(),
  metadata: z.record(z.unknown()).optional(),
  routeCoordinates: z.array(z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  })).optional(),
});

export const updateEventSchema = createEventSchema.partial();

export const markAttendanceSchema = z.object({
  attendance: z.nativeEnum(AttendanceStatus),
});

export const runningLateSchema = z.object({
  minutesLate: z.coerce.number().int().min(1).max(120).default(10),
  message: z.string().trim().max(200).optional(),
});

export const routePointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  order: z.number().int().min(0),
});

export const createRouteSchema = z.object({
  points: z.array(routePointSchema).min(2, 'Route must have at least 2 points'),
  distanceKm: z.number().min(0).optional(),
  encodedPath: z.string().optional(),
});

// ─── Event Query Schemas ─────────────────────────────────

export const eventQuerySchema = z.object({
  sportId: z.string().optional(),
  clubId: z.string().optional(),
  city: z.string().optional(),
  region: z.string().optional(),
  difficulty: z.nativeEnum(Difficulty).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(1).max(500).default(50),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(['date', 'distance', 'created']).default('date'),
});

// ─── Post Schemas ────────────────────────────────────────

export const createPostSchema = z
  .object({
    content: z.string().max(5000).optional(),
    category: z.nativeEnum(PostCategory).default(PostCategory.GENERAL),
    sportId: z.string().trim().min(1, 'Sport category is required').optional(),
    eventId: z.string().optional(),
    clubId: z.string().optional(),
    runSessionId: z.string().optional(),
    activityId: z.string().optional(),
    mediaIds: z.array(z.string()).max(10).optional(),
    tags: z.array(z.string()).max(50).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.eventId && !data.runSessionId && !data.activityId && !data.sportId?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sportId'],
        message: 'Sport category is required',
      });
    }
  });

export const postQuerySchema = z.object({
  sportId: z.string().optional(),
  clubId: z.string().optional(),
  cursor: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const updatePostSchema = z.object({
  content: z.string().max(5000).optional(),
  category: z.nativeEnum(PostCategory).optional(),
  sportId: z.string().trim().min(1, 'Sport category cannot be empty').optional(),
  mediaIds: z.array(z.string()).max(10).optional(),
});

// ─── Comment Schemas ─────────────────────────────────────

export const createCommentSchema = z.object({
  content: z.string().min(1, 'Comment cannot be empty').max(2000),
  parentCommentId: z.string().optional(),
});

// ─── Report Schemas ──────────────────────────────────────

export const createReportSchema = z.object({
  targetType: z.enum(['POST', 'REEL', 'USER', 'EVENT', 'COMMENT', 'MESSAGE']),
  targetId: z.string().min(1),
  reason: z.string().min(10, 'Please provide more detail').max(1000),
});

// ─── Type exports from schemas ───────────────────────────

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type GoogleAuthInput = z.infer<typeof googleAuthSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type VerifyResetCodeInput = z.infer<typeof verifyResetCodeSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type CreateRouteInput = z.infer<typeof createRouteSchema>;
export type EventQueryInput = z.infer<typeof eventQuerySchema>;
export type CreatePostInput = z.infer<typeof createPostSchema>;
export type UpdatePostInput = z.infer<typeof updatePostSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type CreateReportInput = z.infer<typeof createReportSchema>;

export * from './activity.schema';
export * from './segment.schema';
export * from './analytics.schema';
export * from './club.schema';
export * from './challenge.schema';
export * from './privacy.schema';
export * from './eventExt.schema';
export * from './partner.schema';
export * from './notification.schema';
export * from './chat.schema';
export * from './admin.schema';
export * from './telemetry.schema';
export * from './leaderboard.schema';
export * from './beacon.schema';
export * from './growth.schema';
export * from './billing.schema';
export * from './feature.schema';

export { RunningLevel };
