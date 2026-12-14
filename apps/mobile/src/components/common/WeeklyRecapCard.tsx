import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WeeklyRecapData } from '@sportup/shared';
import { theme } from '../../theme';

interface WeeklyRecapCardProps {
  recap: WeeklyRecapData;
  onPress?: () => void;
  onDismiss?: () => void;
}

export function WeeklyRecapCard({ recap, onPress, onDismiss }: WeeklyRecapCardProps) {
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={onPress ? 0.85 : 1}
    >
      <View style={styles.topRow}>
        <View style={styles.badgePill}>
          <Ionicons name="sparkles" size={13} color={theme.colors.primary} />
          <Text style={styles.badgeText}>WEEKLY RECAP</Text>
        </View>
        <View style={styles.topRight}>
          {recap.currentDayStreak > 0 && (
            <View style={styles.streakPill}>
              <Ionicons name="flame" size={12} color="#F59E0B" />
              <Text style={styles.streakText}>{recap.currentDayStreak}d streak</Text>
            </View>
          )}
          {onDismiss && (
            <TouchableOpacity onPress={onDismiss} hitSlop={8}>
              <Ionicons name="close" size={16} color={theme.colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <Text style={styles.headline}>{recap.headline}</Text>

      <View style={styles.metricsRow}>
        <View style={styles.metricItem}>
          <Text style={styles.metricVal}>{recap.distanceKm.toFixed(1)} km</Text>
          <Text style={styles.metricLabel}>Distance</Text>
        </View>
        <View style={styles.metricItem}>
          <Text style={styles.metricVal}>{recap.activitiesCount}</Text>
          <Text style={styles.metricLabel}>Activities</Text>
        </View>
        <View style={styles.metricItem}>
          <Text style={[styles.metricVal, { color: theme.colors.primary }]}>+{recap.pointsEarned}</Text>
          <Text style={styles.metricLabel}>Points</Text>
        </View>
        {recap.deltaPercent !== null && (
          <View style={styles.metricItem}>
            <Text
              style={[
                styles.metricVal,
                { color: recap.deltaPercent >= 0 ? theme.colors.success : theme.colors.warning },
              ]}
            >
              {recap.deltaPercent >= 0 ? '+' : ''}
              {recap.deltaPercent}%
            </Text>
            <Text style={styles.metricLabel}>vs Last Wk</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 90, 54, 0.3)',
    marginBottom: 14,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 90, 54, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: theme.colors.primary,
    letterSpacing: 0.6,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  streakText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#F59E0B',
  },
  headline: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: 12,
    lineHeight: 21,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  metricItem: {
    alignItems: 'flex-start',
  },
  metricVal: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.text,
  },
  metricLabel: {
    fontSize: 11,
    color: theme.colors.textMuted,
    marginTop: 2,
  },
});
