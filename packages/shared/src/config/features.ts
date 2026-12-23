export const FEATURE_CATEGORIES = [
  'CORE',
  'COMMUNITY',
  'RETENTION',
  'GROWTH',
  'PREMIUM',
  'SAFETY',
] as const;

export type FeatureCategory = (typeof FEATURE_CATEGORIES)[number];

export type FeatureKey =
  | 'auth'
  | 'tracking'
  | 'privacy'
  | 'liveBeacon'
  | 'events'
  | 'chat'
  | 'notifications'
  | 'points'
  | 'feed'
  | 'partners'
  | 'clubs'
  | 'leaderboard'
  | 'leaderboardAdvancedFilters'
  | 'motivation'
  | 'goals'
  | 'kudos'
  | 'challenges'
  | 'weeklyRecap'
  | 'analytics'
  | 'stravaImport'
  | 'shareCards'
  | 'inviteLinks'
  | 'feedbackInbox'
  | 'storeReview'
  | 'premium'
  | 'routeBuilder';

export type FeaturePresetName = 'MINIMAL' | 'STANDARD' | 'FULL';

export interface LocalizedFeatureText {
  en: string;
  fr: string;
  ar: string;
}

export interface FeatureDefinition {
  key: FeatureKey;
  label: LocalizedFeatureText;
  description: string;
  category: FeatureCategory;
  defaultEnabled: boolean;
  /** Hard dependencies: if any dependency is disabled for a user, this feature resolves to false. */
  dependsOn: readonly FeatureKey[];
  /** Soft dependencies: sub-sections hide or fall back gracefully; parent stays enabled. */
  softDependsOn: readonly FeatureKey[];
  /** Features essential to auth, recording, or user safety that can never be disabled. */
  lockedOn: boolean;
  /** True when native mobile build / store credentials are required to unlock full behavior. */
  requiresBuild: boolean;
  /** Screens/tabs and API endpoints governed by this flag (used for route guard & docs generation). */
  controls: {
    screens: readonly string[];
    apiRoutes: readonly string[];
  };
}

export interface FeatureFlagState {
  key: string;
  enabled: boolean;
  rolloutPercent: number;
  allowUserIds: string[];
  denyUserIds: string[];
  updatedBy?: string | null;
  updatedAt?: string | Date;
  note?: string | null;
}

