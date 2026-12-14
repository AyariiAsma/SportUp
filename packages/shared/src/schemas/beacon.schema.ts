import { z } from 'zod';

export const startBeaconSchema = z.object({
  trustedUserIds: z.array(z.string().min(1)).min(1, 'Select at least 1 trusted contact').max(3, 'Maximum 3 trusted contacts allowed'),
  runSessionId: z.string().optional(),
  expiresInMinutes: z.coerce.number().int().min(15).max(480).default(120),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const pingBeaconSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export type StartBeaconInput = z.infer<typeof startBeaconSchema>;
export type PingBeaconInput = z.infer<typeof pingBeaconSchema>;
