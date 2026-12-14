import { SportActivityType } from '../types/enums';
import { LocationPoint } from '../schemas/activity.schema';
import { haversineDistance, parseGpx } from './activityMath';

export interface ParsedImportedActivity {
  title?: string;
  sportType: SportActivityType;
  points: LocationPoint[];
  distanceKm: number;
  durationSec: number;
  startTime: string;
  endTime: string;
  format: 'GPX' | 'TCX' | 'FIT';
}

function mapTcxSport(raw?: string): SportActivityType {
  const s = (raw || '').toLowerCase();
  if (s.includes('bik') || s.includes('cycl') || s.includes('ride')) return SportActivityType.RIDE;
  if (s.includes('walk')) return SportActivityType.WALK;
  if (s.includes('hik')) return SportActivityType.HIKE;
  if (s.includes('swim')) return SportActivityType.SWIM;
  if (s.includes('trail')) return SportActivityType.TRAIL_RUN;
  return SportActivityType.RUN;
}

function mapFitSportEnum(code: number): SportActivityType {
  switch (code) {
    case 2:
      return SportActivityType.RIDE;
    case 5:
      return SportActivityType.SWIM;
    case 11:
      return SportActivityType.WALK;
    case 17:
      return SportActivityType.HIKE;
    default:
      return SportActivityType.RUN;
  }
}

/**
 * Parses a Garmin Training Center XML (.tcx) file into SportUp LocationPoints and summary metrics.
 */
export function parseTcx(tcxString: string): ParsedImportedActivity {
  const sportMatch = /<Activity[^>]*\bSport="([^"]+)"/i.exec(tcxString);
  const notesMatch = /<Notes>([\s\S]*?)<\/Notes>/i.exec(tcxString);
  const sportType = mapTcxSport(sportMatch?.[1]);

  const points: LocationPoint[] = [];
  const tpRegex = /<Trackpoint\b[^>]*>([\s\S]*?)<\/Trackpoint>/gi;
  let tpMatch: RegExpExecArray | null;

  while ((tpMatch = tpRegex.exec(tcxString)) !== null) {
    const block = tpMatch[1];
    const latMatch = /<LatitudeDegrees>([^<]+)<\/LatitudeDegrees>/i.exec(block);
    const lonMatch = /<LongitudeDegrees>([^<]+)<\/LongitudeDegrees>/i.exec(block);
    if (!latMatch || !lonMatch) continue;

    const lat = parseFloat(latMatch[1]);
    const lon = parseFloat(lonMatch[1]);
    if (isNaN(lat) || isNaN(lon)) continue;

    const altMatch = /<AltitudeMeters>([^<]+)<\/AltitudeMeters>/i.exec(block);
    const timeMatch = /<Time>([^<]+)<\/Time>/i.exec(block);
    const hrMatch = /<HeartRateBpm[^>]*>[\s\S]*?<Value>([^<]+)<\/Value>/i.exec(block);
    const cadMatch = /<Cadence>([^<]+)<\/Cadence>/i.exec(block);

    const altitude = altMatch ? parseFloat(altMatch[1]) : undefined;
    const timestamp = timeMatch ? new Date(timeMatch[1].trim()).getTime() : Date.now();
    const heartRate = hrMatch ? Math.round(parseFloat(hrMatch[1])) : undefined;
    const cadence = cadMatch ? Math.round(parseFloat(cadMatch[1])) : undefined;

    points.push({
      latitude: lat,
      longitude: lon,
      altitude: altitude !== undefined && !isNaN(altitude) ? altitude : undefined,
      timestamp: !isNaN(timestamp) ? timestamp : Date.now(),
      heartRate: heartRate && heartRate >= 30 && heartRate <= 250 ? heartRate : undefined,
      cadence: cadence !== undefined && cadence >= 0 && cadence <= 300 ? cadence : undefined,
    });
  }

  let distanceMeters = 0;
  for (let i = 1; i < points.length; i++) {
    distanceMeters += haversineDistance(
      points[i - 1].latitude,
      points[i - 1].longitude,
      points[i].latitude,
      points[i].longitude
    );
  }

  const startMs = points.length > 0 ? points[0].timestamp : Date.now();
  const endMs = points.length > 1 ? points[points.length - 1].timestamp : startMs;
  const durationSec = Math.max(0, Math.round((endMs - startMs) / 1000));

  return {
    title: notesMatch?.[1]?.trim() || undefined,
    sportType,
    points,
    distanceKm: parseFloat((distanceMeters / 1000).toFixed(2)),
    durationSec,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    format: 'TCX',
  };
}

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31, 0, 0, 0);
const SEMICIRCLE_TO_DEG = 180 / 2147483648;

