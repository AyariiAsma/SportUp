import { haversineDistance } from './activityMath';

const LEVEL_RANK: Record<string, number> = {
  BEGINNER: 1,
  INTERMEDIATE: 2,
  ADVANCED: 3,
  ELITE: 4,
};

export interface MatchCandidate {
  id: string;
  sportId: string;
  level: string;
  lat: number;
  lng: number;
  metadata?: Record<string, unknown> | null;
}

export interface MatchViewerProfile {
  preferredSportIds: string[];
  level: string;
  lat?: number | null;
  lng?: number | null;
  targetPaceMinPerKm?: number | null;
}

function parsePaceMinPerKm(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const match = raw.match(/(\d+):(\d{2})/);
  if (!match) return null;
  return parseInt(match[1], 10) + parseInt(match[2], 10) / 60;
}

/**
 * Computes a 0..100 compatibility score for a PartnerRequest given the viewer's
 * preferred sports, skill level, location, and optional target pace.
 */
export function scorePartnerMatch(
  candidate: MatchCandidate,
  viewer: MatchViewerProfile
): { score: number; distanceKm: number | null } {
  let score = 0;

  // 1. Sport match (+40)
  if (viewer.preferredSportIds.includes(candidate.sportId)) {
    score += 40;
  }

  // 2. Level proximity (+25 exact, +12 adjacent)
  const candRank = LEVEL_RANK[candidate.level] ?? 2;
  const viewRank = LEVEL_RANK[viewer.level] ?? 2;
  const diff = Math.abs(candRank - viewRank);
  if (diff === 0) score += 25;
  else if (diff === 1) score += 12;

  // 3. Distance proximity (+25 within 5km, linear decay to 0 at 30km)
  let distanceKm: number | null = null;
  if (viewer.lat != null && viewer.lng != null) {
    distanceKm = parseFloat(
      (haversineDistance(viewer.lat, viewer.lng, candidate.lat, candidate.lng) / 1000).toFixed(1)
    );
    if (distanceKm <= 30) {
      score += Math.round(25 * (1 - distanceKm / 30));
    }
  }

  // 4. Pace compatibility (+10 if within 45 sec/km)
  if (viewer.targetPaceMinPerKm != null && candidate.metadata) {
    const candPace = parsePaceMinPerKm(candidate.metadata.paceRange ?? candidate.metadata.targetPace);
    if (candPace != null && Math.abs(candPace - viewer.targetPaceMinPerKm) <= 0.75) {
      score += 10;
    }
  }

  return { score: Math.min(100, score), distanceKm };
}