export const FEATURE_REGISTRY: readonly FeatureDefinition[] = [
  // ─── CORE ────────────────────────────────────────────────
  {
    key: 'auth',
    label: {
      en: 'Authentication & Profiles',
      fr: 'Authentification et profils',
      ar: 'المصادقة والملفات الشخصية',
    },
    description: 'Sign up, login, password reset, Google Sign-In, onboarding, and athlete profiles.',
    category: 'CORE',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: [],
    lockedOn: true,
    requiresBuild: false,
    controls: {
      screens: ['(auth)/*', 'onboarding', '(app)/location', '(app)/(tabs)/profile', '(app)/profile/edit', '(app)/user/[id]'],
      apiRoutes: ['/api/v1/auth/*', '/api/v1/sports/*', '/api/v1/users/*', '/api/v1/media/*'],
    },
  },
  {
    key: 'tracking',
    label: {
      en: 'Activity Tracking',
      fr: 'Suivi des activités',
      ar: 'تتبع الأنشطة',
    },
    description: 'Multi-sport GPS, timer, and match tracking, splits, offline queue, crash recovery, and My Activities.',
    category: 'CORE',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: [],
    lockedOn: true,
    requiresBuild: true,
    controls: {
      screens: ['(app)/track', '(app)/run/live', '(app)/run/history', '(app)/run/[id]'],
      apiRoutes: [
        'POST /api/v1/runs/sync',
        'GET /api/v1/runs/my-runs',
        'GET /api/v1/runs/:id',
        'PATCH /api/v1/runs/:id',
        'DELETE /api/v1/runs/:id',
        'POST /api/v1/runs/:id/photos',
        'GET /api/v1/runs/:id/gpx',
        '/api/v1/segments/*',
      ],
    },
  },
  {
    key: 'events',
    label: {
      en: 'Events & Sessions',
      fr: 'Événements et séances',
      ar: 'الفعاليات والحصص',
    },
    description: 'Create, discover, join, check in, view results, and get weather updates for group sports events.',
    category: 'CORE',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: ['points', 'kudos'],
    lockedOn: false,
    requiresBuild: true,
    controls: {
      screens: ['(tabs)/index', '(tabs)/events', '(app)/event/create', '(app)/event/edit', '(app)/event/[id]', '(app)/event/[id]/checkin', '(app)/event/[id]/results'],
      apiRoutes: ['/api/v1/events/*', 'POST /api/v1/reports'],
    },
  },
  {
    key: 'chat',
    label: {
      en: 'Messages & Chat',
      fr: 'Messages et discussions',
      ar: 'الرسائل والمحادثات',
    },
    description: 'Direct and group messaging with real-time WebSocket delivery, unread badges, and offline outbox retry.',
    category: 'CORE',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: ['notifications'],
    lockedOn: false,
    requiresBuild: true,
    controls: {
      screens: ['(tabs) Messages tab', '(app)/chat/index', '(app)/chat/[id]', '(app)/chat/new-direct', '(app)/chat/new-group'],
      apiRoutes: ['/api/v1/chat/*', '/api/v1/conversations/*', 'GET /api/v1/ws'],
    },
  },
  {
    key: 'notifications',
    label: {
      en: 'Notifications',
      fr: 'Notifications',
      ar: 'الإشعارات',
    },
    description: 'In-app notifications, Expo push delivery, category toggles, and quiet hours.',
    category: 'CORE',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: [],
    lockedOn: false,
    requiresBuild: true,
    controls: {
      screens: ['(app)/notifications', '(app)/settings (Notifications)'],
      apiRoutes: ['/api/v1/notifications/*'],
    },
  },
  {
    key: 'points',
    label: {
      en: 'Per-Sport Points Ledger',
      fr: 'Points par sport',
      ar: 'نقاط كل رياضة',
    },
    description: 'Auditable per-sport points transactions, breakdown cards, levels, and scoring rules.',
    category: 'CORE',
    defaultEnabled: true,
    dependsOn: ['tracking'],
    softDependsOn: [],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(app)/points/index', '(app)/points/rules', '(app)/run/[id] (PointsBreakdownCard)'],
      apiRoutes: [
        'GET /api/v1/points/me',
        'GET /api/v1/me/points',
        'GET /api/v1/points/history',
        'GET /api/v1/me/points/history',
        'GET /api/v1/users/:userId/points',
        'GET /api/v1/points/rules',
        'GET /api/v1/points/activities/:id',
        'GET /api/v1/activities/:id/points',
        'GET /api/v1/rank/users/:userId',
      ],
    },
  },

  // ─── SAFETY ──────────────────────────────────────────────
  {
    key: 'privacy',
    label: {
      en: 'Privacy, Export & Account Deletion',
      fr: 'Confidentialité, export et suppression',
      ar: 'الخصوصية وتصدير البيانات وحذف الحساب',
    },
    description: 'Home privacy zones, activity map hiding/visibility defaults, JSON data export, legal policies, and account deletion.',
    category: 'SAFETY',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: [],
    lockedOn: true,
    requiresBuild: true,
    controls: {
      screens: ['(app)/settings/privacy-zones', '(app)/settings/legal', '(app)/settings (Export & Delete Account)'],
      apiRoutes: ['/api/v1/privacy/*', 'GET /api/v1/users/me/export', 'DELETE /api/v1/users/me', '/legal/*'],
    },
  },
  {
    key: 'liveBeacon',
    label: {
      en: 'Live Safety Beacon',
      fr: 'Balise de sécurité en direct',
      ar: 'منارة الأمان المباشرة',
    },
    description: 'Share live GPS coordinates during workouts with up to 3 trusted contacts.',
    category: 'SAFETY',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: [],
    lockedOn: true,
    requiresBuild: true,
    controls: {
      screens: ['(app)/run/live (Beacon button & modal)'],
      apiRoutes: ['/api/v1/beacon/*'],
    },
  },

  // ─── COMMUNITY ───────────────────────────────────────────
  {
    key: 'feed',
    label: {
      en: 'Social Feed',
      fr: 'Fil d’actualité',
      ar: 'آخر الأخبار',
    },
    description: 'Community posts, photo uploads, likes, comments, and @mentions.',
    category: 'COMMUNITY',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: ['tracking', 'events'],
    lockedOn: false,
    requiresBuild: true,
    controls: {
      screens: ['(tabs)/index (Feed segment)', '(tabs)/feed', '(app)/post/create', '(tabs)/home (Feed preview)'],
      apiRoutes: ['/api/v1/posts/*', '/api/v1/feed/*'],
    },
  },
  {
    key: 'partners',
    label: {
      en: 'Training Partners',
      fr: 'Partenaires d’entraînement',
      ar: 'شركاء التمرين',
    },
    description: 'Find, suggest, request, and accept local training partners (opens direct chat when chat is enabled, or shows match status fallback).',
    category: 'COMMUNITY',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: ['chat'],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(tabs)/index (Partners segment)', '(app)/partners/index', '(app)/partners/[id]', '(app)/partners/create', '(tabs)/home (Suggested Partners)'],
      apiRoutes: ['/api/v1/partners/*'],
    },
  },
  {
    key: 'clubs',
    label: {
      en: 'Sport Communities & Clubs',
      fr: 'Communautés et clubs',
      ar: 'المجتمعات والنوادي',
    },
    description: 'Official per-sport communities and local clubs with memberships, announcements, and optional events/leaderboard tabs.',
    category: 'COMMUNITY',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: ['events', 'leaderboard', 'inviteLinks'],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(tabs)/index (Clubs segment)', '(app)/club/index', '(app)/club/[id]', '(app)/club/create'],
      apiRoutes: ['/api/v1/clubs/*', 'GET /api/v1/me/clubs'],
    },
  },
  {
    key: 'leaderboard',
    label: {
      en: 'Leaderboards',
      fr: 'Classements',
      ar: 'لوحة الصدارة',
    },
    description: 'Per-sport global, city, club, following, and near-me rankings with pinned personal rank and privacy aliases.',
    category: 'COMMUNITY',
    defaultEnabled: true,
    dependsOn: ['points'],
    softDependsOn: [],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(tabs)/leaderboard', '(tabs)/home (Your rank card)', '(app)/club/[id] (Leaderboard sub-tab)'],
      apiRoutes: ['GET /api/v1/leaderboard', 'GET /api/v1/points/leaderboard', 'GET /api/v1/rank/leaderboard'],
    },
  },
  {
    key: 'leaderboardAdvancedFilters',
    label: {
      en: 'Leaderboard Advanced Filters',
      fr: 'Filtres avancés du classement',
      ar: 'فلاتر الترتيب المتقدمة',
    },
    description: 'Optional City and Near Me controls on the leaderboard screen.',
    category: 'COMMUNITY',
    defaultEnabled: false,
    dependsOn: ['leaderboard'],
    softDependsOn: [],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(tabs)/leaderboard (City & Near Me controls)'],
      apiRoutes: ['GET /api/v1/leaderboard?scope=city&nearMe=true'],
    },
  },

  // ─── RETENTION ───────────────────────────────────────────
  {
    key: 'motivation',
    label: {
      en: 'Daily Motivation',
      fr: 'Motivation quotidienne',
      ar: 'التحفيز اليومي',
    },
    description: 'Daily inspirational athlete quote card and likes on Home.',
    category: 'RETENTION',
    defaultEnabled: true,
    dependsOn: [],
    softDependsOn: [],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(tabs)/home (Daily Motivation card)'],
      apiRoutes: ['/api/v1/motivation/*'],
    },
  },
  {
    key: 'goals',
    label: {
      en: 'Goals, Streaks & Personal Records',
      fr: 'Objectifs, séries et records',
      ar: 'الأهداف والسلاسل والأرقام القياسية',
    },
    description: 'Weekly/monthly training goals, streak counters, and personal record tracking.',
    category: 'RETENTION',
    defaultEnabled: true,
    dependsOn: ['tracking'],
    softDependsOn: ['storeReview'],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(app)/profile/goals', '(app)/profile/personal-records'],
      apiRoutes: [
        'GET /api/v1/analytics/goals',
        'POST /api/v1/analytics/goals',
        'DELETE /api/v1/analytics/goals/:id',
        'GET /api/v1/analytics/streaks',
        'GET /api/v1/analytics/personal-records',
      ],
    },
  },
  {
    key: 'kudos',
    label: {
      en: 'Activity Kudos',
      fr: 'Félicitations (Kudos)',
      ar: 'إعجابات الأنشطة',
    },
    description: 'One-tap kudos encouragement on completed activities.',
    category: 'RETENTION',
    defaultEnabled: true,
    dependsOn: ['tracking'],
    softDependsOn: ['notifications'],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(app)/run/[id] (Kudos button)', '(app)/settings (Activity Kudos toggle)'],
      apiRoutes: ['POST /api/v1/runs/:id/kudos', 'GET /api/v1/runs/:id/kudos'],
    },
  },
  {
    key: 'challenges',
    label: {
      en: 'Challenges & Badges',
      fr: 'Défis et badges',
      ar: 'التحديات والشارات',
    },
    description: 'Monthly distance/elevation/streak challenges and milestone badges.',
    category: 'RETENTION',
    defaultEnabled: false,
    dependsOn: ['tracking', 'points'],
    softDependsOn: ['clubs'],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(app)/challenges/index', '(app)/settings (Challenge toggle)'],
      apiRoutes: ['/api/v1/challenges/*'],
    },
  },
  {
    key: 'weeklyRecap',
    label: {
      en: 'Weekly Recap Card & Push',
      fr: 'Bilan hebdomadaire',
      ar: 'الملخص الأسبوعي',
    },
    description: 'Weekly summary card and notification push (falls back to Activity History if Analytics is off).',
    category: 'RETENTION',
    defaultEnabled: false,
    dependsOn: ['tracking', 'points'],
    softDependsOn: ['analytics', 'notifications'],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(tabs)/home (WeeklyRecapCard)', '(tabs)/analytics (WeeklyRecapCard)', '(app)/settings (Weekly Recap toggle)'],
      apiRoutes: ['GET /api/v1/analytics/weekly-recap', 'POST /api/v1/analytics/weekly-recap/dispatch'],
    },
  },
  {
    key: 'analytics',
    label: {
      en: 'Performance Analytics',
      fr: 'Statistiques avancées',
      ar: 'تحليلات الأداء',
    },
    description: 'Dashboard charts, distance timelines, and training load breakdown.',
    category: 'RETENTION',
    defaultEnabled: false,
    dependsOn: ['tracking'],
    softDependsOn: ['premium'],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(tabs)/analytics'],
      apiRoutes: ['GET /api/v1/analytics/dashboard'],
    },
  },

  // ─── GROWTH ──────────────────────────────────────────────
  {
    key: 'stravaImport',
    label: {
      en: 'GPX / TCX / FIT / Strava Import',
      fr: 'Import GPX / TCX / FIT / Strava',
      ar: 'استيراد ملفات الأنشطة',
    },
    description: 'Import workouts from GPX, TCX, Garmin FIT, or Strava ZIP archives.',
    category: 'GROWTH',
    defaultEnabled: false,
    dependsOn: ['tracking'],
    softDependsOn: ['points', 'challenges'],
    lockedOn: false,
    requiresBuild: true,
    controls: {
      screens: ['(app)/run/history (Import File button)'],
      apiRoutes: ['POST /api/v1/runs/import-gpx', 'POST /api/v1/runs/import-file'],
    },
  },
  {
    key: 'shareCards',
    label: {
      en: 'Story Share Cards',
      fr: 'Cartes de partage',
      ar: 'بطاقات مشاركة الأنشطة',
    },
    description: 'Generate Instagram-story workout image cards with route and stats.',
    category: 'GROWTH',
    defaultEnabled: false,
    dependsOn: ['tracking'],
    softDependsOn: [],
    lockedOn: false,
    requiresBuild: true,
    controls: {
      screens: ['(app)/run/[id] (Share Story Card modal)'],
      apiRoutes: [],
    },
  },
  {
    key: 'inviteLinks',
    label: {
      en: 'Invite Deep Links',
      fr: 'Liens d’invitation',
      ar: 'روابط الدعوة',
    },
    description: 'Shareable deep links to join clubs, events, or run with friends.',
    category: 'GROWTH',
    defaultEnabled: false,
    dependsOn: [],
    softDependsOn: ['clubs', 'events', 'chat'],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(app)/invite/[type]/[id]', '(tabs)/profile (Invite Friends)', '(app)/club/[id] (Share)', '(app)/event/[id] (Share)'],
      apiRoutes: ['GET /api/v1/growth/invite/:type/:id'],
    },
  },
  {
    key: 'feedbackInbox',
    label: {
      en: 'Feedback & Bug Report Inbox',
      fr: 'Boîte de retours et bugs',
      ar: 'صندوق الملاحظات والأخطاء',
    },
    description: 'In-app user bug/feedback submission and admin triage inbox.',
    category: 'GROWTH',
    defaultEnabled: false,
    dependsOn: [],
    softDependsOn: [],
    lockedOn: false,
    requiresBuild: false,
    controls: {
      screens: ['(app)/settings/feedback', '(app)/admin/feedback'],
      apiRoutes: ['POST /api/v1/growth/feedback', 'GET /api/v1/growth/feedback/mine'],
    },
  },
  {
    key: 'storeReview',
    label: {
      en: 'In-App Store Review Prompt',
      fr: 'Demande d’avis store',
      ar: 'تقييم التطبيق في المتجر',
    },
    description: 'Milestone-gated App Store / Play Store rating prompt after positive moments.',
    category: 'GROWTH',
    defaultEnabled: false,
    dependsOn: [],
    softDependsOn: ['events', 'goals'],
    lockedOn: false,
    requiresBuild: true,
    controls: {
      screens: ['(app)/run/live (post-PR/streak prompt)', '(app)/event/[id] (post-event prompt)'],
      apiRoutes: ['POST /api/v1/growth/review-prompt/check'],
    },
  },

  // ─── PREMIUM ─────────────────────────────────────────────
  {
    key: 'premium',
    label: {
      en: 'SportUp Pro (Optional)',
      fr: 'SportUp Pro (Optionnel)',
      ar: 'اشتراك SportUp Pro',
    },
    description: 'Optional RevenueCat subscription, ACWR training load, and personal heatmap.',
    category: 'PREMIUM',
    defaultEnabled: false,
    dependsOn: [],
    softDependsOn: ['analytics', 'routeBuilder', 'tracking'],
    lockedOn: false,
    requiresBuild: true,
    controls: {
      screens: ['(app)/premium/index', '(app)/settings (SportUp Pro)', '(tabs)/analytics (ACWR & Heatmap)', '(app)/run/history (Pro upsell)'],
      apiRoutes: ['/api/v1/billing/*', 'GET /api/v1/analytics/premium-insights'],
    },
  },
  {
    key: 'routeBuilder',
    label: {
      en: 'Custom Route Builder',
      fr: 'Créateur d’itinéraires',
      ar: 'منشئ المسارات المخصصة',
    },
    description: 'Tap-to-plan custom GPS waypoint routes with distance & elevation estimates.',
    category: 'PREMIUM',
    defaultEnabled: false,
    dependsOn: ['tracking'],
    softDependsOn: ['premium'],
    lockedOn: false,
    requiresBuild: true,
    controls: {
      screens: ['(app)/routes/builder'],
      apiRoutes: ['/api/v1/custom-routes/*'],
    },
  },
] as const;