interface FitFieldDef {
  defNum: number;
  size: number;
  baseType: number;
}

interface FitMesgDef {
  globalMesgNum: number;
  arch: number; // 0 = little-endian, 1 = big-endian
  fields: FitFieldDef[];
}

function readUint(bytes: Uint8Array, offset: number, size: number, le: boolean): number {
  if (size === 1) return bytes[offset];
  if (size === 2) {
    return le
      ? bytes[offset] | (bytes[offset + 1] << 8)
      : (bytes[offset] << 8) | bytes[offset + 1];
  }
  if (size === 4) {
    return le
      ? (bytes[offset] |
          (bytes[offset + 1] << 8) |
          (bytes[offset + 2] << 16) |
          (bytes[offset + 3] << 24)) >>> 0
      : ((bytes[offset] << 24) |
          (bytes[offset + 1] << 16) |
          (bytes[offset + 2] << 8) |
          bytes[offset + 3]) >>> 0;
  }
  return 0;
}

function readSint32(bytes: Uint8Array, offset: number, le: boolean): number {
  const u = readUint(bytes, offset, 4, le);
  return u > 0x7fffffff ? u - 0x100000000 : u;
}

/**
 * Decodes Garmin Flexible and Interoperable Data Transfer (.fit) binary activity files.
 * Extracts GPS position_lat/position_long, timestamp, altitude/enhanced_altitude, speed, HR, and sport.
 */
export function parseFit(bytes: Uint8Array): ParsedImportedActivity {
  if (bytes.length < 14) {
    throw new Error('FIT file is too small');
  }
  const headerSize = bytes[0];
  if (headerSize < 12 || headerSize > bytes.length) {
    throw new Error('Invalid FIT header size');
  }
  const sig = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (sig !== '.FIT') {
    throw new Error('Invalid FIT file signature');
  }

  const dataSize = readUint(bytes, 4, 4, true);
  const dataEnd = Math.min(bytes.length, headerSize + dataSize);
  let pos = headerSize;

  const definitions = new Map<number, FitMesgDef>();
  const points: LocationPoint[] = [];
  let detectedSport: SportActivityType = SportActivityType.RUN;
  let lastTimestampSec = 0;

  while (pos < dataEnd) {
    const recordHeader = bytes[pos++];

    if ((recordHeader & 0x80) !== 0) {
      // Compressed timestamp header
      const localType = (recordHeader >> 5) & 0x03;
      const timeOffset = recordHeader & 0x1f;
      if (lastTimestampSec > 0) {
        lastTimestampSec =
          (lastTimestampSec & ~0x1f) +
          timeOffset +
          (timeOffset < (lastTimestampSec & 0x1f) ? 32 : 0);
      }
      const def = definitions.get(localType);
      if (!def) break;

      const parsed = readFitDataMessage(bytes, pos, def, lastTimestampSec);
      pos = parsed.nextPos;
      if (parsed.point) points.push(parsed.point);
      if (parsed.sport) detectedSport = parsed.sport;
      continue;
    }

    const isDefinition = (recordHeader & 0x40) !== 0;
    const hasDevData = (recordHeader & 0x20) !== 0;
    const localType = recordHeader & 0x0f;

    if (isDefinition) {
      if (pos + 5 > dataEnd) break;
      pos += 1; // reserved byte
      const arch = bytes[pos++];
      const le = arch === 0;
      const globalMesgNum = readUint(bytes, pos, 2, le);
      pos += 2;
      const numFields = bytes[pos++];

      const fields: FitFieldDef[] = [];
      for (let i = 0; i < numFields; i++) {
        if (pos + 3 > dataEnd) break;
        fields.push({
          defNum: bytes[pos++],
          size: bytes[pos++],
          baseType: bytes[pos++],
        });
      }
      if (hasDevData && pos < dataEnd) {
        const numDevFields = bytes[pos++];
        for (let i = 0; i < numDevFields; i++) {
          if (pos + 3 > dataEnd) break;
          fields.push({
            defNum: 1000 + bytes[pos++],
            size: bytes[pos++],
            baseType: bytes[pos++],
          });
        }
      }

      definitions.set(localType, { globalMesgNum, arch, fields });
    } else {
      const def = definitions.get(localType);
      if (!def) break;
      const parsed = readFitDataMessage(bytes, pos, def, lastTimestampSec);
      pos = parsed.nextPos;
      if (parsed.timestampSec) lastTimestampSec = parsed.timestampSec;
      if (parsed.point) points.push(parsed.point);
      if (parsed.sport) detectedSport = parsed.sport;
    }
  }

  let distanceMeters = 0;
  for (let i = 1; i < points.length; i++) {
    distanceMeters += haversineDistance(
      points[i - 1].latitude,
      points[i - 1].longitude,
      points[i].latitude,
      points[i].longitude
    );
  }

  const startMs = points.length > 0 ? points[0].timestamp : Date.now();
  const endMs = points.length > 1 ? points[points.length - 1].timestamp : startMs;
  const durationSec = Math.max(0, Math.round((endMs - startMs) / 1000));

  return {
    sportType: detectedSport,
    points,
    distanceKm: parseFloat((distanceMeters / 1000).toFixed(2)),
    durationSec,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    format: 'FIT',
  };
}

