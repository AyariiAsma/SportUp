import { z } from 'zod';

export type TrackingMode = 'GPS' | 'TIMER' | 'MANUAL_SCORE';

export type SportId =
  | 'running'
  | 'cycling'
  | 'hiking'
  | 'football'
  | 'basketball'
  | 'tennis_padel'
  | 'swimming'
  | 'yoga_fitness'
  | 'general';

export interface SportFieldDef {
  key: string;
  label: string;
  type: 'number' | 'text' | 'select';
  unit?: string;
  placeholder?: string;
  options?: string[];
  required?: boolean;
}

export interface SportMetricDef {
  key: string;
  label: string;
  unit?: string;
}

export interface SportFilterDef {
  key: string;
  label: string;
  type: 'select' | 'range';
  options?: string[];
}

export interface SportConfig {
  id: SportId;
  name: string;
  icon: string; // Ionicons / MaterialCommunityIcons-friendly identifier
  color: string;
  trackingMode: TrackingMode;
  metrics: SportMetricDef[];
  eventExtraFields: SportFieldDef[];
  eventExtraSchema: z.ZodObject<Record<string, z.ZodTypeAny>>;
  partnerFields: SportFieldDef[];
  filters: SportFilterDef[];
}

export const SPORT_REGISTRY: Record<Exclude<SportId, 'general'>, SportConfig> = {
  running: {
    id: 'running',
    name: 'Running',
    icon: 'walk',
    color: '#FF6B35',
    trackingMode: 'GPS',
    metrics: [
      { key: 'distanceKm', label: 'Distance', unit: 'km' },
      { key: 'avgPaceSec', label: 'Pace', unit: '/km' },
      { key: 'durationSec', label: 'Duration', unit: 'min' },
    ],
    eventExtraFields: [
      { key: 'targetPace', label: 'Target Pace', type: 'text', unit: '/km', placeholder: 'e.g. 5:30' },
      { key: 'terrain', label: 'Terrain', type: 'select', options: ['Road', 'Track', 'Trail'] },
    ],
    eventExtraSchema: z.object({
      targetPace: z.string().max(20).optional(),
      terrain: z.enum(['Road', 'Track', 'Trail']).optional(),
    }),
    partnerFields: [
      { key: 'paceRange', label: 'Pace Range', type: 'text', unit: '/km', placeholder: 'e.g. 5:00-5:45' },
      { key: 'distanceKm', label: 'Target Distance', type: 'number', unit: 'km', placeholder: '10' },
    ],
    filters: [
      { key: 'terrain', label: 'Terrain', type: 'select', options: ['Road', 'Track', 'Trail'] },
    ],
  },
  cycling: {
    id: 'cycling',
    name: 'Cycling',
    icon: 'bicycle',
    color: '#45B7D1',
    trackingMode: 'GPS',
    metrics: [
      { key: 'distanceKm', label: 'Distance', unit: 'km' },
      { key: 'avgSpeedKmh', label: 'Avg Speed', unit: 'km/h' },
      { key: 'elevationGainM', label: 'Elevation', unit: 'm' },
    ],
    eventExtraFields: [
      { key: 'avgSpeedKmh', label: 'Target Speed', type: 'number', unit: 'km/h', placeholder: '28' },
      { key: 'elevationGainM', label: 'Elevation Gain', type: 'number', unit: 'm', placeholder: '450' },
      { key: 'bikeType', label: 'Bike Type', type: 'select', options: ['Road', 'Gravel', 'MTB'] },
    ],
    eventExtraSchema: z.object({
      avgSpeedKmh: z.coerce.number().min(1).max(120).optional(),
      elevationGainM: z.coerce.number().min(0).max(10000).optional(),
      bikeType: z.enum(['Road', 'Gravel', 'MTB']).optional(),
    }),
    partnerFields: [
      { key: 'avgSpeedKmh', label: 'Avg Speed', type: 'number', unit: 'km/h', placeholder: '25' },
      { key: 'distanceKm', label: 'Ride Distance', type: 'number', unit: 'km', placeholder: '40' },
    ],
    filters: [
      { key: 'bikeType', label: 'Bike Type', type: 'select', options: ['Road', 'Gravel', 'MTB'] },
    ],
  },
  hiking: {
    id: 'hiking',
    name: 'Hiking',
    icon: 'trail-sign',
    color: '#96CEB4',
    trackingMode: 'GPS',
    metrics: [
      { key: 'distanceKm', label: 'Distance', unit: 'km' },
      { key: 'elevationGainM', label: 'Elevation Gain', unit: 'm' },
      { key: 'durationSec', label: 'Duration', unit: 'min' },
    ],
    eventExtraFields: [
      { key: 'elevationGainM', label: 'Elevation Gain', type: 'number', unit: 'm', placeholder: '600' },
      { key: 'trailGrade', label: 'Trail Grade', type: 'select', options: ['Easy', 'Moderate', 'Steep'] },
    ],
    eventExtraSchema: z.object({
      elevationGainM: z.coerce.number().min(0).max(10000).optional(),
      trailGrade: z.enum(['Easy', 'Moderate', 'Steep']).optional(),
    }),
    partnerFields: [
      { key: 'elevationGainM', label: 'Elevation', type: 'number', unit: 'm', placeholder: '500' },
      { key: 'trailGrade', label: 'Trail Grade', type: 'select', options: ['Easy', 'Moderate', 'Steep'] },
    ],
    filters: [
      { key: 'trailGrade', label: 'Grade', type: 'select', options: ['Easy', 'Moderate', 'Steep'] },
    ],
  },
  football: {
    id: 'football',
    name: 'Football',
    icon: 'football',
    color: '#2ECC71',
    trackingMode: 'MANUAL_SCORE',
    metrics: [
      { key: 'score', label: 'Score' },
      { key: 'durationSec', label: 'Duration', unit: 'min' },
      { key: 'result', label: 'Result' },
    ],
    eventExtraFields: [
      { key: 'format', label: 'Format', type: 'select', options: ['5v5', '7v7', '11v11'] },
      { key: 'pitchType', label: 'Pitch', type: 'select', options: ['Turf', 'Grass', 'Indoor'] },
      { key: 'playersNeeded', label: 'Players Needed', type: 'number', placeholder: '4' },
    ],
    eventExtraSchema: z.object({
      format: z.enum(['5v5', '7v7', '11v11']).optional(),
      pitchType: z.enum(['Turf', 'Grass', 'Indoor']).optional(),
      playersNeeded: z.coerce.number().int().min(1).max(30).optional(),
    }),
    partnerFields: [
      { key: 'format', label: 'Format', type: 'select', options: ['5v5', '7v7', '11v11'] },
      { key: 'position', label: 'Position', type: 'select', options: ['Any', 'Goalkeeper', 'Defender', 'Midfielder', 'Forward'] },
      { key: 'playersNeeded', label: 'Players Needed', type: 'number', placeholder: '2' },
    ],
    filters: [
      { key: 'format', label: 'Format', type: 'select', options: ['5v5', '7v7', '11v11'] },
    ],
  },
  basketball: {
    id: 'basketball',
    name: 'Basketball',
    icon: 'basketball',
    color: '#E67E22',
    trackingMode: 'MANUAL_SCORE',
    metrics: [
      { key: 'score', label: 'Score' },
      { key: 'durationSec', label: 'Duration', unit: 'min' },
      { key: 'result', label: 'Result' },
    ],
    eventExtraFields: [
      { key: 'format', label: 'Format', type: 'select', options: ['3v3', '5v5'] },
      { key: 'courtType', label: 'Court', type: 'select', options: ['Outdoor', 'Indoor'] },
      { key: 'playersNeeded', label: 'Players Needed', type: 'number', placeholder: '2' },
    ],
    eventExtraSchema: z.object({
      format: z.enum(['3v3', '5v5']).optional(),
      courtType: z.enum(['Outdoor', 'Indoor']).optional(),
      playersNeeded: z.coerce.number().int().min(1).max(20).optional(),
    }),
    partnerFields: [
      { key: 'format', label: 'Format', type: 'select', options: ['3v3', '5v5'] },
      { key: 'playersNeeded', label: 'Players Needed', type: 'number', placeholder: '2' },
    ],
    filters: [
      { key: 'format', label: 'Format', type: 'select', options: ['3v3', '5v5'] },
    ],
  },
  tennis_padel: {
    id: 'tennis_padel',
    name: 'Tennis / Padel',
    icon: 'tennisball',
    color: '#1ABC9C',
    trackingMode: 'MANUAL_SCORE',
    metrics: [
      { key: 'score', label: 'Sets / Score' },
      { key: 'durationSec', label: 'Duration', unit: 'min' },
      { key: 'result', label: 'Result' },
    ],
    eventExtraFields: [
      { key: 'discipline', label: 'Discipline', type: 'select', options: ['Tennis', 'Padel'] },
      { key: 'format', label: 'Format', type: 'select', options: ['Singles', 'Doubles'] },
      { key: 'courtSurface', label: 'Surface', type: 'select', options: ['Hard', 'Clay', 'Grass', 'Artificial Grass'] },
    ],
    eventExtraSchema: z.object({
      discipline: z.enum(['Tennis', 'Padel']).optional(),
      format: z.enum(['Singles', 'Doubles']).optional(),
      courtSurface: z.enum(['Hard', 'Clay', 'Grass', 'Artificial Grass']).optional(),
    }),
    partnerFields: [
      { key: 'discipline', label: 'Discipline', type: 'select', options: ['Tennis', 'Padel'] },
      { key: 'format', label: 'Format', type: 'select', options: ['Singles', 'Doubles'] },
      { key: 'playersNeeded', label: 'Players Needed', type: 'number', placeholder: '1' },
    ],
    filters: [
      { key: 'discipline', label: 'Discipline', type: 'select', options: ['Tennis', 'Padel'] },
    ],
  },
  swimming: {
    id: 'swimming',
    name: 'Swimming',
    icon: 'water',
    color: '#3498DB',
    trackingMode: 'TIMER',
    metrics: [
      { key: 'laps', label: 'Laps' },
      { key: 'distanceKm', label: 'Distance', unit: 'km' },
      { key: 'durationSec', label: 'Duration', unit: 'min' },
    ],
    eventExtraFields: [
      { key: 'poolLengthM', label: 'Pool Length', type: 'select', options: ['25', '50'] },
      { key: 'stroke', label: 'Primary Stroke', type: 'select', options: ['Freestyle', 'Breaststroke', 'Backstroke', 'Butterfly', 'Mixed'] },
    ],
    eventExtraSchema: z.object({
      poolLengthM: z.enum(['25', '50']).optional(),
      stroke: z.enum(['Freestyle', 'Breaststroke', 'Backstroke', 'Butterfly', 'Mixed']).optional(),
    }),
    partnerFields: [
      { key: 'poolLengthM', label: 'Pool Length', type: 'select', options: ['25', '50'] },
      { key: 'targetLaps', label: 'Target Laps', type: 'number', placeholder: '40' },
    ],
    filters: [
      { key: 'poolLengthM', label: 'Pool', type: 'select', options: ['25', '50'] },
    ],
  },
  yoga_fitness: {
    id: 'yoga_fitness',
    name: 'Yoga / Fitness',
    icon: 'barbell',
    color: '#9B59B6',
    trackingMode: 'TIMER',
    metrics: [
      { key: 'durationSec', label: 'Duration', unit: 'min' },
      { key: 'calories', label: 'Calories', unit: 'kcal' },
    ],
    eventExtraFields: [
      { key: 'style', label: 'Session Style', type: 'select', options: ['Yoga', 'HIIT', 'Strength', 'Mobility', 'Pilates'] },
      { key: 'equipment', label: 'Equipment', type: 'text', placeholder: 'e.g. Mat, Kettlebells' },
    ],
    eventExtraSchema: z.object({
      style: z.enum(['Yoga', 'HIIT', 'Strength', 'Mobility', 'Pilates']).optional(),
      equipment: z.string().max(120).optional(),
    }),
    partnerFields: [
      { key: 'style', label: 'Session Style', type: 'select', options: ['Yoga', 'HIIT', 'Strength', 'Mobility', 'Pilates'] },
    ],
    filters: [
      { key: 'style', label: 'Style', type: 'select', options: ['Yoga', 'HIIT', 'Strength', 'Mobility', 'Pilates'] },
    ],
  },
};

