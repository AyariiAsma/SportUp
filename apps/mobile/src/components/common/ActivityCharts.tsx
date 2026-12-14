import React, { useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  PanResponder,
  TouchableOpacity,
  LayoutChangeEvent,
} from 'react-native';
import { LocationPoint, haversineDistance, formatPace, formatSpeed } from '@sportup/shared';
import { theme } from '../../theme';

interface TelemetryBin {
  routeIndex: number;
  distanceKm: number;
  altitudeM: number;
  paceSec: number;
  speedKmh: number;
}

interface ActivityChartsProps {
  routePoints: LocationPoint[];
  isRide: boolean;
  selectedPointIndex: number | null;
  onSelectPointIndex: (index: number | null) => void;
}

const MAX_BINS = 36;
const CHART_HEIGHT = 84;

function buildTelemetryBins(routePoints: LocationPoint[]): TelemetryBin[] {
  if (routePoints.length < 2) return [];

  // Compute cumulative distance & instant speed at each point
  const samples: TelemetryBin[] = [];
  let cumDistM = 0;

  for (let i = 0; i < routePoints.length; i++) {
    const curr = routePoints[i];
    let speedKmh = 0;
    let paceSec = 0;

    if (i > 0) {
      const prev = routePoints[i - 1];
      const segM = haversineDistance(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
      cumDistM += segM;
      const dtSec = Math.max(1, ((curr.timestamp || 0) - (prev.timestamp || 0)) / 1000);
      const rawSpeed = (segM / 1000) / (dtSec / 3600);
      speedKmh = curr.speed && curr.speed > 0 ? curr.speed * 3.6 : Math.min(45, Math.max(0, rawSpeed));
      if (speedKmh > 0.5) {
        paceSec = Math.min(1200, Math.round(3600 / speedKmh));
      }
    }

    samples.push({
      routeIndex: i,
      distanceKm: cumDistM / 1000,
      altitudeM: curr.altitude ?? 0,
      paceSec,
      speedKmh,
    });
  }

  if (samples.length <= MAX_BINS) return samples;

  const step = samples.length / MAX_BINS;
  const binned: TelemetryBin[] = [];
  for (let b = 0; b < MAX_BINS; b++) {
    const startIdx = Math.floor(b * step);
    const endIdx = Math.min(samples.length - 1, Math.floor((b + 1) * step));
    const slice = samples.slice(startIdx, Math.max(startIdx + 1, endIdx + 1));
    const mid = slice[Math.floor(slice.length / 2)];
    const validPaces = slice.filter((s) => s.paceSec > 0).map((s) => s.paceSec);
    const avgPace = validPaces.length
      ? Math.round(validPaces.reduce((a, v) => a + v, 0) / validPaces.length)
      : mid.paceSec;
    const avgSpeed = slice.reduce((a, s) => a + s.speedKmh, 0) / slice.length;
    const avgAlt = slice.reduce((a, s) => a + s.altitudeM, 0) / slice.length;

    binned.push({
      routeIndex: mid.routeIndex,
      distanceKm: mid.distanceKm,
      altitudeM: Math.round(avgAlt),
      paceSec: avgPace,
      speedKmh: parseFloat(avgSpeed.toFixed(1)),
    });
  }
  return binned;
}

export function ActivityCharts({
  routePoints,
  isRide,
  selectedPointIndex,
  onSelectPointIndex,
}: ActivityChartsProps) {
  const [chartWidth, setChartWidth] = useState(280);
  const bins = useMemo(() => buildTelemetryBins(routePoints), [routePoints]);
  const [activeBinIdx, setActiveBinIdx] = useState<number | null>(null);

  const selectFromTouchX = (x: number) => {
    if (!bins.length || chartWidth <= 0) return;
    const ratio = Math.max(0, Math.min(0.9999, x / chartWidth));
    const idx = Math.floor(ratio * bins.length);
    setActiveBinIdx(idx);
    onSelectPointIndex(bins[idx].routeIndex);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => selectFromTouchX(e.nativeEvent.locationX),
      onPanResponderMove: (e) => selectFromTouchX(e.nativeEvent.locationX),
    })
  ).current;

  if (bins.length < 2) return null;

  const altitudes = bins.map((b) => b.altitudeM);
  const minAlt = Math.min(...altitudes);
  const maxAlt = Math.max(...altitudes);
  const altSpan = Math.max(5, maxAlt - minAlt);

  const metricValues = bins.map((b) =>
    isRide ? b.speedKmh : b.paceSec > 0 ? Math.max(120, Math.min(900, b.paceSec)) : 0
  );
  const nonZeroMetrics = metricValues.filter((v) => v > 0);
  const maxMetric = nonZeroMetrics.length ? Math.max(...nonZeroMetrics) : 1;
  const minMetric = nonZeroMetrics.length ? Math.min(...nonZeroMetrics) : 0;

  const selectedBin =
    activeBinIdx !== null
      ? bins[activeBinIdx]
      : selectedPointIndex !== null
      ? bins.reduce((best, b) =>
          Math.abs(b.routeIndex - selectedPointIndex) < Math.abs(best.routeIndex - selectedPointIndex)
            ? b
            : best
        )
      : null;

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setChartWidth(w);
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>Pace & Elevation Profile</Text>
        {selectedBin && (
          <TouchableOpacity
            onPress={() => {
              setActiveBinIdx(null);
              onSelectPointIndex(null);
            }}
          >
            <Text style={styles.clearText}>Clear marker</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Live Scrub Readout */}
      <View style={styles.readoutBanner}>
        {selectedBin ? (
          <Text style={styles.readoutText}>
            KM {selectedBin.distanceKm.toFixed(2)} ·{' '}
            {isRide
              ? `${formatSpeed(selectedBin.speedKmh)} km/h`
              : selectedBin.paceSec > 0
              ? `${formatPace(selectedBin.paceSec)} /km`
              : '—'}{' '}
            · {Math.round(selectedBin.altitudeM)}m elev
          </Text>
        ) : (
          <Text style={styles.readoutHint}>
            Tap or slide across a chart to scrub the map marker
          </Text>
        )}
      </View>

      {/* Pace / Speed Chart */}
      <Text style={styles.chartLabel}>{isRide ? 'Speed (km/h)' : 'Pace (faster = taller)'}</Text>
      <View
        style={styles.barsWrap}
        onLayout={handleLayout}
        {...panResponder.panHandlers}
      >
        {bins.map((bin, idx) => {
          const val = metricValues[idx];
          let pct = 0.15;
          if (val > 0 && maxMetric > minMetric) {
            pct = isRide
              ? 0.2 + ((val - minMetric) / (maxMetric - minMetric)) * 0.8
              : 0.2 + ((maxMetric - val) / (maxMetric - minMetric)) * 0.8;
          }
          const isSelected = selectedBin?.routeIndex === bin.routeIndex;
          return (
            <TouchableOpacity
              key={`pace-${idx}`}
              style={styles.barTouch}
              activeOpacity={0.8}
              onPress={() => {
                setActiveBinIdx(idx);
                onSelectPointIndex(bin.routeIndex);
              }}
            >
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(8, Math.round(pct * CHART_HEIGHT)),
                    backgroundColor: isSelected ? '#2AB7CA' : theme.colors.primary,
                    opacity: selectedBin && !isSelected ? 0.45 : 1,
                  },
                ]}
              />
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Elevation Chart */}
      <Text style={[styles.chartLabel, { marginTop: 14 }]}>
        Elevation ({Math.round(minAlt)}m – {Math.round(maxAlt)}m)
      </Text>
      <View style={styles.barsWrap} {...panResponder.panHandlers}>
        {bins.map((bin, idx) => {
          const pct = 0.15 + ((bin.altitudeM - minAlt) / altSpan) * 0.85;
          const isSelected = selectedBin?.routeIndex === bin.routeIndex;
          return (
            <TouchableOpacity
              key={`elev-${idx}`}
              style={styles.barTouch}
              activeOpacity={0.8}
              onPress={() => {
                setActiveBinIdx(idx);
                onSelectPointIndex(bin.routeIndex);
              }}
            >
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(8, Math.round(pct * CHART_HEIGHT)),
                    backgroundColor: isSelected ? '#2AB7CA' : theme.colors.secondary,
                    opacity: selectedBin && !isSelected ? 0.45 : 0.85,
                  },
                ]}
              />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  heading: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.text,
  },
  clearText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2AB7CA',
  },
  readoutBanner: {
    backgroundColor: 'rgba(42, 183, 202, 0.10)',
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(42, 183, 202, 0.25)',
  },
  readoutText: {
    color: '#2AB7CA',
    fontSize: 12,
    fontWeight: '700',
  },
  readoutHint: {
    color: theme.colors.textMuted,
    fontSize: 12,
  },
  chartLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  barsWrap: {
    height: CHART_HEIGHT + 6,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderRadius: 8,
    paddingHorizontal: 4,
    paddingTop: 4,
  },
  barTouch: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
  },
  bar: {
    width: '100%',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
});
