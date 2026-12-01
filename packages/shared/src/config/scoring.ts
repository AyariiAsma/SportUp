export type SportScoringId =
  | 'running'
  | 'cycling'
  | 'hiking'
  | 'swimming'
  | 'football'
  | 'basketball'
  | 'tennis_padel'
  | 'yoga_fitness';

export type SportLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'ELITE';

export interface SportScoringRule {
  sportId: SportScoringId;
  sportName: string;
  unitLabel: string;
  baseRate: number; // e.g. 10 pts per km, 4 pts per 100m, 25 pts per match, 1 pt per min
  unitScale: number; // e.g. 1 (for 1 km), 100 (for 100m in swimming), 1 (for 1 match / 1 min)
  antiCheat: {
    maxSpeedKmh?: number; // Flag activities with avg speed exceeding this
    minDurationSec?: number; // Reject sessions below this duration
    dailyCapPoints: number; // Maximum points earnable in a 24h window for this sport
  };
  levelThresholds: Record<SportLevel, number>;
  rulesExplanation: {
    baseText: string;
    bonusesText: string[];
    antiCheatText: string[];
  };
}

export const SPORT_SCORING_CONFIG: Record<SportScoringId, SportScoringRule> = {
  running: {
    sportId: 'running',
    sportName: 'Running',
    unitLabel: 'km',
    baseRate: 10,
    unitScale: 1,
    antiCheat: {
      maxSpeedKmh: 25,
      minDurationSec: 120, // 2 mins
      dailyCapPoints: 500,
    },
    levelThresholds: {
      BEGINNER: 0,
      INTERMEDIATE: 300,
      ADVANCED: 1000,
      ELITE: 3000,
    },
    rulesExplanation: {
      baseText: '10 pts per 1.0 km ran',
      bonusesText: [
        '+20 pts for attending an organized group run',
        '+30 pts for organizing an event with 3+ attendees',
        '+10 pts for setting a new personal record (PR)',
        '+5 pts for maintaining a 7-day active running streak',
      ],
      antiCheatText: [
        'Max realistic speed capped at 25 km/h (speeds above are ignored as vehicle speed)',
        'Minimum run duration: 2 minutes',
        'Daily cap: 500 points per day',
      ],
    },
  },

  cycling: {
    sportId: 'cycling',
    sportName: 'Cycling',
    unitLabel: 'km',
    baseRate: 3,
    unitScale: 1,
    antiCheat: {
      maxSpeedKmh: 65,
      minDurationSec: 180, // 3 mins
      dailyCapPoints: 500,
    },
    levelThresholds: {
      BEGINNER: 0,
      INTERMEDIATE: 400,
      ADVANCED: 1500,
      ELITE: 4000,
    },
    rulesExplanation: {
      baseText: '3 pts per 1.0 km cycled',
      bonusesText: [
        '+1 pt per 50 m elevation gain',
        '+20 pts for attending an organized group ride',
        '+30 pts for organizing an event with 3+ attendees',
      ],
      antiCheatText: [
        'Max realistic speed capped at 65 km/h',
        'Minimum duration: 3 minutes',
        'Daily cap: 500 points per day',
      ],
    },
  },

  hiking: {
    sportId: 'hiking',
    sportName: 'Hiking',
    unitLabel: 'km',
    baseRate: 8,
    unitScale: 1,
    antiCheat: {
      maxSpeedKmh: 15,
      minDurationSec: 300, // 5 mins
      dailyCapPoints: 400,
    },
    levelThresholds: {
      BEGINNER: 0,
      INTERMEDIATE: 300,
      ADVANCED: 1000,
      ELITE: 3000,
    },
    rulesExplanation: {
      baseText: '8 pts per 1.0 km hiked',
      bonusesText: [
        '+1 pt per 10 m elevation gain',
        '+20 pts for attending an organized group hike',
        '+30 pts for organizing an event with 3+ attendees',
      ],
      antiCheatText: [
        'Max speed capped at 15 km/h',
        'Minimum duration: 5 minutes',
        'Daily cap: 400 points per day',
      ],
    },
  },

  swimming: {
    sportId: 'swimming',
    sportName: 'Swimming',
    unitLabel: 'm',
    baseRate: 4,
    unitScale: 100, // 4 pts per 100m
    antiCheat: {
      minDurationSec: 60,
      dailyCapPoints: 300,
    },
    levelThresholds: {
      BEGINNER: 0,
      INTERMEDIATE: 200,
      ADVANCED: 800,
      ELITE: 2500,
    },
    rulesExplanation: {
      baseText: '4 pts per 100 m swam (e.g. 1000m = 40 pts)',
      bonusesText: [
        '+15 pts for endurance sessions over 1,000 m (1 km)',
        '+20 pts for attending an organized swim event',
      ],
      antiCheatText: [
        'Minimum session duration: 1 minute',
        'Daily cap: 300 points per day',
      ],
    },
  },

  football: {
    sportId: 'football',
    sportName: 'Football',
    unitLabel: 'match',
    baseRate: 25,
    unitScale: 1,
    antiCheat: {
      minDurationSec: 600, // 10 mins
      dailyCapPoints: 150,
    },
    levelThresholds: {
      BEGINNER: 0,
      INTERMEDIATE: 200,
      ADVANCED: 600,
      ELITE: 1800,
    },
    rulesExplanation: {
      baseText: '25 pts per match played',
      bonusesText: [
        '+10 pts for winning the match',
        '+5 pts for a draw',
        '+15 pts for organizing a match',
      ],
      antiCheatText: [
        'Minimum match duration: 10 minutes',
        'Daily cap: 150 points per day (up to ~3 matches)',
      ],
    },
  },

  basketball: {
    sportId: 'basketball',
    sportName: 'Basketball',
    unitLabel: 'match',
    baseRate: 25,
    unitScale: 1,
    antiCheat: {
      minDurationSec: 600,
      dailyCapPoints: 150,
    },
    levelThresholds: {
      BEGINNER: 0,
      INTERMEDIATE: 200,
      ADVANCED: 600,
      ELITE: 1800,
    },
    rulesExplanation: {
      baseText: '25 pts per match played',
      bonusesText: [
        '+10 pts for winning the match',
        '+5 pts for a draw',
        '+15 pts for organizing a match',
      ],
      antiCheatText: [
        'Minimum match duration: 10 minutes',
        'Daily cap: 150 points per day',
      ],
    },
  },

  tennis_padel: {
    sportId: 'tennis_padel',
    sportName: 'Tennis / Padel',
    unitLabel: 'match',
    baseRate: 25,
    unitScale: 1,
    antiCheat: {
      minDurationSec: 600,
      dailyCapPoints: 150,
    },
    levelThresholds: {
      BEGINNER: 0,
      INTERMEDIATE: 200,
      ADVANCED: 600,
      ELITE: 1800,
    },
    rulesExplanation: {
      baseText: '25 pts per match played',
      bonusesText: [
        '+10 pts for winning the match',
        '+5 pts for a draw',
        '+15 pts for organizing a match',
      ],
      antiCheatText: [
        'Minimum match duration: 10 minutes',
        'Daily cap: 150 points per day',
      ],
    },
  },

  yoga_fitness: {
    sportId: 'yoga_fitness',
    sportName: 'Yoga / Fitness',
    unitLabel: 'min',
    baseRate: 1,
    unitScale: 1, // 1 pt per minute
    antiCheat: {
      minDurationSec: 180, // 3 mins
      dailyCapPoints: 120,
    },
    levelThresholds: {
      BEGINNER: 0,
      INTERMEDIATE: 250,
      ADVANCED: 800,
      ELITE: 2400,
    },
    rulesExplanation: {
      baseText: '1 pt per active minute',
      bonusesText: [
        '+10 pts for attending a group studio class',
      ],
      antiCheatText: [
        'Minimum duration: 3 minutes',
        'Daily cap: 120 points per day',
      ],
    },
  },
};

