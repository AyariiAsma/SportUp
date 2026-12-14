import { z } from 'zod';

export const PartnerLevelEnum = z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ELITE']);
export type PartnerLevel = z.infer<typeof PartnerLevelEnum>;

export const PartnerRequestStatusEnum = z.enum(['OPEN', 'FULL', 'CLOSED']);
export type PartnerRequestStatus = z.infer<typeof PartnerRequestStatusEnum>;

export const JoinRequestStatusEnum = z.enum(['PENDING', 'ACCEPTED', 'DECLINED']);
export type JoinRequestStatus = z.infer<typeof JoinRequestStatusEnum>;

export const createPartnerRequestSchema = z.object({
  sportId: z.string().min(1, 'Sport is required'),
  clubId: z.string().min(1).optional(),
  title: z.string().min(3, 'Title must be at least 3 characters').max(150),
  description: z.string().max(2000).optional(),
  scheduledAt: z.string().datetime(),
  locationName: z.string().min(2, 'Location is required').max(200),
  city: z.string().max(100).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  level: PartnerLevelEnum.default('INTERMEDIATE'),
  maxPartners: z.coerce.number().int().min(1).max(20).default(1),
  metadata: z.record(z.unknown()).optional(),
});

export const partnerQuerySchema = z.object({
  sportId: z.string().optional(),
  clubId: z.string().optional(),
  level: PartnerLevelEnum.optional(),
  status: PartnerRequestStatusEnum.optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(1).max(500).default(50),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const joinPartnerRequestSchema = z.object({
  message: z.string().max(500).optional(),
});

export const respondJoinRequestSchema = z.object({
  status: z.enum(['ACCEPTED', 'DECLINED']),
});

export type CreatePartnerRequestInput = z.infer<typeof createPartnerRequestSchema>;
export type PartnerQueryInput = z.infer<typeof partnerQuerySchema>;
export type JoinPartnerRequestInput = z.infer<typeof joinPartnerRequestSchema>;
export type RespondJoinRequestInput = z.infer<typeof respondJoinRequestSchema>;
