import { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import NetInfo from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import { useAuthStore } from '../../src/stores/auth.store';
import { useLocationStore } from '../../src/stores/location.store';
import { useOnboardingStore } from '../../src/stores/onboarding.store';
import { useOfflineSyncStore } from '../../src/stores/offlineSync.store';
import { useUnreadStore } from '../../src/stores/unread.store';
import { AppErrorBoundary } from '../../src/components/common/AppErrorBoundary';
import { ServerWakeBanner } from '../../src/components/common/ServerWakeBanner';
import { initMobileSentry } from '../../src/services/telemetry';
import { theme } from '../../src/theme';
import { ActivityIndicator, View, StyleSheet, AppState } from 'react-native';
import { api } from '../../src/services/api';

const PRESENCE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

export default function AppLayout() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuthStore();
  const { hasLocation } = useLocationStore();
  const { hasCompletedOnboarding, loadOnboardingState } = useOnboardingStore();
  const { refreshPendingCount, flushOfflineQueue } = useOfflineSyncStore();
  const refreshUnread = useUnreadStore((s) => s.refreshUnread);
  const router = useRouter();
  const segments = useSegments();

  // Initialize Sentry (if DSN configured) & load persisted onboarding state on mount
  useEffect(() => {
    initMobileSentry();
    loadOnboardingState();
    refreshPendingCount();
  }, []);

  // Deep-link push notification taps directly to chat, event, or beacon screen
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as any;
      if (data?.conversationId) {
        router.push(`/(app)/chat/${data.conversationId}` as any);
      } else if (data?.eventId) {
        router.push(`/(app)/event/${data.eventId}` as any);
      } else if (data?.screen === 'points') {
        router.push('/(app)/points' as any);
      }
    });
    return () => sub.remove();
  }, [router]);

  // Auto-flush queued offline workouts & poll unread count every 15s while active
  useEffect(() => {
    if (!isAuthenticated) return;
    flushOfflineQueue();
    refreshUnread();

    const unreadInterval = setInterval(() => {
      refreshUnread();
    }, 15_000);

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        flushOfflineQueue();
        refreshUnread();
      }
    });

    const netSub = NetInfo.addEventListener((netState) => {
      if (netState.isConnected && netState.isInternetReachable !== false) {
        flushOfflineQueue();
        refreshUnread();
      }
    });

    return () => {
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