export interface PointsLineItem {
  ruleKey: string;
  label: string;
  quantity: number;
  unitValue: number;
  points: number;
}

export interface ActivityScoringInput {
  sportId: string; // e.g. "running" or sport database ID or name
  distanceKm?: number | null;
  durationSec?: number | null;
  elevationGainM?: number | null;
  avgSpeedKmh?: number | null;
  maxSpeedKmh?: number | null;
  isGpsSpoofing?: boolean;
  metadata?: Record<string, unknown> | null;
  isEventAttendee?: boolean;
  isEventOrganizer?: boolean;
  eventAttendeeCount?: number;
  isPersonalRecord?: boolean;
  has7DayStreak?: boolean;
  matchResult?: 'WIN' | 'DRAW' | 'LOSS';
  isGroupClass?: boolean;
  currentDayPointsAlreadyEarned?: number; // to enforce daily caps
}

export interface ScoringOutput {
  totalPoints: number;
  lineItems: PointsLineItem[];
  isFlaggedCheating: boolean;
  cheatReason?: string;
}

/**
 * Normalizes any sport name or sport ID to our canonical SportScoringId
 */
export function normalizeSportScoringId(sportNameOrId: string): SportScoringId {
  const s = (sportNameOrId || '').toLowerCase().trim();
  if (s.includes('cycl') || s.includes('ride') || s.includes('velo') || s.includes('bike')) return 'cycling';
  if (s.includes('hik') || s.includes('randon')) return 'hiking';
  if (s.includes('swim') || s.includes('natat')) return 'swimming';
  if (s.includes('foot') || s.includes('soccer')) return 'football';
  if (s.includes('basket')) return 'basketball';
  if (s.includes('tennis') || s.includes('padel')) return 'tennis_padel';
  if (s.includes('yoga') || s.includes('fitness') || s.includes('gym') || s.includes('workout') || s.includes('hiit'))
    return 'yoga_fitness';
  return 'running';
}

