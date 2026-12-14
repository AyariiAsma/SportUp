import { z } from 'zod';
import {
  ClubCreationPolicy,
  ClubPrivacy,
  ClubType,
  ReportStatus,
  ReportTarget,
  SportActivityType,
  UserRole,
} from '../types/enums';

export const adminUserListQuerySchema = z.object({
  search: z.string().trim().optional(),
  role: z.nativeEnum(UserRole).optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminSuspendUserSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const adminUpdateUserRoleSchema = z.object({
  role: z.nativeEnum(UserRole),
});

export const adminForcePasswordResetSchema = z.object({
  sendEmail: z.boolean().default(true),
});

export const adminClubQuerySchema = z.object({
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminCreateClubSchema = z.object({
  name: z.string().trim().min(3, 'Club name must be at least 3 characters').max(100),
  description: z.string().trim().max(1000).optional(),
  coverUrl: z.string().url().optional().or(z.literal('')).transform((v) => v || undefined),
  avatarUrl: z.string().url().optional().or(z.literal('')).transform((v) => v || undefined),
  sportId: z.string().trim().min(1).optional(),
  city: z.string().trim().max(100).optional(),
  region: z.string().trim().max(100).optional(),
  country: z.string().trim().max(100).optional(),
  sportType: z.nativeEnum(SportActivityType).default(SportActivityType.RUN),
  privacy: z.nativeEnum(ClubPrivacy).optional(),
  type: z.nativeEnum(ClubType).optional(),
  isOfficial: z.boolean().optional(),
  isPrivate: z.boolean().default(false),
});

export const adminUpdateClubSchema = adminCreateClubSchema.partial();

export const adminMergeClubsSchema = z.object({
  targetClubId: z.string().min(1, 'Target club is required'),
});

export const adminAssignClubAdminSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
});

export const adminClubPolicySchema = z.object({
  clubCreationPolicy: z.nativeEnum(ClubCreationPolicy),
});

export const adminReviewClubRequestSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export const adminCreateSportSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9_]+$/, 'Slug can only contain lowercase letters, numbers, and underscores'),
  label: z.string().trim().min(2).max(60),
  icon: z.string().trim().min(1).max(60).default('fitness'),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a 6-digit hex code')
    .default('#FF6B35'),
  trackingMode: z.enum(['GPS', 'TIMER', 'MANUAL_SCORE']).default('GPS'),
  isActive: z.boolean().default(true),
});

export const adminUpdateSportSchema = z.object({
  label: z.string().trim().min(2).max(60).optional(),
  icon: z.string().trim().min(1).max(60).optional(),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a 6-digit hex code')
    .optional(),
  trackingMode: z.enum(['GPS', 'TIMER', 'MANUAL_SCORE']).optional(),
  isActive: z.boolean().optional(),
});

export const adminReportQuerySchema = z.object({
  status: z.nativeEnum(ReportStatus).optional(),
  targetType: z.nativeEnum(ReportTarget).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminReviewReportSchema = z.object({
  status: z.enum([ReportStatus.REVIEWED, ReportStatus.RESOLVED, ReportStatus.DISMISSED]),
  note: z.string().trim().max(500).optional(),
});

export const adminVoidPointsSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a reason').max(300),
});

export const adminRecalculatePointsSchema = z.object({
  userId: z.string().trim().min(1).optional(),
});

export const adminAuditLogQuerySchema = z.object({
  action: z.string().trim().optional(),
  targetType: z.string().trim().optional(),
  adminId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export type AdminCreateClubInput = z.infer<typeof adminCreateClubSchema>;
export type AdminCreateSportInput = z.infer<typeof adminCreateSportSchema>;
export type AdminReviewReportInput = z.infer<typeof adminReviewReportSchema>;
export type AdminVoidPointsInput = z.infer<typeof adminVoidPointsSchema>;
