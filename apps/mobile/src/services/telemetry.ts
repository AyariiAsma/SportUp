import * as Sentry from '@sentry/react-native';
import type { TelemetryEventInput } from '@sportup/shared';
import { api } from './api';

let initialized = false;

export function initMobileSentry(): void {
  if (initialized) return;
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn) return;

  Sentry.init({
    dsn,
    tracesSampleRate: 0.1,
    enableNative: true,
  });
  initialized = true;
}

export function captureMobileError(error: unknown, context?: Record<string, unknown>): void {
  if (initialized) {
    Sentry.captureException(error, context ? { extra: context } : undefined);
  }
}

export function trackTelemetryEvent(
  name: TelemetryEventInput['name'],
  properties?: Record<string, unknown>
): void {
  if (initialized) {
    Sentry.addBreadcrumb({
      category: 'telemetry',
      message: name,
      level: 'info',
      data: properties,
    });
  }

  api.post('/analytics/events', { name, properties }).catch(() => {
    // Telemetry is best-effort and must never interrupt UX
  });
}
