import { z } from 'zod';
import {
  ClubPrivacy,
  ClubRole,
  ClubType,
  Difficulty,
  SportActivityType,
} from '../types/enums';

const optionalUrl = z
  .string()
  .url()
  .optional()
  .or(z.literal(''))
  .transform((v) => v || undefined);

export const clubRoleSchema = z.nativeEnum(ClubRole);
export const clubPrivacySchema = z.nativeEnum(ClubPrivacy);
export const clubTypeSchema = z.nativeEnum(ClubType);

export const createClubSchema = z.object({
  type: clubTypeSchema.default(ClubType.LOCAL_CLUB),
  name: z.string().trim().min(3, 'Club name must be at least 3 characters').max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug can only contain lowercase letters, numbers, and hyphens')
    .min(2)
    .max(100)
    .optional(),
  description: z.string().trim().max(1000).optional(),
  coverUrl: optionalUrl,
  avatarUrl: optionalUrl,
  sportId: z.string().trim().min(1).optional(),
  city: z.string().trim().max(100).optional(),
  region: z.string().trim().max(100).optional(),
  country: z.string().trim().max(100).optional(),
  sportType: z.nativeEnum(SportActivityType).default(SportActivityType.RUN),
  privacy: clubPrivacySchema.optional(),
  isPrivate: z.boolean().default(false),
});

export type CreateClubInput = z.infer<typeof createClubSchema>;

export const updateClubSchema = z.object({
  name: z.string().trim().min(3).max(100).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  coverUrl: optionalUrl.nullable(),
  avatarUrl: optionalUrl.nullable(),
  sportId: z.string().trim().min(1).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  region: z.string().trim().max(100).nullable().optional(),
  country: z.string().trim().max(100).nullable().optional(),
  sportType: z.nativeEnum(SportActivityType).optional(),
  privacy: clubPrivacySchema.optional(),
  isPrivate: z.boolean().optional(),
});

export const clubQuerySchema = z.object({
  cursor: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  type: clubTypeSchema.optional(),
  sportId: z.string().optional(),
  sportType: z.nativeEnum(SportActivityType).optional(),
  city: z.string().optional(),
  region: z.string().optional(),
  privacy: clubPrivacySchema.optional(),
  search: z.string().optional(),
});

export const clubSuggestionQuerySchema = z.object({
  sportId: z.string().trim().min(1),
  city: z.string().trim().min(1).max(100),
});

export type ClubQueryInput = z.input<typeof clubQuerySchema>;

export const createClubPostSchema = z.object({
  content: z.string().trim().min(1, 'Post content cannot be empty').max(2000),
  mediaUrls: z.array(z.string().url()).max(5).default([]),
  isAnnouncement: z.boolean().default(false),
});

export type CreateClubPostInput = z.infer<typeof createClubPostSchema>;

export const createClubRequestSchema = z.object({
  name: z.string().trim().min(3, 'Club name must be at least 3 characters').max(100),
  description: z.string().trim().max(1000).optional(),
  sportId: z.string().trim().min(1).optional(),
  city: z.string().trim().max(100).optional(),
  region: z.string().trim().max(100).optional(),
  privacy: clubPrivacySchema.default(ClubPrivacy.OPEN),
  avatarUrl: optionalUrl,
  coverUrl: optionalUrl,
});

export type CreateClubRequestInput = z.infer<typeof createClubRequestSchema>;

export const updateClubMemberRoleSchema = z.object({
  role: z.enum([ClubRole.MEMBER, ClubRole.MODERATOR, ClubRole.CLUB_ADMIN, ClubRole.ADMIN]),
});

export const inviteClubMemberSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
});

export const banClubMemberSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const createClubEventSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(5000),
  sportId: z.string().optional(),
  difficulty: z.nativeEnum(Difficulty).optional(),
  maxParticipants: z.number().int().min(2).max(10000).optional(),
  distanceKm: z.number().min(0).max(1000).optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime().optional(),
  durationMin: z.number().int().min(5).max(1440).optional(),
  locationName: z.string().max(200).optional(),
  city: z.string().max(100).optional(),
  region: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  coverImage: optionalUrl,
});
