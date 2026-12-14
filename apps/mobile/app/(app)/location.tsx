import { View, Text, StyleSheet, SafeAreaView, Alert, Switch } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { ActivityVisibility } from '@sportup/shared';
import { theme } from '../../src/theme';
import { StickyActionBar, ActivityVisibilityPicker } from '../../src/components/common';
import { useLocationStore } from '../../src/stores/location.store';
import { privacyService } from '../../src/services/privacy.service';
import { trackTelemetryEvent } from '../../src/services/telemetry';
import { useState } from 'react';

export default function LocationScreen() {
  const router = useRouter();
  const setLocation = useLocationStore((state) => state.setLocation);
  const [isLoading, setIsLoading] = useState(false);
  const [autoPrivacyZone, setAutoPrivacyZone] = useState(true);
  const [defaultVisibility, setDefaultVisibility] = useState<ActivityVisibility>(
    ActivityVisibility.PUBLIC
  );

  const persistPrivacyPreferences = async (lat?: number, lng?: number) => {
    try {
      await privacyService.updatePrivacySettings({
        autoPrivacyZone,
        defaultActivityVisibility: defaultVisibility,
      });

      if (autoPrivacyZone && lat != null && lng != null) {
        const existing = await privacyService.getPrivacyZones();
        if (existing.length === 0) {
          await privacyService.createPrivacyZone({
            name: 'Home',
            lat,
            lng,
            radiusMeters: 500,
          });
        }
      }

      trackTelemetryEvent('onboarding_privacy_configured', {
        autoPrivacyZone,
        defaultVisibility,
      });
      trackTelemetryEvent('onboarding_completed');
    } catch {
      // Non-blocking fallback so user still enters the app
    }
  };

  const requestLocation = async () => {
    setIsLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== 'granted') {
        Alert.alert(
          'Permission Denied',
          'We need your location to show nearby sports events. You can enter a city manually.'
        );
        setIsLoading(false);
        return;
      }

      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const geocode = await Location.reverseGeocodeAsync({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      });

      const city = geocode[0]?.city || geocode[0]?.region || 'Unknown Location';

      setLocation(location.coords.latitude, location.coords.longitude, city);
      await persistPrivacyPreferences(
        location.coords.latitude,
        location.coords.longitude
      );
      router.replace('/(app)/welcome-pack' as any);
    } catch {
      Alert.alert('Error', 'Could not fetch location. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const skipLocation = async () => {
    setIsLoading(true);
    setLocation(48.8566, 2.3522, 'Paris (Default)');
    await persistPrivacyPreferences();
    setIsLoading(false);
    router.replace('/(app)/welcome-pack' as any);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.icon}>📍</Text>
          <Text style={styles.title}>Location & Privacy</Text>
          <Text style={styles.subtitle}>
            Discover nearby events and athletes while keeping your home coordinates protected.
          </Text>
        </View>

        <View style={styles.privacyCard}>
          <View style={styles.privacyHeader}>
            <Ionicons name="shield-checkmark" size={20} color={theme.colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.privacyTitle}>Auto Home Privacy Zone (500m)</Text>
              <Text style={styles.privacySub}>
                Hides the start and end of public routes around your home location.
              </Text>
            </View>
            <Switch
              value={autoPrivacyZone}
              onValueChange={setAutoPrivacyZone}
              trackColor={{ true: theme.colors.primary }}
            />
          </View>

          <View style={styles.divider} />

          <ActivityVisibilityPicker
            label="Default Activity Visibility"
            value={defaultVisibility}
            onChange={setDefaultVisibility}
          />
        </View>
      </View>

      <StickyActionBar
        primaryButton={{
          label: 'Use My Location',
          onPress: requestLocation,
          isLoading,
        }}
        secondaryButton={{
          label: "I'll enter a city later",
          onPress: skipLocation,
          variant: 'ghost',
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    flex: 1,
    padding: theme.spacing.xl,
    justifyContent: 'center',
    gap: theme.spacing.lg,
  },
  hero: {
    alignItems: 'center',
  },
  icon: {
    fontSize: 56,
    marginBottom: theme.spacing.md,
  },
  title: {
    fontSize: theme.typography.size.xxl,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
    textAlign: 'center',
    marginBottom: theme.spacing.sm,
  },
  subtitle: {
    fontSize: theme.typography.size.md,
    fontFamily: theme.typography.fontFamily.regular,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  privacyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 14,
  },
  privacyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  privacyTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  privacySub: {
    color: theme.colors.textMuted,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
});
