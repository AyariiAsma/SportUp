import { z } from 'zod';

export const leaderboardQuerySchema = z.object({
  sportId: z.string().optional(),
  period: z.enum(['week', 'month', 'all']).optional().default('all'),
  scope: z.enum(['global', 'city', 'club', 'following', 'friends']).optional().default('global'),
  city: z.string().trim().max(100).optional(),
  clubId: z.string().optional(),
  nearMe: z.coerce.boolean().optional().default(false),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export type LeaderboardQueryInput = z.infer<typeof leaderboardQuerySchema>;