/**
 * Pure scoring function: takes activity and context, outputs line items and total points.
 */
export function calculateActivityPoints(input: ActivityScoringInput): ScoringOutput {
  const sportId = normalizeSportScoringId(input.sportId);
  const rule = SPORT_SCORING_CONFIG[sportId];
  const lineItems: PointsLineItem[] = [];

  const durationSec = Math.max(0, input.durationSec ?? 0);
  const distanceKm = Math.max(0, input.distanceKm ?? 0);
  const elevationGainM = Math.max(0, input.elevationGainM ?? 0);

  // 0. Anti-cheat: explicit GPS spoofing flag
  if (input.isGpsSpoofing || input.metadata?.gpsSpoofing === true || input.metadata?.isFlaggedCheating === true) {
    return {
      totalPoints: 0,
      lineItems: [],
      isFlaggedCheating: true,
      cheatReason: 'Activity flagged for GPS spoofing.',
    };
  }

  // 1. Anti-cheat: minimum duration check
  if (rule.antiCheat.minDurationSec && durationSec < rule.antiCheat.minDurationSec) {
    return {
      totalPoints: 0,
      lineItems: [],
      isFlaggedCheating: true,
      cheatReason: `Activity duration (${durationSec}s) is shorter than minimum allowed (${rule.antiCheat.minDurationSec}s).`,
    };
  }

  // 2. Anti-cheat: max realistic speed / vehicle speed / GPS spike check
  const calculatedSpeedKmh =
    input.avgSpeedKmh && input.avgSpeedKmh > 0
      ? input.avgSpeedKmh
      : durationSec > 0
      ? distanceKm / (durationSec / 3600)
      : 0;

  if (rule.antiCheat.maxSpeedKmh && calculatedSpeedKmh > rule.antiCheat.maxSpeedKmh) {
    return {
      totalPoints: 0,
      lineItems: [],
      isFlaggedCheating: true,
      cheatReason: `Average speed (${calculatedSpeedKmh.toFixed(1)} km/h) exceeds maximum realistic human speed (${rule.antiCheat.maxSpeedKmh} km/h).`,
    };
  }

  // Check peak GPS spike / vehicle speed (e.g. > 1.8x sport max speed)
  if (
    rule.antiCheat.maxSpeedKmh &&
    input.maxSpeedKmh &&
    input.maxSpeedKmh > rule.antiCheat.maxSpeedKmh * 1.8
  ) {
    return {
      totalPoints: 0,
      lineItems: [],
      isFlaggedCheating: true,
      cheatReason: `Peak speed (${input.maxSpeedKmh.toFixed(1)} km/h) suggests vehicle travel or GPS spoofing.`,
    };
  }

  // 3. Base points calculation
  switch (sportId) {
    case 'running': {
      if (distanceKm > 0) {
        const roundedKm = Math.round(distanceKm * 10) / 10;
        const pts = Math.round(roundedKm * rule.baseRate);
        if (pts > 0) {
          lineItems.push({
            ruleKey: 'BASE_DISTANCE',
            label: `Running · ${roundedKm} km × 10 pts`,
            quantity: roundedKm,
            unitValue: rule.baseRate,
            points: pts,
          });
        }
      }
      break;
    }

    case 'cycling': {
      if (distanceKm > 0) {
        const roundedKm = Math.round(distanceKm * 10) / 10;
        const pts = Math.round(roundedKm * rule.baseRate);
        if (pts > 0) {
          lineItems.push({
            ruleKey: 'BASE_DISTANCE',
            label: `Cycling · ${roundedKm} km × 3 pts`,
            quantity: roundedKm,
            unitValue: rule.baseRate,
            points: pts,
          });
        }
      }
      if (elevationGainM >= 50) {
        const elevationSteps = Math.floor(elevationGainM / 50);
        lineItems.push({
          ruleKey: 'ELEVATION_BONUS',
          label: `Elevation Gain · +${elevationGainM}m (${elevationSteps} × 50m)`,
          quantity: elevationGainM,
          unitValue: 1,
          points: elevationSteps,
        });
      }
      break;
    }

    case 'hiking': {
      if (distanceKm > 0) {
        const roundedKm = Math.round(distanceKm * 10) / 10;
        const pts = Math.round(roundedKm * rule.baseRate);
        if (pts > 0) {
          lineItems.push({
            ruleKey: 'BASE_DISTANCE',
            label: `Hiking · ${roundedKm} km × 8 pts`,
            quantity: roundedKm,
            unitValue: rule.baseRate,
            points: pts,
          });
        }
      }
      if (elevationGainM >= 10) {
        const elevationSteps = Math.floor(elevationGainM / 10);
        lineItems.push({
          ruleKey: 'ELEVATION_BONUS',
          label: `Elevation Gain · +${elevationGainM}m (${elevationSteps} × 10m)`,
          quantity: elevationGainM,
          unitValue: 1,
          points: elevationSteps,
        });
      }
      break;
    }

    case 'swimming': {
      // Distance in meters: distanceKm * 1000 or metadata laps
      let meters = distanceKm * 1000;
      if (meters === 0 && input.metadata && typeof input.metadata.laps === 'number') {
        const pool = (typeof input.metadata.poolLengthM === 'number' && input.metadata.poolLengthM > 0)
          ? input.metadata.poolLengthM
          : 25;
        meters = input.metadata.laps * pool;
      }
      if (meters > 0) {
        const hundreds = Math.floor(meters / 100);
        const pts = hundreds * rule.baseRate;
        if (pts > 0) {
          lineItems.push({
            ruleKey: 'BASE_DISTANCE',
            label: `Swimming · ${meters}m (${hundreds} × 100m × 4 pts)`,
            quantity: meters,
            unitValue: rule.baseRate,
            points: pts,
          });
        }
        if (meters >= 1000) {
          lineItems.push({
            ruleKey: 'LONG_SESSION_BONUS',
            label: `Endurance Session (> 1,000m)`,
            quantity: 1,
            unitValue: 15,
            points: 15,
          });
        }
      }
      break;
    }

    case 'football':
    case 'basketball':
    case 'tennis_padel': {
      lineItems.push({
        ruleKey: 'MATCH_PLAYED',
        label: `${rule.sportName} · Match Played`,
        quantity: 1,
        unitValue: 25,
        points: 25,
      });

      const res = input.matchResult || (input.metadata?.result as any);
      if (res === 'WIN') {
        lineItems.push({
          ruleKey: 'MATCH_WIN',
          label: `Match Victory`,
          quantity: 1,
          unitValue: 10,
          points: 10,
        });
      } else if (res === 'DRAW') {
        lineItems.push({
          ruleKey: 'MATCH_DRAW',
          label: `Match Draw`,
          quantity: 1,
          unitValue: 5,
          points: 5,
        });
      }

      if (input.isEventOrganizer) {
        lineItems.push({
          ruleKey: 'ORGANIZER_BONUS',
          label: `Match Organizer`,
          quantity: 1,
          unitValue: 15,
          points: 15,
        });
      }
      break;
    }

    case 'yoga_fitness': {
      const activeMinutes = Math.max(1, Math.floor(durationSec / 60));
      const pts = activeMinutes * rule.baseRate;
      lineItems.push({
        ruleKey: 'BASE_TIME',
        label: `Active Workout · ${activeMinutes} min × 1 pt`,
        quantity: activeMinutes,
        unitValue: rule.baseRate,
        points: pts,
      });

      if (input.isGroupClass) {
        lineItems.push({
          ruleKey: 'GROUP_CLASS_BONUS',
          label: `Group Class Attendance`,
          quantity: 1,
          unitValue: 10,
          points: 10,
        });
      }
      break;
    }
  }

  // 4. Universal Bonuses
  if (input.isEventAttendee) {
    lineItems.push({
      ruleKey: 'EVENT_ATTENDANCE',
      label: `Group Event Attendance`,
      quantity: 1,
      unitValue: 20,
      points: 20,
    });
  }

  if (input.isEventOrganizer && (input.eventAttendeeCount ?? 0) >= 3) {
    lineItems.push({
      ruleKey: 'ORGANIZER_LARGE_EVENT',
      label: `Organized Event (3+ attendees)`,
      quantity: 1,
      unitValue: 30,
      points: 30,
    });
  }

  if (input.isPersonalRecord) {
    lineItems.push({
      ruleKey: 'PERSONAL_RECORD',
      label: `Personal Record (PR) Achieved`,
      quantity: 1,
      unitValue: 10,
      points: 10,
    });
  }

  if (input.has7DayStreak) {
    lineItems.push({
      ruleKey: 'STREAK_BONUS',
      label: `7-Day Active Streak`,
      quantity: 1,
      unitValue: 5,
      points: 5,
    });
  }

  let totalPoints = lineItems.reduce((sum, item) => sum + item.points, 0);

  // 5. Anti-cheat: Daily Cap Enforcement
  const alreadyEarned = input.currentDayPointsAlreadyEarned ?? 0;
  const remainingAllowance = Math.max(0, rule.antiCheat.dailyCapPoints - alreadyEarned);

  if (totalPoints > remainingAllowance) {
    const cappedPoints = remainingAllowance;
    const diff = totalPoints - cappedPoints;
    if (diff > 0 && cappedPoints >= 0) {
      lineItems.push({
        ruleKey: 'DAILY_CAP_ADJUSTMENT',
        label: `Daily Cap Adjustment (Max ${rule.antiCheat.dailyCapPoints} pts/day)`,
        quantity: 1,
        unitValue: -diff,
        points: -diff,
      });
      totalPoints = cappedPoints;
    }
  }

  return {
    totalPoints: Math.max(0, totalPoints),
    lineItems,
    isFlaggedCheating: false,
  };
}

