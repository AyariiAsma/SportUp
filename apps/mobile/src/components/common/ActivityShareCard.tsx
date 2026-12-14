import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LocationPoint, SportActivityType, formatPace, formatSpeed } from '@sportup/shared';
import { format } from 'date-fns';
import { theme } from '../../theme';

interface ActivityShareCardProps {
  title: string;
  sportType: SportActivityType | string;
  athleteName?: string;
  distanceKm: number;
  durationSec: number;
  avgPaceSec: number;
  avgSpeedKmh: number;
  elevationGainM: number;
  pointsAwarded?: number;
  prCount?: number;
  startTime: string;
  routePoints: LocationPoint[];
}

const CANVAS_W = 280;
const CANVAS_H = 148;

function RoutePreviewLines({ routePoints }: { routePoints: LocationPoint[] }) {
  const segments = useMemo(() => {
    if (routePoints.length < 2) return null;

    // Downsample to at most 42 vertices for clean crisp rendering
    const step = Math.max(1, Math.floor(routePoints.length / 42));
    const sampled = routePoints.filter((_, i) => i % step === 0 || i === routePoints.length - 1);

    const lats = sampled.map((p) => p.latitude);
    const lngs = sampled.map((p) => p.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const spanLat = Math.max(0.0002, maxLat - minLat);
    const spanLng = Math.max(0.0002, maxLng - minLng);

    const pad = 14;
    const drawW = CANVAS_W - pad * 2;
    const drawH = CANVAS_H - pad * 2;
    const scale = Math.min(drawW / spanLng, drawH / spanLat);
    const xOffset = (CANVAS_W - spanLng * scale) / 2;
    const yOffset = (CANVAS_H - spanLat * scale) / 2;

    const coords = sampled.map((p) => ({
      x: xOffset + (p.longitude - minLng) * scale,
      y: CANVAS_H - (yOffset + (p.latitude - minLat) * scale),
    }));

    const out: Array<{ cx: number; cy: number; len: number; angleDeg: number }> = [];
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1];
      const b = coords[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.5) continue;
      out.push({
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
        len: len + 1.5,
        angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
      });
    }
    return {
      lines: out,
      start: coords[0],
      end: coords[coords.length - 1],
    };
  }, [routePoints]);

  if (segments && segments.lines.length > 0) {
    return (
      <View style={styles.routeCanvas}>
        {segments.lines.map((seg, i) => (
          <View
            key={i}
            style={[
              styles.routeSegment,
              {
                width: seg.len,
                left: seg.cx - seg.len / 2,
                top: seg.cy - 1.5,
                transform: [{ rotate: `${seg.angleDeg}deg` }],
              },
            ]}
          />
        ))}
        <View style={[styles.dot, styles.startDot, { left: segments.start.x - 4, top: segments.start.y - 4 }]} />
        <View style={[styles.dot, styles.endDot, { left: segments.end.x - 4, top: segments.end.y - 4 }]} />
      </View>
    );
  }

  return (
    <View style={[styles.routeCanvas, styles.noRouteBox]}>
      <Ionicons name="fitness-outline" size={38} color={theme.colors.primary} />
      <Text style={styles.noRouteText}>SPORTUP ACTIVITY</Text>
    </View>
  );
}

