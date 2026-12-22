import type { TelemetryEventInput } from '@sportup/shared';
import { api } from './api';

let initialized = false;

export function initMobileSentry(): void {
  if (initialized) return;
  initialized = true;
}

export function captureMobileError(error: unknown, context?: Record<string, unknown>): void {
  if (__DEV__) {
    console.warn('[SportUp] Captured mobile error:', error, context);
  }
}

export function trackTelemetryEvent(
  name: TelemetryEventInput['name'],
  properties?: Record<string, unknown>
): void {
  api.post('/analytics/events', { name, properties }).catch(() => {
    // Telemetry is best-effort and must never interrupt UX
  });
}
