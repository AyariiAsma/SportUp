import React, { useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatPace } from '@sportup/shared';
import { theme } from '../../theme';

const { width: SCREEN_W } = Dimensions.get('window');

interface PRCelebrationModalProps {
  visible: boolean;
  pointsAwarded?: number;
  personalRecords: Array<{ type: string; value: number; isNew?: boolean }>;
  badges: Array<{ badgeKey: string; title: string; description: string }>;
  onViewDetails: () => void;
  onClose: () => void;
}

const PARTICLE_COLORS = ['#FF5A36', '#FBBF24', '#2AB7CA', '#22C55E', '#EC4899', '#A855F7'];

export function PRCelebrationModal({
  visible,
  pointsAwarded = 0,
  personalRecords,
  badges,
  onViewDetails,
  onClose,
}: PRCelebrationModalProps) {
  const scaleAnim = useRef(new Animated.Value(0.6)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const confettiAnims = useRef(
    Array.from({ length: 12 }, () => ({
      progress: new Animated.Value(0),
      xOffset: (Math.random() - 0.5) * (SCREEN_W * 0.72),
      yDrop: 120 + Math.random() * 140,
      rotate: `${Math.round((Math.random() - 0.5) * 320)}deg`,
    }))
  ).current;

  useEffect(() => {
    if (!visible) return;
    scaleAnim.setValue(0.5);
    glowAnim.setValue(0);
    confettiAnims.forEach((c) => c.progress.setValue(0));

    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 5,
        tension: 90,
        useNativeDriver: true,
      }),
      Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
          Animated.timing(glowAnim, { toValue: 0, duration: 900, useNativeDriver: true }),
        ])
      ),
      Animated.stagger(
        45,
        confettiAnims.map((c) =>
          Animated.timing(c.progress, {
            toValue: 1,
            duration: 1200,
            useNativeDriver: true,
          })
        )
      ),
    ]).start();
  }, [visible, scaleAnim, glowAnim, confettiAnims]);

  const formatPrVal = (type: string, value: number) => {
    if (type === 'LONGEST_DISTANCE') return `${value.toFixed(2)} km`;
    if (type === 'FASTEST_PACE') return `${formatPace(value)} /km`;
    const mins = Math.floor(value / 60);
    const secs = Math.floor(value % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        {/* Burst Particles */}
        <View style={styles.confettiLayer} pointerEvents="none">
          {confettiAnims.map((c, i) => (
            <Animated.View
              key={i}
              style={[
                styles.confettiDot,
                {
                  backgroundColor: PARTICLE_COLORS[i % PARTICLE_COLORS.length],
                  opacity: c.progress.interpolate({
                    inputRange: [0, 0.2, 1],
                    outputRange: [0, 1, 0],
                  }),
                  transform: [
                    {
                      translateX: c.progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, c.xOffset],
                      }),
                    },
                    {
                      translateY: c.progress.interpolate({
                        inputRange: [0, 0.35, 1],
                        outputRange: [0, -80, c.yDrop],
                      }),
                    },
                    {
                      scale: c.progress.interpolate({
                        inputRange: [0, 0.5, 1],
                        outputRange: [0.4, 1.3, 0.7],
                      }),
                    },
                  ],
                },
              ]}
            />
          ))}
        </View>

        <Animated.View style={[styles.card, { transform: [{ scale: scaleAnim }] }]}>
          <Animated.View
            style={[
              styles.trophyBadge,
              {
                transform: [
                  {
                    scale: glowAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 1.09],
                    }),
                  },
                ],
              },
            ]}
          >
            <Ionicons name="trophy" size={42} color="#FBBF24" />
          </Animated.View>

          <Text style={styles.title}>
            {personalRecords.length > 0 ? 'New Personal Record!' : 'Achievement Unlocked!'}
          </Text>
          <Text style={styles.subtitle}>
            Your hard work just paid off{pointsAwarded > 0 ? ` · +${pointsAwarded} pts` : ''}
          </Text>

          {personalRecords.length > 0 && (
            <View style={styles.listSection}>
              {personalRecords.map((pr, idx) => (
                <View key={`${pr.type}-${idx}`} style={styles.rewardRow}>
                  <Ionicons name="flash" size={18} color="#FBBF24" />
                  <Text style={styles.rewardLabel}>{pr.type.replace(/_/g, ' ')}</Text>
                  <Text style={styles.rewardValue}>{formatPrVal(pr.type, pr.value)}</Text>
                </View>
              ))}
            </View>
          )}

          {badges.length > 0 && (
            <View style={styles.listSection}>
              {badges.map((b) => (
                <View key={b.badgeKey} style={styles.rewardRow}>
                  <Ionicons name="medal" size={18} color={theme.colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rewardLabel}>{b.title}</Text>
                    <Text style={styles.rewardSub}>{b.description}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          <TouchableOpacity style={styles.primaryBtn} onPress={onViewDetails}>
            <Text style={styles.primaryBtnText}>View Breakdown</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={onClose}>
            <Text style={styles.secondaryBtnText}>Done</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 8, 15, 0.86)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  confettiLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confettiDot: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: theme.colors.surface,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 90, 54, 0.35)',
  },
  trophyBadge: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    borderWidth: 2,
    borderColor: 'rgba(251, 191, 36, 0.45)',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: theme.colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  listSection: {
    width: '100%',
    gap: 8,
    marginBottom: 14,
  },
  rewardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.04)',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  rewardLabel: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  rewardSub: {
    color: theme.colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  rewardValue: {
    color: '#FBBF24',
    fontSize: 14,
    fontWeight: '800',
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryBtn: {
    paddingVertical: 12,
    marginTop: 4,
  },
  secondaryBtnText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
});
