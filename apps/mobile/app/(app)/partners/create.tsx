import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { getSportConfig, type PartnerLevel } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { TextInput } from '../../../src/components/common/TextInput';
import { Button } from '../../../src/components/common/Button';
import { SportSwitcherChips } from '../../../src/components/common/SportSwitcherChips';
import { sportService } from '../../../src/services/sport.service';
import { partnerService } from '../../../src/services/partner.service';
import { useLocationStore } from '../../../src/stores/location.store';

const LEVELS: PartnerLevel[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ELITE'];

export default function CreatePartnerRequestScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { latitude, longitude, city } = useLocationStore();

  const { data: sports = [] } = useQuery({
    queryKey: ['sports'],
    queryFn: () => sportService.getSports(),
  });

  const [sportId, setSportId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [locationName, setLocationName] = useState(city || 'Lac 1');
  const [level, setLevel] = useState<PartnerLevel>('INTERMEDIATE');
  const [maxPartners, setMaxPartners] = useState('1');
  const [hoursAhead, setHoursAhead] = useState('24');
  const [metadata, setMetadata] = useState<Record<string, unknown>>({});

  useEffect(() => {
    if (sports.length > 0 && !sportId) {
      setSportId(sports[0].id);
    }
  }, [sports, sportId]);

  const sportObj = sports.find((s) => s.id === sportId);
  const sportConfig = getSportConfig(sportObj?.name || sportId);

  const createMutation = useMutation({
    mutationFn: () => {
      const scheduledAt = new Date(
        Date.now() + (parseInt(hoursAhead, 10) || 24) * 3600_000
      ).toISOString();
      return partnerService.create({
        sportId,
        title: title.trim(),
        description: description.trim() || undefined,
        scheduledAt,
        locationName: locationName.trim(),
        city: city || undefined,
        lat: latitude ?? 36.8065,
        lng: longitude ?? 10.1815,
        level,
        maxPartners: Math.max(1, parseInt(maxPartners, 10) || 1),
        metadata,
      });
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['partners'] });
      router.replace(`/(app)/partners/${created.id}` as any);
    },
    onError: (err: any) => {
      Alert.alert('Error', err?.response?.data?.message || 'Could not create partner request');
    },
  });

  const handleSubmit = () => {
    if (title.trim().length < 3) {
      Alert.alert('Validation', 'Title must be at least 3 characters.');
      return;
    }
    if (!sportId) {
      Alert.alert('Validation', 'Please select a sport.');
      return;
    }
    createMutation.mutate();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Find a Training Partner</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Sport</Text>
        <SportSwitcherChips
          showAll={false}
          selectedSportId={sportId}
          sports={sports}
          onSelect={(id) => {
            if (id) {
              setSportId(id);
              setMetadata({});
            }
          }}
        />

        <TextInput
          label="Title"
          placeholder={`e.g. Morning ${sportConfig.name} session`}
          value={title}
          onChangeText={setTitle}
        />

        <TextInput
          label="Location"
          placeholder="Park, court, pool, or neighborhood"
          value={locationName}
          onChangeText={setLocationName}
        />

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <TextInput
              label="Max Partners"
              keyboardType="numeric"
              value={maxPartners}
              onChangeText={setMaxPartners}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextInput
              label="Starts in (hours)"
              keyboardType="numeric"
              value={hoursAhead}
              onChangeText={setHoursAhead}
            />
          </View>
        </View>

        <Text style={styles.label}>Skill Level</Text>
        <View style={styles.chipRow}>
          {LEVELS.map((l) => {
            const active = level === l;
            return (
              <TouchableOpacity
                key={l}
                onPress={() => setLevel(l)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{l}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {sportConfig.partnerFields.length > 0 && (
          <View style={{ marginTop: 12 }}>
            <Text style={styles.label}>{sportConfig.name} Preferences</Text>
            {sportConfig.partnerFields.map((field) => {
              const val = metadata[field.key];
              if (field.type === 'select' && field.options) {
                return (
                  <View key={field.key} style={{ marginBottom: 10 }}>
                    <Text style={styles.subLabel}>{field.label}</Text>
                    <View style={styles.chipRow}>
                      {field.options.map((opt) => {
                        const active = val === opt;
                        return (
                          <TouchableOpacity
                            key={opt}
                            onPress={() => setMetadata((m) => ({ ...m, [field.key]: opt }))}
                            style={[styles.chip, active && { backgroundColor: sportConfig.color, borderColor: sportConfig.color }]}
                          >
                            <Text style={[styles.chipText, active && { color: '#fff' }]}>{opt}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                );
              }
              return (
                <TextInput
                  key={field.key}
                  label={field.unit ? `${field.label} (${field.unit})` : field.label}
                  placeholder={field.placeholder}
                  keyboardType={field.type === 'number' ? 'numeric' : 'default'}
                  value={val != null ? String(val) : ''}
                  onChangeText={(txt) =>
                    setMetadata((m) => ({
                      ...m,
                      [field.key]: field.type === 'number' && txt !== '' ? Number(txt) : txt,
                    }))
                  }
                />
              );
            })}
          </View>
        )}

        <TextInput
          label="Notes (optional)"
          placeholder="Pace, gear, or meeting point details..."
          multiline
          numberOfLines={3}
          value={description}
          onChangeText={setDescription}
        />

        <View style={{ marginTop: 16 }}>
          <Button
            title={createMutation.isPending ? 'Posting...' : 'Post Partner Request'}
            onPress={handleSubmit}
            disabled={createMutation.isPending}
          />
        </View>
      </ScrollView>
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
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '700' },
  scroll: { padding: 16, gap: 10, paddingBottom: 40 },
  label: { color: theme.colors.textSecondary, fontSize: 13, fontWeight: '600', marginTop: 4 },
  subLabel: { color: theme.colors.textMuted, fontSize: 12, marginBottom: 6 },
  row: { flexDirection: 'row', gap: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.surfaceElevated,
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { color: theme.colors.textSecondary, fontSize: 12 },
  chipTextActive: { color: '#fff', fontWeight: '700' },
});
