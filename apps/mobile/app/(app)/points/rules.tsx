import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { SPORT_LIST, SPORT_SCORING_CONFIG, type SportScoringId } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { pointsService } from '../../../src/services/points.service';

export default function PointsRulesScreen() {
  const router = useRouter();

  // Fetch from API so live server config stays authoritative, with shared fallback
  const { data: apiConfig } = useQuery({
    queryKey: ['points-rules'],
    queryFn: () => pointsService.getScoringRules(),
    staleTime: 600_000,
  });

  const config = apiConfig || SPORT_SCORING_CONFIG;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>How Points Work</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.introCard}>
          <Text style={styles.introTitle}>Fair, Per-Sport Scoring</Text>
          <Text style={styles.introText}>
            Points are calculated separately for each sport from verified activities and event attendance. Every point you earn has an itemised breakdown.
          </Text>
        </View>

        {(Object.keys(config) as SportScoringId[]).map((sportKey) => {
          const rule = config[sportKey];
          const uiSport = SPORT_LIST.find((s) => s.id === sportKey);
          const color = uiSport?.color || theme.colors.primary;
          const icon = uiSport?.icon || 'walk';

          return (
            <View key={sportKey} style={[styles.sportCard, { borderColor: color + '33' }]}>
              <View style={styles.sportHeader}>
                <View style={[styles.sportIconWrap, { backgroundColor: color + '20' }]}>
                  <Ionicons name={icon as any} size={20} color={color} />
                </View>
                <Text style={styles.sportTitle}>{rule.sportName}</Text>
              </View>

              {/* Base rule */}
              <View style={styles.block}>
                <Text style={styles.blockLabel}>BASE RULE</Text>
                <Text style={styles.baseText}>{rule.rulesExplanation.baseText}</Text>
              </View>

              {/* Bonuses */}
              <View style={styles.block}>
                <Text style={styles.blockLabel}>BONUSES</Text>
                {rule.rulesExplanation.bonusesText.map((b, idx) => (
                  <View key={idx} style={styles.bulletRow}>
                    <Ionicons name="add-circle-outline" size={14} color="#4ADE80" />
                    <Text style={styles.bulletText}>{b}</Text>
                  </View>
                ))}
              </View>

              {/* Anti-cheat */}
              <View style={styles.block}>
                <Text style={styles.blockLabel}>FAIR PLAY &amp; CAPS</Text>
                {rule.rulesExplanation.antiCheatText.map((a, idx) => (
                  <View key={idx} style={styles.bulletRow}>
                    <Ionicons name="shield-checkmark-outline" size={14} color={theme.colors.secondary} />
                    <Text style={styles.bulletText}>{a}</Text>
                  </View>
                ))}
              </View>

              {/* Level Thresholds Table */}
              <View style={styles.block}>
                <Text style={styles.blockLabel}>LEVEL THRESHOLDS</Text>
                <View style={styles.thresholdTable}>
                  <View style={styles.thresholdCell}>
                    <Text style={styles.lvlName}>Beginner</Text>
                    <Text style={styles.lvlVal}>{rule.levelThresholds.BEGINNER}+</Text>
                  </View>
                  <View style={styles.thresholdCell}>
                    <Text style={[styles.lvlName, { color: '#2AB7CA' }]}>Intermediate</Text>
                    <Text style={styles.lvlVal}>{rule.levelThresholds.INTERMEDIATE}+</Text>
                  </View>
                  <View style={styles.thresholdCell}>
                    <Text style={[styles.lvlName, { color: '#FF6B35' }]}>Advanced</Text>
                    <Text style={styles.lvlVal}>{rule.levelThresholds.ADVANCED}+</Text>
                  </View>
                  <View style={styles.thresholdCell}>
                    <Text style={[styles.lvlName, { color: '#FBBF24' }]}>Elite</Text>
                    <Text style={styles.lvlVal}>{rule.levelThresholds.ELITE}+</Text>
                  </View>
                </View>
              </View>
            </View>
          );
        })}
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
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  introCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: 16,
    gap: 6,
  },
  introTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  introText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  sportCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: 16,
    borderWidth: 1,
    gap: 12,
  },
  sportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sportIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '700',
  },
  block: { gap: 6 },
  blockLabel: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  baseText: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  bulletText: {
    flex: 1,
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  thresholdTable: {
    flexDirection: 'row',
    backgroundColor: theme.colors.background,
    borderRadius: 10,
    padding: 10,
    justifyContent: 'space-between',
  },
  thresholdCell: {
    alignItems: 'center',
    gap: 2,
  },
  lvlName: {
    color: '#4ADE80',
    fontSize: 11,
    fontWeight: '700',
  },
  lvlVal: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
});