export interface SportLevelProgress {
  sportId: SportScoringId;
  points: number;
  level: SportLevel;
  nextLevel: SportLevel | null;
  pointsToNextLevel: number;
  progressPercent: number; // 0 to 100
  thresholds: Record<SportLevel, number>;
}

/**
 * Calculates level and progress towards next level for a given sport and score.
 */
export function calculateSportLevel(points: number, sportId: string): SportLevelProgress {
  const normId = normalizeSportScoringId(sportId);
  const rule = SPORT_SCORING_CONFIG[normId];
  const thresholds = rule.levelThresholds;
  const pts = Math.max(0, points);

  let currentLevel: SportLevel = 'BEGINNER';
  let nextLevel: SportLevel | null = 'INTERMEDIATE';

  if (pts >= thresholds.ELITE) {
    currentLevel = 'ELITE';
    nextLevel = null;
  } else if (pts >= thresholds.ADVANCED) {
    currentLevel = 'ADVANCED';
    nextLevel = 'ELITE';
  } else if (pts >= thresholds.INTERMEDIATE) {
    currentLevel = 'INTERMEDIATE';
    nextLevel = 'ADVANCED';
  } else {
    currentLevel = 'BEGINNER';
    nextLevel = 'INTERMEDIATE';
  }

  if (!nextLevel) {
    return {
      sportId: normId,
      points: pts,
      level: currentLevel,
      nextLevel: null,
      pointsToNextLevel: 0,
      progressPercent: 100,
      thresholds,
    };
  }

  const currentLevelFloor = thresholds[currentLevel];
  const nextLevelCeiling = thresholds[nextLevel];
  const span = nextLevelCeiling - currentLevelFloor;
  const progressPercent = Math.min(100, Math.max(0, Math.round(((pts - currentLevelFloor) / span) * 100)));
  const pointsToNextLevel = Math.max(0, nextLevelCeiling - pts);

  return {
    sportId: normId,
    points: pts,
    level: currentLevel,
    nextLevel,
    pointsToNextLevel,
    progressPercent,
    thresholds,
  };
}
