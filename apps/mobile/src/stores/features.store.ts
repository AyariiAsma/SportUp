import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  FEATURE_MAP,
  type FeatureKey,
  getDefaultFeatureMap,
} from '@sportup/shared';
import { api } from '../services/api';

const STORAGE_KEY = 'sportup_feature_flags_v1';
const ETAG_KEY = 'sportup_feature_flags_etag_v1';

interface FeaturesState {
  flags: Record<FeatureKey, boolean>;
  etag: string | null;
  lastFetchedAt: number | null;
  isHydrated: boolean;
  loadCachedFlags: () => Promise<void>;
  refreshFlags: () => Promise<void>;
  isEnabled: (key: FeatureKey | string) => boolean;
  setLocalPreviewFlags: (next: Partial<Record<FeatureKey, boolean>> | null) => void;
  previewOverrides: Partial<Record<FeatureKey, boolean>> | null;
}

const DEFAULT_FLAGS = getDefaultFeatureMap();

export const useFeaturesStore = create<FeaturesState>((set, get) => ({
  flags: DEFAULT_FLAGS,
  etag: null,
  lastFetchedAt: null,
  isHydrated: false,
  previewOverrides: null,

  loadCachedFlags: async () => {
    try {
      const [raw, etag] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEY),
        AsyncStorage.getItem(ETAG_KEY),
      ]);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<FeatureKey, boolean>>;
        set({
          flags: { ...DEFAULT_FLAGS, ...parsed },
          etag: etag || null,
          isHydrated: true,
        });
        return;
      }
    } catch {
      // Fall back to registry defaults silently
    }
    set({ isHydrated: true });
  },

  refreshFlags: async () => {
    try {
      const prevEtag = get().etag;
      const res = await api.get<{
        success: boolean;
        data?: { features?: Partial<Record<FeatureKey, boolean>> };
      }>('/config/features', {
        headers: prevEtag ? { 'If-None-Match': prevEtag } : undefined,
        validateStatus: (status) => (status >= 200 && status < 300) || status === 304,
      });

      if (res.status === 304) {
        set({ lastFetchedAt: Date.now() });
        return;
      }

      const incoming = res.data?.data?.features;
      if (incoming && typeof incoming === 'object') {
        const merged = { ...DEFAULT_FLAGS, ...incoming };
        const nextEtag = (res.headers?.etag as string | undefined) ?? null;
        set({
          flags: merged,
          etag: nextEtag,
          lastFetchedAt: Date.now(),
          isHydrated: true,
        });
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(merged)).catch(() => {});
        if (nextEtag) {
          AsyncStorage.setItem(ETAG_KEY, nextEtag).catch(() => {});
        }
      }
    } catch {
      // Non-blocking: keep cached flags or registry defaults when server is asleep/offline
    }
  },

  isEnabled: (key: FeatureKey | string) => {
    const def = FEATURE_MAP[key as FeatureKey];
    if (!def) {
      return false;
    }
    if (def.lockedOn) {
      return true;
    }
    const { previewOverrides, flags } = get();
    if (previewOverrides && typeof previewOverrides[def.key] === 'boolean') {
      return Boolean(previewOverrides[def.key]);
    }
    if (typeof flags[def.key] === 'boolean') {
      return flags[def.key];
    }
    return def.defaultEnabled;
  },

  setLocalPreviewFlags: (next) => {
    set({ previewOverrides: next });
  },
}));

/**
 * React hook returning whether a feature flag is enabled for the current user.
 * Never blocks rendering: immediately returns cached value or registry default.
 */
export function useFeature(key: FeatureKey | string): boolean {
  return useFeaturesStore((s) => s.isEnabled(key));
}
