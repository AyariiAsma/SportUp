import React, { useEffect, useRef } from 'react';
import { Animated, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { theme } from '../../theme';

export function SkeletonBox({
  width = '100%',
  height = 16,
  borderRadius = 8,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.75, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: theme.colors.surfaceElevated,
          opacity,
        },
        style,
      ]}
    />
  );
}

export function FeedCardSkeleton() {
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <SkeletonBox width={40} height={40} borderRadius={20} />
        <View style={{ flex: 1, gap: 6 }}>
          <SkeletonBox width="48%" height={14} />
          <SkeletonBox width="28%" height={10} />
        </View>
      </View>
      <SkeletonBox width="92%" height={14} />
      <SkeletonBox width="70%" height={14} />
      <SkeletonBox width="100%" height={130} borderRadius={12} />
    </View>
  );
}

export function LeaderboardSkeleton() {
  return (
    <View style={styles.list}>
      <View style={styles.podiumRow}>
        <SkeletonBox width="30%" height={110} borderRadius={14} />
        <SkeletonBox width="32%" height={128} borderRadius={14} />
        <SkeletonBox width="30%" height={110} borderRadius={14} />
      </View>
      {[1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={styles.rowCard}>
          <SkeletonBox width={28} height={18} />
          <SkeletonBox width={38} height={38} borderRadius={19} />
          <View style={{ flex: 1, gap: 6 }}>
            <SkeletonBox width="52%" height={14} />
            <SkeletonBox width="30%" height={10} />
          </View>
          <SkeletonBox width={54} height={18} />
        </View>
      ))}
    </View>
  );
}

export function ListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.rowCard}>
          <SkeletonBox width={44} height={44} borderRadius={22} />
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBox width="60%" height={14} />
            <SkeletonBox width="40%" height={11} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    padding: 16,
    gap: 12,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    padding: 14,
    borderRadius: 14,
  },
  podiumRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 8,
  },
});
