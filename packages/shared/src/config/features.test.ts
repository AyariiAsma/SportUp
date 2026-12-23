import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  FEATURE_REGISTRY,
  FEATURE_MAP,
  FEATURE_PRESETS,
  isFeatureEnabled,
  resolveAllFeatures,
  getDependentFeatures,
  getDefaultFeatureMap,
  computeFeatureRolloutBucket,
  type FeatureKey,
  type FeatureFlagState,
} from './features';

describe('FEATURE_REGISTRY & resolver', () => {
  it('defines valid hard/soft dependencies with no cycles and valid localized labels', () => {
    const keys = new Set(FEATURE_REGISTRY.map((f) => f.key));
    assert.equal(keys.size, FEATURE_REGISTRY.length, 'Duplicate feature keys detected');

    for (const def of FEATURE_REGISTRY) {
      assert.ok(def.label.en && def.label.fr && def.label.ar, `Missing i18n label for ${def.key}`);
      for (const dep of def.dependsOn) {
        assert.ok(keys.has(dep), `Unknown hard dependency ${dep} on ${def.key}`);
        assert.notEqual(dep, def.key, `Self dependency on ${def.key}`);
      }
      for (const soft of def.softDependsOn) {
        assert.ok(keys.has(soft), `Unknown soft dependency ${soft} on ${def.key}`);
        assert.notEqual(soft, def.key, `Self soft dependency on ${def.key}`);
      }
      if (def.lockedOn) {
        assert.equal(def.defaultEnabled, true, `lockedOn feature ${def.key} must default ON`);
        assert.equal(def.dependsOn.length, 0, `lockedOn feature ${def.key} must have no hard dependencies`);
      }
    }

    // Ensure DFS detects zero cycles in hard dependsOn
    const visiting = new Set<string>();
    const visited = new Set<string>();
    function dfs(k: FeatureKey) {
      assert.equal(visiting.has(k), false, `Cycle detected at ${k}`);
      if (visited.has(k)) return;
      visiting.add(k);
      for (const d of FEATURE_MAP[k].dependsOn) dfs(d);
      visiting.delete(k);
      visited.add(k);
    }
    for (const def of FEATURE_REGISTRY) dfs(def.key);
  });

  it('uses registry defaults when flags are omitted and handles unknown keys safely', () => {
    assert.equal(isFeatureEnabled('auth', null, 'user-1'), true);
    assert.equal(isFeatureEnabled('clubs', null, 'user-1'), true);
    assert.equal(isFeatureEnabled('premium', null, 'user-1'), false);
    assert.equal(isFeatureEnabled('challenges', null, 'user-1'), false);
    assert.equal(isFeatureEnabled('unknownFeatureKey', null, 'user-1'), false);

    const defaults = getDefaultFeatureMap();
    assert.equal(defaults.tracking, true);
    assert.equal(defaults.liveBeacon, true);
    assert.equal(defaults.routeBuilder, false);
  });

  it('keeps lockedOn features ON even if DB row attempts to disable or deny a user', () => {
    const lockedKeys: FeatureKey[] = ['auth', 'tracking', 'privacy', 'liveBeacon'];
    const flags: Record<string, Partial<FeatureFlagState>> = {};
    for (const k of lockedKeys) {
      flags[k] = {
        key: k,
        enabled: false,
        rolloutPercent: 0,
        denyUserIds: ['u-1'],
      };
    }

    for (const k of lockedKeys) {
      assert.equal(isFeatureEnabled(k, flags, 'u-1'), true, `${k} must stay locked ON`);
      assert.equal(isFeatureEnabled(k, flags, null), true, `${k} must stay locked ON anonymously`);
    }
  });

  it('cascades hard dependencies (disabling points turns off leaderboard and challenges)', () => {
    const flags: Record<string, Partial<FeatureFlagState>> = {
      points: { key: 'points', enabled: false, rolloutPercent: 100 },
      leaderboard: { key: 'leaderboard', enabled: true, rolloutPercent: 100 },
      challenges: { key: 'challenges', enabled: true, rolloutPercent: 100, allowUserIds: ['u-1'] },
    };

    assert.equal(isFeatureEnabled('points', flags, 'u-1'), false);
    assert.equal(isFeatureEnabled('leaderboard', flags, 'u-1'), false);
    assert.equal(
      isFeatureEnabled('challenges', flags, 'u-1'),
      false,
      'Hard dependency OFF must block feature even when user is in allowUserIds'
    );
  });

  it('never disables a parent feature when a softDependsOn feature is disabled', () => {
    // clubs -> events/leaderboard/inviteLinks are soft; partners -> chat is soft;
    // weeklyRecap -> analytics is soft; analytics OFF must NOT break goals!
    const flags: Record<string, Partial<FeatureFlagState>> = {
      analytics: { key: 'analytics', enabled: false, rolloutPercent: 100 },
      goals: { key: 'goals', enabled: true, rolloutPercent: 100 },
      weeklyRecap: { key: 'weeklyRecap', enabled: true, rolloutPercent: 100 },
      events: { key: 'events', enabled: false, rolloutPercent: 100 },
      leaderboard: { key: 'leaderboard', enabled: false, rolloutPercent: 100 },
      clubs: { key: 'clubs', enabled: true, rolloutPercent: 100 },
      chat: { key: 'chat', enabled: false, rolloutPercent: 100 },
      partners: { key: 'partners', enabled: true, rolloutPercent: 100 },
    };

    assert.equal(isFeatureEnabled('analytics', flags, 'u-1'), false);
    assert.equal(isFeatureEnabled('goals', flags, 'u-1'), true);
    assert.equal(isFeatureEnabled('weeklyRecap', flags, 'u-1'), true);
    assert.equal(isFeatureEnabled('clubs', flags, 'u-1'), true);
    assert.equal(isFeatureEnabled('partners', flags, 'u-1'), true);
  });

  it('applies denyUserIds and allowUserIds overrides cleanly', () => {
    const flags: Record<string, Partial<FeatureFlagState>> = {
      clubs: {
        key: 'clubs',
        enabled: true,
        rolloutPercent: 100,
        denyUserIds: ['banned-u'],
      },
      premium: {
        key: 'premium',
        enabled: false,
        rolloutPercent: 0,
        allowUserIds: ['beta-u', 'both-u'],
        denyUserIds: ['both-u'],
      },
    };

    assert.equal(isFeatureEnabled('clubs', flags, 'normal-u'), true);
    assert.equal(isFeatureEnabled('clubs', flags, 'banned-u'), false);

    assert.equal(isFeatureEnabled('premium', flags, 'normal-u'), false);
    assert.equal(isFeatureEnabled('premium', flags, 'beta-u'), true);
    assert.equal(isFeatureEnabled('premium', flags, 'both-u'), false, 'denyUserIds must beat allowUserIds');
  });

  it('computes stable deterministic rollout buckets by userId + key', () => {
    const b1 = computeFeatureRolloutBucket('user-42', 'clubs');
    const b2 = computeFeatureRolloutBucket('user-42', 'clubs');
    assert.equal(b1, b2);
    assert.ok(b1 >= 0 && b1 < 100);

    const flags = {
      clubs: { key: 'clubs', enabled: true, rolloutPercent: 50, allowUserIds: [], denyUserIds: [] },
    };

    let enabledCount = 0;
    for (let i = 0; i < 200; i++) {
      const uid = `athlete-${i}`;
      const first = isFeatureEnabled('clubs', flags, uid);
      const second = isFeatureEnabled('clubs', flags, uid);
      assert.equal(first, second, 'Rollout decision must be stable across calls');
      if (first) enabledCount++;
    }
    assert.ok(enabledCount > 65 && enabledCount < 135, `Expected ~50% rollout, got ${enabledCount}/200`);
    assert.equal(isFeatureEnabled('clubs', flags, null), false, 'Anonymous user gets false when rollout < 100');
  });

  it('defines MINIMAL, STANDARD, and FULL presets accurately (storeReview OFF in MINIMAL, ON in STANDARD/FULL)', () => {
    assert.equal(FEATURE_PRESETS.MINIMAL.storeReview, false);
    assert.equal(FEATURE_PRESETS.STANDARD.storeReview, true);
    assert.equal(FEATURE_PRESETS.FULL.storeReview, true);

    assert.equal(FEATURE_PRESETS.MINIMAL.clubs, false);
    assert.equal(FEATURE_PRESETS.STANDARD.clubs, true);
    assert.equal(FEATURE_PRESETS.STANDARD.analytics, false);
    assert.equal(FEATURE_PRESETS.FULL.analytics, true);
    assert.equal(FEATURE_PRESETS.FULL.premium, true);

    const fullResolved = resolveAllFeatures(
      Object.entries(FEATURE_PRESETS.FULL).map(([key, enabled]) => ({ key, enabled })),
      'u-99'
    );
    for (const def of FEATURE_REGISTRY) {
      assert.equal(fullResolved[def.key], true, `Expected ${def.key} ON under FULL preset`);
    }
  });

  it('reports hard vs soft dependents cleanly', () => {
    const pointsDeps = getDependentFeatures('points');
    assert.ok(pointsDeps.hardDependents.includes('leaderboard'));
    assert.ok(pointsDeps.hardDependents.includes('challenges'));
    assert.ok(pointsDeps.hardDependents.includes('weeklyRecap'));

    const analyticsDeps = getDependentFeatures('analytics');
    assert.equal(analyticsDeps.hardDependents.length, 0);
    assert.ok(analyticsDeps.softDependents.includes('weeklyRecap'));
  });
});
