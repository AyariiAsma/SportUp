import { create } from 'zustand';
import { activityService } from '../services/activity.service';
import { trackTelemetryEvent } from '../services/telemetry';

interface OfflineSyncState {
  pendingCount: number;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  refreshPendingCount: () => Promise<number>;
  flushOfflineQueue: () => Promise<{ syncedCount: number; errors: number }>;
}

let inFlightPromise: Promise<{ syncedCount: number; errors: number }> | null = null;

export const useOfflineSyncStore = create<OfflineSyncState>((set, get) => ({
  pendingCount: 0,
  isSyncing: false,
  lastSyncedAt: null,

  refreshPendingCount: async () => {
    const queue = await activityService.getOfflineQueue();
    set({ pendingCount: queue.length });
    return queue.length;
  },

  flushOfflineQueue: async () => {
    if (inFlightPromise) return inFlightPromise;

    inFlightPromise = (async () => {
      set({ isSyncing: true });
      try {
        const res = await activityService.syncPendingOfflineActivities();
        const remaining = await activityService.getOfflineQueue();
        set({
          pendingCount: remaining.length,
          isSyncing: false,
          lastSyncedAt: res.syncedCount > 0 ? Date.now() : get().lastSyncedAt,
        });
        if (res.syncedCount > 0) {
          trackTelemetryEvent('offline_run_synced', { syncedCount: res.syncedCount });
        }
        return res;
      } catch {
        const remaining = await activityService.getOfflineQueue();
        set({ pendingCount: remaining.length, isSyncing: false });
        return { syncedCount: 0, errors: remaining.length };
      } finally {
        inFlightPromise = null;
      }
    })();

    return inFlightPromise;
  },
}));