export function ActivityShareCard({
  title,
  sportType,
  athleteName,
  distanceKm,
  durationSec,
  avgPaceSec,
  avgSpeedKmh,
  elevationGainM,
  pointsAwarded = 0,
  prCount = 0,
  startTime,
  routePoints,
}: ActivityShareCardProps) {
  const isRide = sportType === SportActivityType.RIDE;
  const hrs = Math.floor(durationSec / 3600);
  const mins = Math.floor((durationSec % 3600) / 60);
  const secs = Math.floor(durationSec % 60);
  const durationFormatted =
    hrs > 0
      ? `${hrs}h ${mins.toString().padStart(2, '0')}m`
      : `${mins}:${secs.toString().padStart(2, '0')}`;

  let dateStr = '';
  try {
    dateStr = format(new Date(startTime), 'dd MMM yyyy • h:mm a');
  } catch {
    dateStr = startTime;
  }

  return (
    <View style={styles.storyCard}>
      {/* Brand Header */}
      <View style={styles.brandRow}>
        <View style={styles.brandBadge}>
          <Ionicons name="flame" size={14} color="#FFFFFF" />
          <Text style={styles.brandText}>SPORTUP</Text>
        </View>
        <View style={styles.sportPill}>
          <Text style={styles.sportPillText}>{sportType}</Text>
        </View>
      </View>

      <Text style={styles.activityTitle} numberOfLines={2}>
        {title}
      </Text>
      <Text style={styles.metaText}>
        {athleteName ? `${athleteName} · ` : ''}
        {dateStr}
      </Text>

      {/* Mini Route Map */}
      <RoutePreviewLines routePoints={routePoints} />

      {/* Hero Distance */}
      <View style={styles.heroStats}>
        <Text style={styles.heroValue}>{distanceKm.toFixed(2)}</Text>
        <Text style={styles.heroUnit}>KILOMETERS</Text>
      </View>

      {/* Metrics Grid */}
      <View style={styles.metricsRow}>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>TIME</Text>
          <Text style={styles.metricVal}>{durationFormatted}</Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>{isRide ? 'AVG SPEED' : 'AVG PACE'}</Text>
          <Text style={styles.metricVal}>
            {isRide ? `${formatSpeed(avgSpeedKmh)} km/h` : `${formatPace(avgPaceSec)} /km`}
          </Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>ELEV</Text>
          <Text style={styles.metricVal}>+{Math.round(elevationGainM)} m</Text>
        </View>
      </View>

      {/* Points & PR Footer */}
      <View style={styles.footerRow}>
        <View style={styles.pointsChip}>
          <Ionicons name="flash" size={14} color="#FBBF24" />
          <Text style={styles.pointsChipText}>+{pointsAwarded} PTS</Text>
        </View>
        {prCount > 0 && (
          <View style={styles.prChip}>
            <Ionicons name="trophy" size={14} color="#FBBF24" />
            <Text style={styles.prChipText}>{prCount} PR UNLOCKED</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  storyCard: {
    width: 320,
    backgroundColor: '#0A0E1A',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 90, 54, 0.45)',
    gap: 12,
  },
  brandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  brandText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  sportPill: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  sportPillText: {
    color: '#F3F4F6',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  activityTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 25,
  },
  metaText: {
    color: '#9CA3AF',
    fontSize: 11,
    marginTop: -6,
  },
  routeCanvas: {
    width: CANVAS_W,
    height: CANVAS_H,
    alignSelf: 'center',
    backgroundColor: '#13192B',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    position: 'relative',
    overflow: 'hidden',
  },
  noRouteBox: {
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  noRouteText: {
    color: '#9CA3AF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  routeSegment: {
    position: 'absolute',
    height: 3,
    borderRadius: 2,
    backgroundColor: theme.colors.primary,
  },
  dot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  startDot: { backgroundColor: '#22C55E' },
  endDot: { backgroundColor: '#EF4444' },
  heroStats: {
    alignItems: 'center',
    marginTop: 2,
  },
  heroValue: {
    color: '#FFFFFF',
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: -1,
  },
  heroUnit: {
    color: theme.colors.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    marginTop: -4,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#13192B',
    borderRadius: 14,
    padding: 12,
  },
  metricCell: {
    alignItems: 'center',
    flex: 1,
  },
  metricLabel: {
    color: '#9CA3AF',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  metricVal: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 3,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 2,
  },
  pointsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 90, 54, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 90, 54, 0.45)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  pointsChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  prChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.4)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  prChipText: {
    color: '#FBBF24',
    fontSize: 11,
    fontWeight: '800',
  },
});
