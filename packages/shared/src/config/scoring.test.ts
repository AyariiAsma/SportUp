import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateActivityPoints,
  calculateSportLevel,
  normalizeSportScoringId,
} from './scoring';

describe('Per-Sport Scoring Engine', () => {
  it('normalizes sport names and IDs accurately', () => {
    assert.equal(normalizeSportScoringId('running'), 'running');
    assert.equal(normalizeSportScoringId('trail-run'), 'running');
    assert.equal(normalizeSportScoringId('Cycling'), 'cycling');
    assert.equal(normalizeSportScoringId('Velo'), 'cycling');
    assert.equal(normalizeSportScoringId('hike'), 'hiking');
    assert.equal(normalizeSportScoringId('swimming'), 'swimming');
    assert.equal(normalizeSportScoringId('Football'), 'football');
    assert.equal(normalizeSportScoringId('Padel'), 'tennis_padel');
    assert.equal(normalizeSportScoringId('gym-workout'), 'yoga_fitness');
  });

  it('calculates running points: 10 pts per km + event attendance + PR', () => {
    const result = calculateActivityPoints({
      sportId: 'running',
      distanceKm: 5.2,
      durationSec: 1800, // 30 min => ~10.4 km/h (valid)
      isEventAttendee: true,
      isPersonalRecord: true,
    });

    assert.equal(result.isFlaggedCheating, false);
    // 5.2 km * 10 = 52 pts base
    // +20 event attendance
    // +10 personal record
    // Total = 82 pts
    assert.equal(result.totalPoints, 82);
    assert.equal(result.lineItems.length, 3);
    assert.equal(result.lineItems[0].ruleKey, 'BASE_DISTANCE');
    assert.equal(result.lineItems[0].points, 52);
    assert.equal(result.lineItems[1].ruleKey, 'EVENT_ATTENDANCE');
    assert.equal(result.lineItems[1].points, 20);
    assert.equal(result.lineItems[2].ruleKey, 'PERSONAL_RECORD');
    assert.equal(result.lineItems[2].points, 10);
  });

  it('anti-cheat: flags activities exceeding max speed as cheating', () => {
    // 10 km in 600s = 60 km/h for running (human limit 25 km/h)
    const result = calculateActivityPoints({
      sportId: 'running',
      distanceKm: 10,
      durationSec: 600,
    });

    assert.equal(result.isFlaggedCheating, true);
    assert.equal(result.totalPoints, 0);
    assert.match(result.cheatReason!, /exceeds maximum realistic human speed/);
  });

  it('anti-cheat: flags activities below minimum duration', () => {
    const result = calculateActivityPoints({
      sportId: 'running',
      distanceKm: 0.1,
      durationSec: 30, // Min is 120s
    });

    assert.equal(result.isFlaggedCheating, true);
    assert.equal(result.totalPoints, 0);
    assert.match(result.cheatReason!, /shorter than minimum allowed/);
  });

  it('calculates cycling points with elevation gain bonus', () => {
    // 20 km cycling + 250m elevation gain
    const result = calculateActivityPoints({
      sportId: 'cycling',
      distanceKm: 20,
      durationSec: 3600, // 20 km/h (valid)
      elevationGainM: 250,
    });

    assert.equal(result.isFlaggedCheating, false);
    // 20 * 3 = 60 pts
    // 250m / 50m = 5 pts
    // Total = 65 pts
    assert.equal(result.totalPoints, 65);
    assert.equal(result.lineItems.length, 2);
    assert.equal(result.lineItems[0].ruleKey, 'BASE_DISTANCE');
    assert.equal(result.lineItems[0].points, 60);
    assert.equal(result.lineItems[1].ruleKey, 'ELEVATION_BONUS');
    assert.equal(result.lineItems[1].points, 5);
  });

  it('calculates swimming points and 1km endurance session bonus', () => {
    // 1200m swim (1.2 km)
    const result = calculateActivityPoints({
      sportId: 'swimming',
      distanceKm: 1.2,
      durationSec: 1800,
    });

    assert.equal(result.isFlaggedCheating, false);
    // 1200m / 100m * 4 = 48 pts base
    // +15 endurance bonus
    // Total = 63 pts
    assert.equal(result.totalPoints, 63);
    assert.equal(result.lineItems.length, 2);
    assert.equal(result.lineItems[1].ruleKey, 'LONG_SESSION_BONUS');
    assert.equal(result.lineItems[1].points, 15);
  });

  it('calculates match points with win and organizer bonus', () => {
    const result = calculateActivityPoints({
      sportId: 'tennis_padel',
      durationSec: 3600,
      matchResult: 'WIN',
      isEventOrganizer: true,
    });

    assert.equal(result.isFlaggedCheating, false);
    // 25 match played + 10 win + 15 organizer = 50 pts
    assert.equal(result.totalPoints, 50);
  });

  it('enforces daily cap when limit is reached', () => {
    // Running cap is 500. Suppose already earned 480 today.
    const result = calculateActivityPoints({
      sportId: 'running',
      distanceKm: 10, // 100 pts
      durationSec: 3600,
      currentDayPointsAlreadyEarned: 480,
    });

    assert.equal(result.isFlaggedCheating, false);
    // 100 pts requested, but only 20 pts allowed before reaching 500 cap
    assert.equal(result.totalPoints, 20);
    const capItem = result.lineItems.find((i) => i.ruleKey === 'DAILY_CAP_ADJUSTMENT');
    assert.ok(capItem);
    assert.equal(capItem.points, -80);
  });

  it('calculates sport level and progress toward next level', () => {
    // Running thresholds: Beginner 0, Intermediate 300, Advanced 1000, Elite 3000
    const beginner = calculateSportLevel(150, 'running');
    assert.equal(beginner.level, 'BEGINNER');
    assert.equal(beginner.nextLevel, 'INTERMEDIATE');
    assert.equal(beginner.pointsToNextLevel, 150);
    assert.equal(beginner.progressPercent, 50); // 150/300 = 50%

    const advanced = calculateSportLevel(1500, 'running');
    assert.equal(advanced.level, 'ADVANCED');
    assert.equal(advanced.nextLevel, 'ELITE');
    // Span is 3000 - 1000 = 2000. 1500 - 1000 = 500 => 500/2000 = 25%
    assert.equal(advanced.progressPercent, 25);
    assert.equal(advanced.pointsToNextLevel, 1500);

    const elite = calculateSportLevel(3500, 'running');
    assert.equal(elite.level, 'ELITE');
    assert.equal(elite.nextLevel, null);
    assert.equal(elite.pointsToNextLevel, 0);
    assert.equal(elite.progressPercent, 100);
  });

  it('handles zero distance activities gracefully without crashing', () => {
    const runningZero = calculateActivityPoints({
      sportId: 'running',
      distanceKm: 0,
      durationSec: 600,
    });
    assert.equal(runningZero.isFlaggedCheating, false);
    assert.equal(runningZero.totalPoints, 0);
    assert.equal(runningZero.lineItems.length, 0);
  });

  it('anti-cheat: rejects GPS spoofing flag and extreme GPS peak speed spikes', () => {
    const spoofed = calculateActivityPoints({
      sportId: 'running',
      distanceKm: 5,
      durationSec: 1800,
      isGpsSpoofing: true,
    });
    assert.equal(spoofed.isFlaggedCheating, true);
    assert.equal(spoofed.totalPoints, 0);

    const spike = calculateActivityPoints({
      sportId: 'running',
      distanceKm: 5,
      durationSec: 1800,
      avgSpeedKmh: 10,
      maxSpeedKmh: 60, // > 1.8 * 25 = 45 km/h
    });
    assert.equal(spike.isFlaggedCheating, true);
    assert.equal(spike.totalPoints, 0);
    assert.match(spike.cheatReason!, /vehicle travel or GPS spoofing/);
  });

  it('calculates hiking and yoga_fitness points with bonuses', () => {
    const hike = calculateActivityPoints({
      sportId: 'hiking',
      distanceKm: 10,
      durationSec: 10800, // 3h
      elevationGainM: 320,
      isEventAttendee: true,
    });
    // 10 * 8 = 80 + floor(320/10)=32 + 20 = 132
    assert.equal(hike.totalPoints, 132);

    const yoga = calculateActivityPoints({
      sportId: 'yoga_fitness',
      durationSec: 2700, // 45 min
      isGroupClass: true,
    });
    // 45 * 1 + 10 = 55
    assert.equal(yoga.totalPoints, 55);
  });
});
