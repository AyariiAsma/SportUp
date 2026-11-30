import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  scorePartnerMatch,
  extractMentions,
  buildDirectChatKey,
  canManageGroupMembers,
  canAccessConversation,
  getSportConfig,
  validateEventExtra,
} from '../index';

describe('partnerMatching: scorePartnerMatch', () => {
  it('scores higher for matching sport, exact level, close distance, and pace', () => {
    const strong = scorePartnerMatch(
      {
        id: 'p1',
        sportId: 'running',
        level: 'INTERMEDIATE',
        lat: 36.8065,
        lng: 10.1815,
        metadata: { paceRange: '5:15' },
      },
      {
        preferredSportIds: ['running'],
        level: 'INTERMEDIATE',
        lat: 36.81,
        lng: 10.185,
        targetPaceMinPerKm: 5.25,
      }
    );

    const weak = scorePartnerMatch(
      {
        id: 'p2',
        sportId: 'cycling',
        level: 'ELITE',
        lat: 35.8256, // ~120km away
        lng: 10.6369,
        metadata: null,
      },
      {
        preferredSportIds: ['running'],
        level: 'INTERMEDIATE',
        lat: 36.81,
        lng: 10.185,
        targetPaceMinPerKm: 5.25,
      }
    );

    assert.ok(strong.score >= 90, `expected strong >= 90, got ${strong.score}`);
    assert.equal(weak.score, 0);
  });
});

describe('mentions: extractMentions', () => {
  it('extracts unique @usernames and ignores embedded email addresses', () => {
    const result = extractMentions(
      '@alice great run! Tagging @bob_99 and @alice again. Email test@example.com should not match.'
    );
    assert.deepEqual(result, ['alice', 'bob_99']);
  });

  it('returns empty array for empty or null input', () => {
    assert.deepEqual(extractMentions(null), []);
    assert.deepEqual(extractMentions(''), []);
  });
});

describe('chatPermissions: direct keys & group admin checks', () => {
  it('produces order-independent direct chat keys', () => {
    assert.equal(buildDirectChatKey('u_b', 'u_a'), buildDirectChatKey('u_a', 'u_b'));
  });

  it('allows only GROUP ADMIN to manage group members', () => {
    assert.equal(canManageGroupMembers('GROUP', 'ADMIN'), true);
    assert.equal(canManageGroupMembers('GROUP', 'MEMBER'), false);
    assert.equal(canManageGroupMembers('DIRECT', 'ADMIN'), false);
    assert.equal(canManageGroupMembers('EVENT', 'ADMIN'), false);
  });

  it('enforces membership for conversation access', () => {
    assert.equal(canAccessConversation(true), true);
    assert.equal(canAccessConversation(false), false);
  });
});

describe('sports: config-driven registry & metadata validation', () => {
  it('returns correct tracking modes and validates sport-specific event extras', () => {
    assert.equal(getSportConfig('cycling').trackingMode, 'GPS');
    assert.equal(getSportConfig('swimming').trackingMode, 'TIMER');
    assert.equal(getSportConfig('football').trackingMode, 'MANUAL_SCORE');

    const parsed = validateEventExtra('football', { format: '5v5', playersNeeded: '4' });
    assert.deepEqual(parsed, { format: '5v5', playersNeeded: 4 });
  });
});
