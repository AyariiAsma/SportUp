import { z } from 'zod';

export const telemetryEventSchema = z.object({
  name: z.enum([
    'onboarding_started',
    'onboarding_level_selected',
    'onboarding_privacy_configured',
    'onboarding_completed',
    'first_run_saved',
    'run_saved',
    'offline_run_queued',
    'offline_run_synced',
    'crash_session_recovered',
    'first_event_joined',
  ]),
  properties: z.record(z.unknown()).optional(),
});

export type TelemetryEventInput = z.infer<typeof telemetryEventSchema>;
