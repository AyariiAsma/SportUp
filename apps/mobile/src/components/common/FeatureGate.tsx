import React from 'react';
import type { FeatureKey } from '@sportup/shared';
import { useFeature } from '../../stores/features.store';

interface FeatureGateProps {
  feature: FeatureKey | string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Conditionally renders children only when the specified feature flag is enabled.
 */
export function FeatureGate({ feature, fallback = null, children }: FeatureGateProps) {
  const enabled = useFeature(feature);
  return <>{enabled ? children : fallback}</>;
}

export { useFeature } from '../../stores/features.store';