function readFitDataMessage(
  bytes: Uint8Array,
  startPos: number,
  def: FitMesgDef,
  fallbackTsSec: number
): {
  nextPos: number;
  timestampSec?: number;
  point?: LocationPoint;
  sport?: SportActivityType;
} {
  let pos = startPos;
  const le = def.arch === 0;

  let latDeg: number | undefined;
  let lonDeg: number | undefined;
  let tsSec = fallbackTsSec;
  let altitude: number | undefined;
  let speed: number | undefined;
  let heartRate: number | undefined;
  let cadence: number | undefined;
  let sport: SportActivityType | undefined;

  for (const field of def.fields) {
    if (pos + field.size > bytes.length) {
      return { nextPos: bytes.length };
    }

    if (def.globalMesgNum === 20) {
      // record message
      if (field.defNum === 253 && field.size === 4) {
        const raw = readUint(bytes, pos, 4, le);
        if (raw !== 0xffffffff && raw > 0) tsSec = raw;
      } else if (field.defNum === 0 && field.size === 4) {
        const raw = readSint32(bytes, pos, le);
        if (raw !== 0x7fffffff) latDeg = raw * SEMICIRCLE_TO_DEG;
      } else if (field.defNum === 1 && field.size === 4) {
        const raw = readSint32(bytes, pos, le);
        if (raw !== 0x7fffffff) lonDeg = raw * SEMICIRCLE_TO_DEG;
      } else if ((field.defNum === 2 || field.defNum === 78) && (field.size === 2 || field.size === 4)) {
        const raw = readUint(bytes, pos, field.size, le);
        if (
          (field.size === 2 && raw !== 0xffff) ||
          (field.size === 4 && raw !== 0xffffffff)
        ) {
          altitude = parseFloat((raw / 5 - 500).toFixed(1));
        }
      } else if (field.defNum === 3 && field.size === 1) {
        const raw = bytes[pos];
        if (raw !== 0xff && raw >= 30 && raw <= 250) heartRate = raw;
      } else if (field.defNum === 4 && field.size === 1) {
        const raw = bytes[pos];
        if (raw !== 0xff && raw <= 300) cadence = raw;
      } else if ((field.defNum === 6 || field.defNum === 73) && (field.size === 2 || field.size === 4)) {
        const raw = readUint(bytes, pos, field.size, le);
        if (
          (field.size === 2 && raw !== 0xffff) ||
          (field.size === 4 && raw !== 0xffffffff)
        ) {
          speed = parseFloat((raw / 1000).toFixed(2));
        }
      }
    } else if ((def.globalMesgNum === 12 || def.globalMesgNum === 18) && field.defNum === (def.globalMesgNum === 12 ? 0 : 5)) {
      if (field.size === 1 && bytes[pos] !== 0xff) {
        sport = mapFitSportEnum(bytes[pos]);
      }
    }

    pos += field.size;
  }

  let point: LocationPoint | undefined;
  if (
    def.globalMesgNum === 20 &&
    latDeg !== undefined &&
    lonDeg !== undefined &&
    Math.abs(latDeg) <= 90 &&
    Math.abs(lonDeg) <= 180
  ) {
    point = {
      latitude: parseFloat(latDeg.toFixed(6)),
      longitude: parseFloat(lonDeg.toFixed(6)),
      altitude,
      speed,
      timestamp: tsSec > 0 ? FIT_EPOCH_MS + tsSec * 1000 : Date.now(),
      heartRate,
      cadence,
    };
  }

  return {
    nextPos: pos,
    timestampSec: tsSec > 0 ? tsSec : undefined,
    point,
    sport,
  };
}

