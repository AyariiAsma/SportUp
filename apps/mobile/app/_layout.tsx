import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Stack } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authService } from '../src/services/auth.service';
import { AppErrorBoundary } from '../src/components/common/AppErrorBoundary';
import { theme } from '../src/theme';

const queryClient = new QueryClient();

export default function RootLayout() {
  const [fatalJsError, setFatalJsError] = useState<string | null>(null);

  useEffect(() => {
    const errorUtils = (globalThis as any).ErrorUtils;
    const prevHandler = errorUtils?.getGlobalHandler?.();
    if (errorUtils?.setGlobalHandler) {
      errorUtils.setGlobalHandler((error: any, isFatal?: boolean) => {
        if (isFatal) {
          setFatalJsError(error?.message || String(error));
        }
        if (prevHandler) {
          prevHandler(error, isFatal);
        }
      });
    }

    authService.initializeAuth().catch((err) => {
      console.error('initializeAuth failed:', err);
    });

    return () => {
      if (errorUtils?.setGlobalHandler && prevHandler) {
        errorUtils.setGlobalHandler(prevHandler);
      }
    };
  }, []);

  if (fatalJsError) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>Startup Error</Text>
        <Text style={styles.errorText} selectable>{fatalJsError}</Text>
        <TouchableOpacity style={styles.retryBtn} onPress={() => setFatalJsError(null)}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <Stack screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background }
        }}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="(app)" options={{ headerShown: false }} />
        </Stack>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 12,
  },
  errorText: {
    color: '#ff9e9e',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 20,
  },
  retryBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryText: {
    color: '#fff',
    fontWeight: '700',
  },
});