export const FEATURE_MAP: Record<FeatureKey, FeatureDefinition> = FEATURE_REGISTRY.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<FeatureKey, FeatureDefinition>
);

export const FEATURE_KEYS: FeatureKey[] = FEATURE_REGISTRY.map((f) => f.key);

export const FEATURE_PRESETS: Record<FeaturePresetName, Record<FeatureKey, boolean>> = {
  MINIMAL: {
    auth: true,
    tracking: true,
    privacy: true,
    liveBeacon: true,
    events: true,
    chat: true,
    notifications: true,
    points: true,
    feed: false,
    partners: false,
    clubs: false,
    leaderboard: false,
    leaderboardAdvancedFilters: false,
    motivation: false,
    goals: false,
    kudos: false,
    challenges: false,
    weeklyRecap: false,
    analytics: false,
    stravaImport: false,
    shareCards: false,
    inviteLinks: false,
    feedbackInbox: false,
    storeReview: false,
    premium: false,
    routeBuilder: false,
  },
  STANDARD: {
    auth: true,
    tracking: true,
    privacy: true,
    liveBeacon: true,
    events: true,
    chat: true,
    notifications: true,
    points: true,
    feed: true,
    partners: true,
    clubs: true,
    leaderboard: true,
    leaderboardAdvancedFilters: false,
    motivation: true,
    goals: true,
    kudos: true,
    challenges: false,
    weeklyRecap: false,
    analytics: false,
    stravaImport: false,
    shareCards: false,
    inviteLinks: false,
    feedbackInbox: false,
    storeReview: true,
    premium: false,
    routeBuilder: false,
  },
  FULL: {
    auth: true,
    tracking: true,
    privacy: true,
    liveBeacon: true,
    events: true,
    chat: true,
    notifications: true,
    points: true,
    feed: true,
    partners: true,
    clubs: true,
    leaderboard: true,
    leaderboardAdvancedFilters: true,
    motivation: true,
    goals: true,
    kudos: true,
    challenges: true,
    weeklyRecap: true,
    analytics: true,
    stravaImport: true,
    shareCards: true,
    inviteLinks: true,
    feedbackInbox: true,
    storeReview: true,
    premium: true,
    routeBuilder: true,
  },
};