/**
 * Convenience helper dispatching .gpx or .tcx XML text into ParsedImportedActivity.
 */
export function parseGpxOrTcxText(
  filename: string,
  xmlText: string
): ParsedImportedActivity {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.tcx') || /<TrainingCenterDatabase\b/i.test(xmlText)) {
    return parseTcx(xmlText);
  }
  const gpx = parseGpx(xmlText);
  return {
    sportType: SportActivityType.RUN,
    points: gpx.points,
    distanceKm: gpx.distanceKm,
    durationSec: gpx.durationSec,
    startTime: gpx.startTime,
    endTime: gpx.endTime,
    format: 'GPX',
  };
}

export type InviteTargetType = 'club' | 'event' | 'run';

export function buildInviteLinks(params: {
  type: InviteTargetType;
  id: string;
  label?: string;
}): {
  deepLink: string;
  webUrl: string;
  shareMessage: string;
} {
  const deepLink = `mobile://invite/${params.type}/${encodeURIComponent(params.id)}`;
  const webUrl = `https://sportup.app/invite/${params.type}/${encodeURIComponent(params.id)}`;
  const title = params.label ? ` "${params.label}"` : '';

  let shareMessage = `Join me on SportUp: ${deepLink}`;
  if (params.type === 'club') {
    shareMessage = `Join my club${title} on SportUp! ${deepLink}`;
  } else if (params.type === 'event') {
    shareMessage = `Join this event${title} on SportUp! ${deepLink}`;
  } else if (params.type === 'run') {
    shareMessage = `Run with me${title} on SportUp! ${deepLink}`;
  }

  return { deepLink, webUrl, shareMessage };
}

export const STORE_SCREENSHOT_CHECKLIST = [
  { id: 'home', title: '1. Home & Weekly Recap', detail: 'Nearby events, suggested partners, weekly recap card, unread chat badge.' },
  { id: 'tracking', title: '2. Live GPS Tracking & Beacon', detail: 'Dark/coral timer, GPS signal bars, Live Beacon trusted sharing banner.' },
  { id: 'detail', title: '3. Activity Detail & Story Card', detail: 'Route map with synced pace/elevation charts, splits, points ledger & story share card.' },
  { id: 'clubs', title: '4. Sport Communities & Local Clubs', detail: 'Sport clubs discovery, leaderboard, announcements & events.' },
  { id: 'retention', title: '5. Goals, Streaks & Badges', detail: 'Circular goal progress rings, multi-day streaks & milestone badges.' },
  { id: 'privacy', title: '6. Privacy Zones & Leaderboard', detail: 'Auto home privacy trimming, activity visibility & points transparency.' },
];

export const STORE_LISTING_COPY = {
  en: {
    name: 'SportUp — Run, Ride & Train Locally',
    shortDescription: 'Reliable GPS tracking, fair per-sport points, local clubs & live safety beacon.',
    keywords: 'running,cycling,gps tracker,fitness club,sport partners,gpx,leaderboard,beacon',
  },
  fr: {
    name: 'SportUp — Course, Vélo & Communauté',
    shortDescription: 'Suivi GPS fiable, points par sport transparents, clubs locaux et balise en direct.',
    keywords: 'course,vélo,gps sport,club running,partenaires sportifs,gpx,classement',
  },
  ar: {
    name: 'SportUp — الجري، الدراجات والمجتمع الرياضي',
    shortDescription: 'تتبع GPS موثوق، نقاط شفافة لكل رياضة، نوادٍ محلية ومشاركة الموقع المباشر.',
    keywords: 'جري,دراجات,تتبع رياضي,نادي رياضي,شركاء الجري,gpx',
  },
} as const;
