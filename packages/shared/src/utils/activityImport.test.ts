import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildInviteLinks, parseFit, parseTcx } from './activityImport';
import { SportActivityType } from '../types/enums';

/**
 * Helper building a minimal valid binary .FIT file with 1 sport definition/message + N record messages.
 */
export function buildSampleFitBinary(lat1 = 36.8, lon1 = 10.18, lat2 = 36.81, lon2 = 10.19): Uint8Array {
  const FIT_EPOCH_SEC = Math.floor(Date.UTC(1989, 11, 31, 0, 0, 0) / 1000);
  const ts1 = Math.floor(Date.now() / 1000) - 600 - FIT_EPOCH_SEC;
  const ts2 = ts1 + 600;
  const degToSemi = (deg: number) => Math.round(deg * (2147483648 / 180));

  const chunks: number[] = [];
  const pushU16LE = (v: number) => chunks.push(v & 0xff, (v >> 8) & 0xff);
  const pushU32LE = (v: number) =>
    chunks.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);
  const pushS32LE = (v: number) => pushU32LE(v >>> 0);

  // Definition msg local=0, global=12 (sport), 1 field: defNum 0, size 1, baseType 0
  chunks.push(0x40, 0x00, 0x00);
  pushU16LE(12);
  chunks.push(1, 0, 1, 0);
  // Data msg local=0: sport = 1 (Running)
  chunks.push(0x00, 1);

  // Definition msg local=1, global=20 (record), 5 fields:
  // ts (253,4,134), lat (0,4,133), lon (1,4,133), alt (2,2,132), hr (3,1,2)
  chunks.push(0x41, 0x00, 0x00);
  pushU16LE(20);
  chunks.push(5);
  chunks.push(253, 4, 134);
  chunks.push(0, 4, 133);
  chunks.push(1, 4, 133);
  chunks.push(2, 2, 132);
  chunks.push(3, 1, 2);

  // Record 1 (alt = 20m -> (20+500)*5 = 2600)
  chunks.push(0x01);
  pushU32LE(ts1);
  pushS32LE(degToSemi(lat1));
  pushS32LE(degToSemi(lon1));
  pushU16LE(2600);
  chunks.push(142);

  // Record 2 (alt = 35m -> (35+500)*5 = 2675)
  chunks.push(0x01);
  pushU32LE(ts2);
  pushS32LE(degToSemi(lat2));
  pushS32LE(degToSemi(lon2));
  pushU16LE(2675);
  chunks.push(156);

  const dataBytes = Buffer.from(chunks);
  const header = Buffer.alloc(14);
  header[0] = 14;
  header[1] = 0x10;
  header.writeUInt16LE(2100, 2);
  header.writeUInt32LE(dataBytes.length, 4);
  header.write('.FIT', 8, 'ascii');
  header.writeUInt16LE(0, 12);

  return new Uint8Array(Buffer.concat([header, dataBytes]));
}

describe('Phase 4 Activity Import Parsers (TCX & FIT) and Invite Links', () => {
  it('parses TCX XML with sport mapping, elevation, heart rate, and distance', () => {
    const tcx = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase>
  <Activities>
    <Activity Sport="Biking">
      <Notes>Coastal Loop Ride</Notes>
      <Lap>
        <Track>
          <Trackpoint>
            <Time>2026-12-14T08:00:00Z</Time>
            <Position><LatitudeDegrees>36.8000</LatitudeDegrees><LongitudeDegrees>10.1800</LongitudeDegrees></Position>
            <AltitudeMeters>10.5</AltitudeMeters>
            <HeartRateBpm><Value>138</Value></HeartRateBpm>
          </Trackpoint>
          <Trackpoint>
            <Time>2026-12-14T08:10:00Z</Time>
            <Position><LatitudeDegrees>36.8150</LatitudeDegrees><LongitudeDegrees>10.1950</LongitudeDegrees></Position>
            <AltitudeMeters>42.0</AltitudeMeters>
            <HeartRateBpm><Value>154</Value></HeartRateBpm>
          </Trackpoint>
        </Track>
      </Lap>
    </Activity>
  </Activities>
</TrainingCenterDatabase>`;

    const parsed = parseTcx(tcx);
    assert.equal(parsed.format, 'TCX');
    assert.equal(parsed.sportType, SportActivityType.RIDE);
    assert.equal(parsed.title, 'Coastal Loop Ride');
    assert.equal(parsed.points.length, 2);
    assert.equal(parsed.durationSec, 600);
    assert.ok(parsed.distanceKm > 2.0);
    assert.equal(parsed.points[0].heartRate, 138);
  });

  it('decodes binary Garmin FIT activity files cleanly', () => {
    const bytes = buildSampleFitBinary(36.8, 10.18, 36.81, 10.19);
    const parsed = parseFit(bytes);
    assert.equal(parsed.format, 'FIT');
    assert.equal(parsed.points.length, 2);
    assert.equal(parsed.durationSec, 600);
    assert.ok(Math.abs(parsed.points[0].latitude - 36.8) < 0.0001);
    assert.ok(Math.abs(parsed.points[1].longitude - 10.19) < 0.0001);
    assert.equal(parsed.points[0].altitude, 20);
    assert.equal(parsed.points[1].heartRate, 156);
    assert.ok(parsed.distanceKm > 1.3);
  });

  it('builds consistent deep links and share messages for club, event, and run invites', () => {
    const clubInvite = buildInviteLinks({ type: 'club', id: 'club_1', label: 'Tunis Runners' });
    assert.equal(clubInvite.deepLink, 'mobile://invite/club/club_1');
    assert.ok(clubInvite.shareMessage.includes('Join my club'));

    const runInvite = buildInviteLinks({ type: 'run', id: 'u_9', label: 'Asma' });
    assert.equal(runInvite.deepLink, 'mobile://invite/run/u_9');
    assert.ok(runInvite.shareMessage.includes('Run with me'));
  });
});
