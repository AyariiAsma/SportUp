import { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import NetInfo from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../src/stores/auth.store';
import { useLocationStore } from '../../src/stores/location.store';
import { useOnboardingStore } from '../../src/stores/onboarding.store';
import { useOfflineSyncStore } from '../../src/stores/offlineSync.store';
import { useUnreadStore } from '../../src/stores/unread.store';
import { useFeaturesStore } from '../../src/stores/features.store';
import { AppErrorBoundary } from '../../src/components/common/AppErrorBoundary';
import { ServerWakeBanner } from '../../src/components/common/ServerWakeBanner';
import { initMobileSentry } from '../../src/services/telemetry';
import { hydrateQueryCache, startQueryCachePersistence } from '../../src/utils/queryCache';
import { markStartup } from '../../src/utils/startupTimer';
import { resolveNotificationRoute } from '../../src/utils/notificationRouting';
import { theme } from '../../src/theme';
import { ActivityIndicator, View, StyleSheet, AppState, Alert } from 'react-native';
import { api } from '../../src/services/api';
import type { FeatureKey } from '@sportup/shared';

const PRESENCE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

function resolveRouteFeature(segments: string[]): FeatureKey | null {
  const seg1 = segments[1];
  const seg2 = segments[2];
  if (!seg1) return null;
  if (seg1 === '(tabs)') {
    if (seg2 === 'feed') return 'feed';
    if (seg2 === 'leaderboard') return 'leaderboard';
    if (seg2 === 'analytics') return 'analytics';
    if (seg2 === 'messages') return 'chat';
    if (seg2 === 'events') return 'events';
    return null;
  }
  switch (seg1) {
    case 'club':
      return 'clubs';
    case 'challenges':
      return 'challenges';
    case 'chat':
      return 'chat';
    case 'partners':
      return 'partners';
    case 'points':
      return 'points';
    case 'premium':
      return 'premium';
    case 'routes':
      return 'routeBuilder';
    case 'invite':
      return 'inviteLinks';
    case 'notifications':
      return 'notifications';
    case 'post':
      return 'feed';
    case 'event':
      return 'events';
    case 'profile':
      if (seg2 === 'goals' || seg2 === 'personal-records') return 'goals';
      return null;
    case 'settings':
      if (seg2 === 'feedback') return 'feedbackInbox';
      return null;
    default:
      return null;
  }
}

export default function AppLayout() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuthStore();
  const { hasLocation } = useLocationStore();
  const { hasCompletedOnboarding, loadOnboardingState } = useOnboardingStore();
  const { refreshPendingCount, flushOfflineQueue } = useOfflineSyncStore();
  const refreshUnread = useUnreadStore((s) => s.refreshUnread);
  const loadCachedFlags = useFeaturesStore((s) => s.loadCachedFlags);
  const refreshFlags = useFeaturesStore((s) => s.refreshFlags);
  const isFeatureEnabled = useFeaturesStore((s) => s.isEnabled);
  const flagsState = useFeaturesStore((s) => s.flags);
  const previewOverrides = useFeaturesStore((s) => s.previewOverrides);
  const queryClient = useQueryClient();
  const router = useRouter();
  const segments = useSegments();

  // Hydrate persisted cache & flags immediately (non-blocking); defer heavy init until after first render
  useEffect(() => {
    markStartup('app-layout:mount');
    hydrateQueryCache(queryClient).then(() => markStartup('query-cache:hydrated'));
    const stopPersist = startQueryCachePersistence(queryClient);
    loadOnboardingState();
    refreshPendingCount();
    loadCachedFlags().then(() => markStartup('features:cached-loaded'));
    refreshFlags().then(() => markStartup('features:refreshed'));

    const deferredTimer = setTimeout(() => {
      initMobileSentry();
      markStartup('sentry:initialized');
    }, 0);

    return () => {
      clearTimeout(deferredTimer);
      stopPersist();
    };
  }, [queryClient]);

  // Deep-link push notification taps (foreground, background & cold start)
  useEffect(() => {
    if (!isAuthenticated) return;
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        const data = response?.notification?.request?.content?.data as any;
        const route = resolveNotificationRoute(data, data?.type);
        if (route) {
          router.push(route as any);
        }
      })
      .catch(() => {});

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as any;
      const route = resolveNotificationRoute(data, data?.type);
      if (route) {
        router.push(route as any);
      }
    });
    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as any;
      if (data?.conversationId || data?.type === 'NEW_MESSAGE') {
        refreshUnread();
      }
    });
    return () => {
      sub.remove();
      receivedSub.remove();
    };
  }, [isAuthenticated, router]);

  // Auto-flush queued offline workouts (deferred after first render) & poll unread count every 15s
  useEffect(() => {
    if (!isAuthenticated) return;
    refreshUnread();

    const deferredFlushTimer = setTimeout(() => {
      flushOfflineQueue();
    }, 0);

    const unreadInterval = setInterval(() => {
      refreshUnread();
    }, 15_000);

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        flushOfflineQueue();
        refreshUnread();
        refreshFlags();
      }
    });

    const netSub = NetInfo.addEventListener((netState) => {
      if (netState.isConnected && netState.isInternetReachable !== false) {
        flushOfflineQueue();
        refreshUnread();
        refreshFlags();
      }
    });

    return () => {
      clearTimeout(deferredFlushTimer);
      clearInterval(unreadInterval);
      appStateSub.remove();
      netSub();
    };
  }, [isAuthenticated]);

  // Presence heartbeat: mark user as online while app is active
  useEffect(() => {
    if (!isAuthenticated) return;

    const sendHeartbeat = () => {
      api.post('/users/presence').catch(() => {/* silent */});
    };

    // Send immediately on mount
    sendHeartbeat();

    const interval = setInterval(sendHeartbeat, PRESENCE_INTERVAL_MS);

    // Also react to app coming to foreground
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sendHeartbeat();
    });

    return () => {
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (authLoading) return;

    if (!isAuthenticated) {
      router.replace('/(auth)/welcome');
    } else {
      // Check if user already has a running level on their profile object
      const hasRunningLevelOnProfile = Boolean(user?.runningLevel);
      if (!hasCompletedOnboarding && !hasRunningLevelOnProfile && (segments as any)[1] !== 'onboarding') {
        // First-time user: send to running level picker
        router.replace('/onboarding');
      } else if (!hasLocation && (segments as any)[1] !== 'location' && (segments as any)[1] !== 'onboarding') {
        // After onboarding: set location
        router.replace('/(app)/location');
      }
    }
  }, [isAuthenticated, authLoading, hasCompletedOnboarding, hasLocation, user, segments]);

  // Route guard: redirect deep links / stale push taps targeting disabled features back to Home
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const requiredFeature = resolveRouteFeature(segments as string[]);
    if (requiredFeature && !isFeatureEnabled(requiredFeature)) {
      Alert.alert('Feature Unavailable', 'This feature is not available right now.');
      router.replace('/(app)/(tabs)/home' as any);
    }
  }, [authLoading, isAuthenticated, segments, flagsState, previewOverrides, isFeatureEnabled, router]);

  if (authLoading || !isAuthenticated) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  return (
    <AppErrorBoundary>
      <KeyboardProvider>
        <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
          <ServerWakeBanner />
          <Stack screenOptions={{ 
            headerShown: false,
            contentStyle: { backgroundColor: theme.colors.background }
          }}>
            <Stack.Screen name="(tabs)" />
          </Stack>
        </View>
      </KeyboardProvider>
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.background,
  },
});
