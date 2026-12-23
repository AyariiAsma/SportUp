import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { haversineDistance, SportActivityType } from '@sportup/shared';
import MapView, { Marker, Polyline } from '../../../src/components/common/MapView';
import { theme } from '../../../src/theme';
import { routeBuilderService } from '../../../src/services/routeBuilder.service';
import { AppTextInput, StickyActionBar } from '../../../src/components/common';

export default function RouteBuilderScreen() {
  const router = useRouter();
  const qc = useQueryClient();

  const [waypoints, setWaypoints] = useState<Array<{ latitude: number; longitude: number }>>([]);
  const [routeName, setRouteName] = useState('');
  const [sportType, setSportType] = useState<SportActivityType>(SportActivityType.RUN);

  const { data, isLoading } = useQuery({
    queryKey: ['custom-routes'],
    queryFn: () => routeBuilderService.listRoutes(),
  });

  const isPremium = Boolean(data?.isPremium);
  const savedRoutes = data?.routes ?? [];

  const totalKm = useMemo(() => {
    let meters = 0;
    for (let i = 1; i < waypoints.length; i++) {
      meters += haversineDistance(
        waypoints[i - 1].latitude,
        waypoints[i - 1].longitude,
        waypoints[i].latitude,
        waypoints[i].longitude
      );
    }
    return parseFloat((meters / 1000).toFixed(2));
  }, [waypoints]);

  const createMutation = useMutation({
    mutationFn: () =>
      routeBuilderService.createRoute({
        name: routeName.trim(),
        sportType,
        targetPaceSec: 330,
        waypoints,
      }),
    onSuccess: () => {
      setRouteName('');
      setWaypoints([]);
      qc.invalidateQueries({ queryKey: ['custom-routes'] });
      Alert.alert('Saved!', 'Custom route saved with GPX export ready.');
    },
    onError: (err: any) => {
      Alert.alert(
        err?.response?.data?.code === 'PREMIUM_REQUIRED' ? 'SportUp Pro Required' : 'Error',
        err?.response?.data?.message || 'Could not save route.'
      );
    },
  });

  const handleExportRoute = async (id: string, name: string) => {
    try {
      const gpx = await routeBuilderService.exportGpx(id);
      if (await Sharing.isAvailableAsync()) {
        const f = new File(Paths.cache, `route-${id}.gpx`);
        f.write(gpx);
        await Sharing.shareAsync(f.uri, {
          mimeType: 'application/gpx+xml',
          dialogTitle: `Export ${name} GPX`,
        });
      } else {
        Alert.alert('GPX Ready', `${name}.gpx generated cleanly.`);
      }
    } catch {
      Alert.alert('Export Error', 'SportUp Pro is required to export planned GPX routes.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Route Builder Extras</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {!isPremium && (
          <TouchableOpacity
            style={styles.proBanner}
            onPress={() => router.push('/(app)/premium' as any)}
          >
            <Ionicons name="sparkles" size={18} color="#FBBF24" />
            <View style={{ flex: 1 }}>
              <Text style={styles.proBannerTitle}>Optional SportUp Pro Feature</Text>
              <Text style={styles.proBannerSub}>
                Preview tapping waypoints below. Upgrade to save unlimited planned routes & export GPX.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.primary} />
          </TouchableOpacity>
        )}

        <View style={styles.mapCard}>
          <MapView
            style={styles.map as any}
            initialRegion={{
              latitude: 36.8065,
              longitude: 10.1815,
              latitudeDelta: 0.04,
              longitudeDelta: 0.04,
            }}
            onPress={(e: any) => {
              const coord = e?.nativeEvent?.coordinate;
              if (coord) {
                setWaypoints((prev) => [...prev, { latitude: coord.latitude, longitude: coord.longitude }]);
              }
            }}
          >
            {waypoints.length >= 2 && (
              <Polyline coordinates={waypoints} strokeColor={theme.colors.primary} strokeWidth={4} />
            )}
            {waypoints.map((pt, idx) => (
              <Marker
                key={idx}
                coordinate={pt}
                pinColor={idx === 0 ? 'green' : idx === waypoints.length - 1 ? 'red' : '#FF5A36'}
              />
            ))}
          </MapView>
          <View style={styles.mapToolbar}>
            <Text style={styles.distBadge}>
              {waypoints.length} pts · {totalKm.toFixed(2)} km (~{Math.round(totalKm * 5.5)} min)
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                onPress={() => setWaypoints((p) => p.slice(0, -1))}
                disabled={waypoints.length === 0}
              >
                <Text style={styles.toolLink}>Undo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setWaypoints([])}
                disabled={waypoints.length === 0}
              >
                <Text style={styles.toolLink}>Clear</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.formCard}>
          <AppTextInput
            label="Route Name"
            placeholder="e.g. Corniche Tempo Loop"
            value={routeName}
            onChangeText={setRouteName}
          />
          <View style={styles.sportRow}>
            {[SportActivityType.RUN, SportActivityType.TRAIL_RUN, SportActivityType.RIDE].map((s) => (
              <TouchableOpacity
                key={s}
                style={[styles.sportChip, sportType === s && styles.sportChipActive]}
                onPress={() => setSportType(s)}
              >
                <Text style={[styles.sportChipText, sportType === s && styles.sportChipTextActive]}>
                  {s}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <Text style={styles.sectionTitle}>Saved Routes ({savedRoutes.length})</Text>
        {isLoading ? (
          <ActivityIndicator color={theme.colors.primary} />
        ) : savedRoutes.length === 0 ? (
          <Text style={styles.emptyText}>No saved custom routes yet.</Text>
        ) : (
          savedRoutes.map((rt) => (
            <View key={rt.id} style={styles.savedRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.savedName}>{rt.name}</Text>
                <Text style={styles.savedMeta}>
                  {rt.sportType} · {rt.distanceKm.toFixed(2)} km
                </Text>
              </View>
              <TouchableOpacity onPress={() => handleExportRoute(rt.id, rt.name)} style={styles.iconAction}>
                <Ionicons name="download-outline" size={18} color={theme.colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  await routeBuilderService.deleteRoute(rt.id);
                  qc.invalidateQueries({ queryKey: ['custom-routes'] });
                }}
                style={styles.iconAction}
              >
                <Ionicons name="trash-outline" size={18} color={theme.colors.textMuted} />
              </TouchableOpacity>
            </View>
          ))
        )}
      </ScrollView>

      <StickyActionBar
        secondaryButton={{
          title: 'Cancel',
          variant: 'outline',
          onPress: () => router.back(),
        }}
        primaryButton={
          isPremium
            ? {
                title: 'Save Route',
                disabled: waypoints.length < 2 || routeName.trim().length < 2 || createMutation.isPending,
                isLoading: createMutation.isPending,
                onPress: () => createMutation.mutate(),
              }
            : {
                title: 'Unlock SportUp Pro',
                onPress: () => router.push('/(app)/premium' as any),
              }
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '800' },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  proBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 90, 54, 0.12)',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 90, 54, 0.3)',
  },
  proBannerTitle: { color: theme.colors.text, fontSize: 13, fontWeight: '800' },
  proBannerSub: { color: theme.colors.textSecondary, fontSize: 11, marginTop: 2 },
  mapCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  map: { width: '100%', height: 220 },
  mapToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  distBadge: { color: theme.colors.text, fontSize: 12, fontWeight: '700' },
  toolLink: { color: theme.colors.primary, fontSize: 12, fontWeight: '700' },
  formCard: { gap: 10 },
  sportRow: { flexDirection: 'row', gap: 8 },
  sportChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
  },
  sportChipActive: { backgroundColor: theme.colors.primary },
  sportChipText: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '700' },
  sportChipTextActive: { color: '#fff' },
  sectionTitle: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginTop: 6,
  },
  emptyText: { color: theme.colors.textMuted, fontSize: 13, fontStyle: 'italic' },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  savedName: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  savedMeta: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  iconAction: { padding: 6 },
});
