import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../theme';

export interface PointsLineItemView {
  id?: string;
  ruleKey: string;
  label: string;
  points: number;
}

interface PointsBreakdownCardProps {
  totalPoints: number;
  lineItems: PointsLineItemView[];
  sportLabel?: string;
  sportColor?: string;
  onPressHowItWorks?: () => void;
  title?: string;
}

export function PointsBreakdownCard({
  totalPoints,
  lineItems,
  sportLabel,
  sportColor = theme.colors.primary,
  onPressHowItWorks,
  title = 'Points Earned Breakdown',
}: PointsBreakdownCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Ionicons name="sparkles" size={18} color={sportColor} />
          <Text style={styles.title}>{title}</Text>
        </View>
        {sportLabel ? (
          <View style={[styles.sportBadge, { borderColor: sportColor + '55', backgroundColor: sportColor + '18' }]}>
            <Text style={[styles.sportBadgeText, { color: sportColor }]}>{sportLabel}</Text>
          </View>
        ) : null}
      </View>

      {lineItems.length === 0 ? (
        <Text style={styles.emptyText}>
          No points awarded for this activity (minimum thresholds or anti-cheat rules apply).
        </Text>
      ) : (
        <View style={styles.lines}>
          {lineItems.map((item, idx) => {
            const isNeg = item.points < 0;
            return (
              <View key={item.id || `${item.ruleKey}-${idx}`} style={styles.lineRow}>
                <Text style={styles.lineLabel} numberOfLines={2}>
                  {item.label}
                </Text>
                <Text style={[styles.linePoints, isNeg && styles.linePointsNeg]}>
                  {isNeg ? item.points : `+${item.points}`}
                </Text>
              </View>
            );
          })}

          <View style={styles.divider} />

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={[styles.totalValue, { color: sportColor }]}>{totalPoints} pts</Text>
          </View>
        </View>
      )}

      {onPressHowItWorks ? (
        <TouchableOpacity onPress={onPressHowItWorks} style={styles.howBtn} activeOpacity={0.75}>
          <Ionicons name="information-circle-outline" size={15} color={theme.colors.secondary} />
          <Text style={styles.howText}>How points work</Text>
          <Ionicons name="chevron-forward" size={14} color={theme.colors.secondary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.typography.size.md,
    fontFamily: theme.typography.fontFamily.bold,
    fontWeight: '700',
  },
  sportBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
    borderWidth: 1,
  },
  sportBadgeText: {
    fontSize: 11,
    fontFamily: theme.typography.fontFamily.bold,
    fontWeight: '700',
  },
  emptyText: {
    color: theme.colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  lines: {
    gap: 8,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  lineLabel: {
    flex: 1,
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontFamily: theme.typography.fontFamily.regular,
  },
  linePoints: {
    color: '#4ADE80',
    fontSize: 14,
    fontFamily: theme.typography.fontFamily.bold,
    fontWeight: '700',
  },
  linePointsNeg: {
    color: theme.colors.error,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginVertical: 2,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalLabel: {
    color: theme.colors.text,
    fontSize: 15,
    fontFamily: theme.typography.fontFamily.bold,
    fontWeight: '700',
  },
  totalValue: {
    fontSize: 17,
    fontFamily: theme.typography.fontFamily.bold,
    fontWeight: '800',
  },
  howBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingTop: 4,
    alignSelf: 'flex-start',
  },
  howText: {
    color: theme.colors.secondary,
    fontSize: 12,
    fontFamily: theme.typography.fontFamily.semiBold,
    fontWeight: '600',
  },
});
