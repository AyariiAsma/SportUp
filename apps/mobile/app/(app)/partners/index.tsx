import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Ionicons } from '@expo/vector-icons';
import type { PartnerLevel } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { partnerService, type PartnerRequestItem } from '../../../src/services/partner.service';
import { sportService } from '../../../src/services/sport.service';
import { useLocationStore } from '../../../src/stores/location.store';
import { SportSwitcherChips } from '../../../src/components/common/SportSwitcherChips';
import { Button } from '../../../src/components/common/Button';
import MapView, { Marker, Callout } from '../../../src/components/common/MapView';

const LEVELS: Array<{ key: PartnerLevel | null; label: string }> = [
  { key: null, label: 'All Levels' },
  { key: 'BEGINNER', label: 'Beginner' },
  { key: 'INTERMEDIATE', label: 'Intermediate' },
  { key: 'ADVANCED', label: 'Advanced' },
  { key: 'ELITE', label: 'Elite' },
];

export default function PartnersBrowseScreen() {
  const router = useRouter();
  const { latitude, longitude } = useLocationStore();
  const [selectedSportId, setSelectedSportId] = useState<string | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<PartnerLevel | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [page, setPage] = useState(1);

  const { data: sports = [] } = useQuery({
    queryKey: ['sports'],
    queryFn: () => sportService.getSports(),
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['partners', selectedSportId, selectedLevel, latitude, longitude, page],
    queryFn: () =>
      partnerService.list({
        sportId: selectedSportId,
        level: selectedLevel,
        lat: latitude,
        lng: longitude,
        radiusKm: 50,
        page,
        limit: 20,
      }),
  });

  const { data: suggestions = [] } = useQuery({
    queryKey: ['partners', 'suggestions'],
    queryFn: () => partnerService.getSuggestions(),
  });

  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;

  const renderCard = ({ item }: { item: PartnerRequestItem }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => router.push(`/(app)/partners/${item.id}` as any)}
      activeOpacity={0.85}
    >
      <View style={styles.cardTop}>
        <View style={[styles.sportBadge, { borderColor: item.sport.color }]}>
          <Text style={[styles.sportBadgeText, { color: item.sport.color }]}>
            {item.sport.label}
          </Text>
        </View>
        <View style={styles.levelBadge}>
          <Text style={styles.levelBadgeText}>{item.level}</Text>
        </View>
        <View style={[styles.statusBadge, item.status === 'FULL' && { backgroundColor: 'rgba(243,156,18,0.18)' }]}>
          <Text style={[styles.statusText, item.status === 'FULL' && { color: theme.colors.warning }]}>
            {item.acceptedCount}/{item.maxPartners}
          </Text>
        </View>
      </View>

      <Text style={styles.cardTitle}>{item.title}</Text>

      <View style={styles.metaRow}>
        <Ionicons name="person-outline" size={13} color={theme.colors.textMuted} />
        <Text style={styles.metaText}>{item.author.name}</Text>
        <Ionicons name="calendar-outline" size={13} color={theme.colors.primary} style={{ marginLeft: 8 }} />
        <Text style={styles.metaText}>{format(new Date(item.scheduledAt), 'MMM d • h:mm a')}</Text>
      </View>

      <View style={styles.metaRow}>
        <Ionicons name="location-outline" size={13} color={theme.colors.secondary} />
        <Text style={styles.metaText} numberOfLines={1}>
          {item.locationName}
          {item.distanceKm != null ? ` (${item.distanceKm} km)` : ''}
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Find Partners</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => setViewMode((m) => (m === 'list' ? 'map' : 'list'))}
          >
            <Ionicons name={viewMode === 'list' ? 'map-outline' : 'list-outline'} size={20} color={theme.colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.createBtn}
            onPress={() => router.push('/(app)/partners/create' as any)}
          >
            <Ionicons name="add" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Sport Filter */}
      <SportSwitcherChips
        selectedSportId={selectedSportId}
        sports={sports}
        onSelect={(id) => {
          setSelectedSportId(id);
          setPage(1);
        }}
      />

      {/* Level Filter */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ maxHeight: 42 }}
        contentContainerStyle={styles.levelScroll}
      >
        {LEVELS.map((l) => {
          const active = selectedLevel === l.key;
          return (
            <TouchableOpacity
              key={l.label}
              style={[styles.levelChip, active && styles.levelChipActive]}
              onPress={() => {
                setSelectedLevel(l.key);
                setPage(1);
              }}
            >
              <Text style={[styles.levelChipText, active && styles.levelChipTextActive]}>
                {l.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={44} color={theme.colors.textMuted} />
          <Text style={styles.emptyText}>Could not load partner requests.</Text>
          <Button title="Retry" variant="outline" onPress={() => refetch()} />
        </View>
      ) : viewMode === 'map' ? (
        <MapView
          style={{ flex: 1 }}
          initialRegion={{
            latitude: latitude || 36.8065,
            longitude: longitude || 10.1815,
            latitudeDelta: 0.15,
            longitudeDelta: 0.15,
          }}
        >
          {items.map((item) => (
            <Marker
              key={item.id}
              coordinate={{ latitude: item.lat, longitude: item.lng }}
              pinColor={item.sport.color || theme.colors.primary}
            >
              <Callout onPress={() => router.push(`/(app)/partners/${item.id}` as any)}>
                <View style={{ maxWidth: 200, padding: 4 }}>
                  <Text style={{ fontWeight: '700' }}>{item.title}</Text>
                  <Text style={{ fontSize: 12 }}>{item.sport.label} • {item.level}</Text>
                </View>
              </Callout>
            </Marker>
          ))}
        </MapView>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={isLoading} onRefresh={() => { void refetch(); }} tintColor={theme.colors.primary} />
          }
          ListHeaderComponent={
            suggestions.length > 0 ? (
              <View style={styles.suggestSection}>
                <Text style={styles.sectionLabel}>SUGGESTED MATCHES</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  {suggestions.map((s) => (
                    <TouchableOpacity
                      key={s.id}
                      style={styles.suggestCard}
                      onPress={() => router.push(`/(app)/partners/${s.id}` as any)}
                    >
                      <Text style={styles.suggestScore}>{s.matchScore ?? 0}% match</Text>
                      <Text style={styles.suggestTitle} numberOfLines={1}>{s.title}</Text>
                      <Text style={styles.suggestMeta}>
                        {s.sport.label}{s.distanceKm != null ? ` • ${s.distanceKm} km` : ''}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="people-outline" size={48} color={theme.colors.textMuted} />
              <Text style={styles.emptyText}>No partner requests match your filters.</Text>
              <Button title="Create Request" onPress={() => router.push('/(app)/partners/create' as any)} />
            </View>
          }
          ListFooterComponent={
            totalPages > 1 ? (
              <View style={styles.pagination}>
                <Button
                  title="Prev"
                  variant="outline"
                  disabled={page <= 1}
                  onPress={() => setPage((p) => Math.max(1, p - 1))}
                />
                <Text style={styles.pageText}>{page} / {totalPages}</Text>
                <Button
                  title="Next"
                  variant="outline"
                  disabled={page >= totalPages}
                  onPress={() => setPage((p) => p + 1)}
                />
              </View>
            ) : undefined
          }
        />
      )}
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
  title: {
    fontSize: 20,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelScroll: { paddingHorizontal: 16, gap: 8, alignItems: 'center', paddingBottom: 6 },
  levelChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.surfaceElevated,
  },
  levelChipActive: { backgroundColor: theme.colors.secondary, borderColor: theme.colors.secondary },
  levelChipText: { color: theme.colors.textSecondary, fontSize: 12 },
  levelChipTextActive: { color: '#fff', fontWeight: '600' },
  listContent: { padding: 16, gap: 12, paddingBottom: 40 },
  suggestSection: { marginBottom: 8 },
  sectionLabel: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 8,
  },
  suggestCard: {
    width: 190,
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.primary,
  },
  suggestScore: { color: theme.colors.primary, fontSize: 11, fontWeight: '700', marginBottom: 4 },
  suggestTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '600' },
  suggestMeta: { color: theme.colors.textMuted, fontSize: 12, marginTop: 4 },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.surfaceElevated,
    gap: 8,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sportBadge: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  sportBadgeText: { fontSize: 11, fontWeight: '700' },
  levelBadge: { backgroundColor: theme.colors.background, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  levelBadgeText: { color: theme.colors.textSecondary, fontSize: 11 },
  statusBadge: { marginLeft: 'auto', backgroundColor: 'rgba(46,204,113,0.18)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  statusText: { color: theme.colors.success, fontSize: 11, fontWeight: '700' },
  cardTitle: { color: theme.colors.text, fontSize: 16, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { color: theme.colors.textSecondary, fontSize: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emptyText: { color: theme.colors.textMuted, fontSize: 14, textAlign: 'center' },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, paddingTop: 12 },
  pageText: { color: theme.colors.textSecondary, fontSize: 13 },
});