export type FeatureFlagInputMap =
  | Record<string, Partial<FeatureFlagState> | undefined>
  | Array<Partial<FeatureFlagState> & { key: string }>
  | null
  | undefined;

function normalizeFlagMap(
  flags: FeatureFlagInputMap
): Record<string, Partial<FeatureFlagState> | undefined> {
  if (!flags) return {};
  if (Array.isArray(flags)) {
    const out: Record<string, Partial<FeatureFlagState>> = {};
    for (const item of flags) {
      if (item && typeof item.key === 'string') {
        out[item.key] = item;
      }
    }
    return out;
  }
  return flags;
}

/**
 * Deterministic 0..99 rollout bucket from FNV-1a 32-bit hash of `${userId}:${key}`.
 */
export function computeFeatureRolloutBucket(userId: string, key: string): number {
  const input = `${userId}:${key}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 100;
}

function resolveWithVisited(
  key: string,
  flagMap: Record<string, Partial<FeatureFlagState> | undefined>,
  userId: string | null | undefined,
  visited: Set<string>
): boolean {
  const def = FEATURE_MAP[key as FeatureKey];
  if (!def) {
    // Unknown flag key falls back safely to disabled
    return false;
  }

  if (def.lockedOn) {
    return true;
  }

  if (visited.has(key)) {
    return false;
  }
  visited.add(key);

  // Hard dependencies must all be enabled for this user
  for (const dep of def.dependsOn) {
    if (!resolveWithVisited(dep, flagMap, userId, visited)) {
      visited.delete(key);
      return false;
    }
  }
  visited.delete(key);

  const row = flagMap[key];

  // Deny list always overrides enabled/allow/rollout
  if (userId && Array.isArray(row?.denyUserIds) && row.denyUserIds.includes(userId)) {
    return false;
  }

  // Allow list grants test/beta users access when hard dependencies are met
  if (userId && Array.isArray(row?.allowUserIds) && row.allowUserIds.includes(userId)) {
    return true;
  }

  const baseEnabled =
    typeof row?.enabled === 'boolean' ? row.enabled : def.defaultEnabled;
  if (!baseEnabled) {
    return false;
  }

  const rollout =
    typeof row?.rolloutPercent === 'number'
      ? Math.max(0, Math.min(100, Math.floor(row.rolloutPercent)))
      : 100;

  if (rollout >= 100) return true;
  if (rollout <= 0) return false;
  if (!userId) return false;

  return computeFeatureRolloutBucket(userId, def.key) < rollout;
}

/**
 * Pure feature resolver supporting defaults, lockedOn, hard dependsOn,
 * allow/deny lists, and stable percentage rollouts.
 * Soft dependencies (softDependsOn) never disable the parent feature.
 */
export function isFeatureEnabled(
  key: FeatureKey | string,
  flags?: FeatureFlagInputMap,
  userId?: string | null
): boolean {
  const flagMap = normalizeFlagMap(flags);
  return resolveWithVisited(key, flagMap, userId, new Set<string>());
}

/**
 * Resolves all registered features into a flat key -> boolean map for a user.
 */
export function resolveAllFeatures(
  flags?: FeatureFlagInputMap,
  userId?: string | null
): Record<FeatureKey, boolean> {
  const flagMap = normalizeFlagMap(flags);
  const result = {} as Record<FeatureKey, boolean>;
  for (const def of FEATURE_REGISTRY) {
    result[def.key] = resolveWithVisited(def.key, flagMap, userId, new Set<string>());
  }
  return result;
}

/**
 * Returns default resolved map directly from FEATURE_REGISTRY defaults (for offline/cold-start fallback).
 */
export function getDefaultFeatureMap(): Record<FeatureKey, boolean> {
  return resolveAllFeatures(null, null);
}

/**
 * Returns both hard and soft dependents of a given feature key so admin UI/API can warn accurately.
 */
export function getDependentFeatures(key: FeatureKey): {
  hardDependents: FeatureKey[];
  softDependents: FeatureKey[];
} {
  const hardDependents: FeatureKey[] = [];
  const softDependents: FeatureKey[] = [];
  for (const def of FEATURE_REGISTRY) {
    if (def.key === key) continue;
    if (def.dependsOn.includes(key)) {
      hardDependents.push(def.key);
    } else if (def.softDependsOn.includes(key)) {
      softDependents.push(def.key);
    }
  }
  return { hardDependents, softDependents };
}
