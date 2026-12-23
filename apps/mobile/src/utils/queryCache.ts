import AsyncStorage from '@react-native-async-storage/async-storage';
import type { QueryClient } from '@tanstack/react-query';

const QUERY_CACHE_KEY = 'sportup_rq_cache_v1';
const PERSIST_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24h

const PERSISTED_ROOT_KEYS = new Set([
  'sports',
  'events',
  'clubs',
  'profile',
  'partners',
  'feed',
  'leaderboard',
  'weekly-recap',
  'motivation',
  'my-points',
]);

interface SerializedEntry {
  queryKey: readonly unknown[];
  data: unknown;
  dataUpdatedAt: number;
}

/**
 * Non-blocking hydration of selected TanStack Query cache entries from AsyncStorage.
 * Existing in-memory entries always win so fresh responses are never overwritten.
 */
export async function hydrateQueryCache(queryClient: QueryClient): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(QUERY_CACHE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as SerializedEntry[];
    if (!Array.isArray(entries)) return;

    const cutoff = Date.now() - PERSIST_MAX_AGE_MS;
    for (const entry of entries) {
      if (!entry?.queryKey || !Array.isArray(entry.queryKey)) continue;
      if (entry.dataUpdatedAt < cutoff) continue;
      const existing = queryClient.getQueryData(entry.queryKey);
      if (existing === undefined && entry.data !== undefined) {
        queryClient.setQueryData(entry.queryKey, entry.data, {
          updatedAt: entry.dataUpdatedAt,
        });
      }
    }
  } catch {
    // Ignore corrupt cache safely
  }
}

/**
 * Subscribes to TanStack Query cache updates and debounces persistence of
 * main screen lists so cold starts display cached data immediately.
 */
export function startQueryCachePersistence(queryClient: QueryClient): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const persist = () => {
    try {
      const queries = queryClient.getQueryCache().getAll();
      const entries: SerializedEntry[] = [];
      for (const q of queries) {
        if (q.state.status !== 'success' || q.state.data === undefined) continue;
        const root = q.queryKey[0];
        if (typeof root !== 'string' || !PERSISTED_ROOT_KEYS.has(root)) continue;
        entries.push({
          queryKey: q.queryKey,
          data: q.state.data,
          dataUpdatedAt: q.state.dataUpdatedAt,
        });
      }
      AsyncStorage.setItem(QUERY_CACHE_KEY, JSON.stringify(entries.slice(0, 40))).catch(() => {});
    } catch {
      // Ignore serialization issues
    }
  };

  const unsubscribe = queryClient.getQueryCache().subscribe(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(persist, 1500);
  });

  return () => {
    if (timer) clearTimeout(timer);
    unsubscribe();
  };
}
