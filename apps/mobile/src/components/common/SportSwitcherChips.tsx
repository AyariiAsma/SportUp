import React from 'react';
import { ScrollView, TouchableOpacity, Text, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SPORT_LIST, type SportConfig } from '@sportup/shared';
import { theme } from '../../theme';

export interface DbSportOption {
  id: string;
  name: string;
  label: string;
  color?: string;
}

interface SportSwitcherChipsProps {
  /** Selected DB sportId or null/undefined for All */
  selectedSportId?: string | null;
  /** Optional DB sports list to map config id -> DB sportId */
  sports?: DbSportOption[];
  onSelect: (sportId: string | null, config: SportConfig | null) => void;
  showAll?: boolean;
}

export function SportSwitcherChips({
  selectedSportId,
  sports = [],
  onSelect,
  showAll = true,
}: SportSwitcherChipsProps) {
  const resolveDbId = (cfg: SportConfig): string => {
    const match = sports.find(
      (s) => s.name.toLowerCase() === cfg.id || s.id === cfg.id
    );
    return match ? match.id : cfg.id;
  };

  return (
    <View style={styles.wrapper}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.container}
      >
        {showAll && (
          <TouchableOpacity
            onPress={() => onSelect(null, null)}
            style={[
              styles.chip,
              !selectedSportId && styles.chipActive,
            ]}
          >
            <Ionicons
              name="apps"
              size={14}
              color={!selectedSportId ? '#FFFFFF' : theme.colors.textMuted}
            />
            <Text
              style={[
                styles.label,
                !selectedSportId && styles.labelActive,
              ]}
            >
              All Sports
            </Text>
          </TouchableOpacity>
        )}

        {SPORT_LIST.map((cfg) => {
          const targetId = resolveDbId(cfg);
          const isActive =
            selectedSportId === targetId || selectedSportId === cfg.id;

          return (
            <TouchableOpacity
              key={cfg.id}
              onPress={() => onSelect(targetId, cfg)}
              style={[
                styles.chip,
                isActive && {
                  backgroundColor: cfg.color,
                  borderColor: cfg.color,
                },
              ]}
            >
              <Ionicons
                name={cfg.icon as any}
                size={14}
                color={isActive ? '#FFFFFF' : cfg.color}
              />
              <Text
                style={[
                  styles.label,
                  isActive && styles.labelActive,
                ]}
              >
                {cfg.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: 8,
  },
  container: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.surfaceElevated,
  },
  chipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  label: {
    fontSize: 13,
    fontFamily: theme.typography.fontFamily.medium,
    color: theme.colors.textSecondary,
  },
  labelActive: {
    color: '#FFFFFF',
    fontFamily: theme.typography.fontFamily.semiBold,
  },
});