export const SPORT_LIST: SportConfig[] = Object.values(SPORT_REGISTRY);

export const GENERAL_SPORT_CONFIG: SportConfig = {
  id: 'general',
  name: 'General',
  icon: 'chatbubble-ellipses',
  color: '#64748B',
  trackingMode: 'TIMER',
  metrics: [],
  eventExtraFields: [],
  eventExtraSchema: z.object({}),
  partnerFields: [],
  filters: [],
};

/** Full list of categories selectable on community feed posts and seeded in the database. */
export const POST_CATEGORY_SPORTS: SportConfig[] = [...SPORT_LIST, GENERAL_SPORT_CONFIG];

export function getSportConfig(sportIdOrName?: string | null): SportConfig {
  if (!sportIdOrName) return SPORT_REGISTRY.running;
  const raw = sportIdOrName.toLowerCase().replace(/[\s/-]+/g, '_');
  if (raw === 'general') return GENERAL_SPORT_CONFIG;
  if (raw in SPORT_REGISTRY) return SPORT_REGISTRY[raw as Exclude<SportId, 'general'>];
  if (raw === 'tennis' || raw === 'padel') return SPORT_REGISTRY.tennis_padel;
  if (raw === 'yoga' || raw === 'fitness') return SPORT_REGISTRY.yoga_fitness;
  return SPORT_REGISTRY.running;
}

export function validateEventExtra(
  sportIdOrName: string | undefined,
  metadata: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!metadata) return undefined;
  const config = getSportConfig(sportIdOrName);
  return config.eventExtraSchema.passthrough().parse(metadata);
}
