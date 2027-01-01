import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTrackFile } from '../src/core/fr24.js';
import { isValidTrack, locate, trackPoints, unpackTrack } from '../src/core/track.js';
import { createTrackCsv, loadAirports, utc } from './helpers.mjs';

loadAirports();

const isClose = (actual, expected) => Math.abs(actual - expected) < 1e-6;

test('FR24のCSVから出発地・到着地と離着陸を読み取る', () => {
  const { dep, arr, no, events } = parseTrackFile(createTrackCsv(), 'XX100_1a2b3c4d.csv');
  assert.equal(dep, 'HND');
  assert.equal(arr, 'ITM');
  assert.equal(no, 'XX100');
  assert.equal(events.to.t, utc('2026-12-01T00:16Z'));
  assert.ok(events.ldg.t > events.to.t);
  assert.ok(events.on, '停止して終わる航跡はOn-blockを推定する');
});

test('地上走行の途中で終わる航跡ではOn-blockを推定しない', () => {
  const { events } = parseTrackFile(createTrackCsv({ endSpeed: 12 }), 'x.csv');
  assert.equal(events.on, undefined);
});

test('取り込んだ航跡は、間引かずに全点を残す', () => {
  const [header] = createTrackCsv().split('\n');
  const start = utc('2026-12-01T00:00Z') / 1000;
  const rows = Array.from({ length: 1000 }, (_, i) => {
    const lat = (35 + i * 1e-3).toFixed(5);
    return `${start + i * 10},x,XXX100,"${lat},139.12345",${i * 25},300,0`;
  });
  const { summary, fullTrack } = parseTrackFile([header, ...rows].join('\n'), 'x.csv');
  const points = unpackTrack(fullTrack);
  assert.ok(summary.p.length / 4 < 330);
  assert.equal(points.length, 1000);
  assert.deepEqual(points[501], {
    t: (start + 5010) * 1000,
    lat: 35.501,
    lon: 139.12345,
    alt: 12525,
    speed: 300,
    heading: 0,
  });
  assert.ok(isValidTrack(JSON.parse(JSON.stringify(fullTrack))));
});

test('元データにない速度・方位は、計算した値で埋めずに空のまま残す', () => {
  const csv = createTrackCsv()
    .replace(/^((?:[^,]*,){3}"[^"]*",[^,]*),.*$/gm, '$1')
    .replace(/^Timestamp.*$/m, 'Timestamp,UTC,Callsign,Position,Altitude');
  const { fullTrack } = parseTrackFile(csv, 'x.csv');
  assert.ok(unpackTrack(fullTrack).every((p) => p.speed === null && p.heading === null));
  assert.ok(isValidTrack(fullTrack));
});

test('壊れた航跡は受け付けない', () => {
  const valid = { v: 1, t0: 0, cs: '', p: [0, 35, 139, 0, null, null] };
  assert.ok(isValidTrack(valid));
  const broken = [
    null,
    {},
    { ...valid, v: 2 },
    { ...valid, t0: null },
    { ...valid, p: [] },
    { ...valid, p: [0, 35, 139] },
    { ...valid, p: [0, 95, 139, 0, 0, 0] },
    { ...valid, p: [0, 35, 139, null, 0, 0] },
    { ...valid, p: [0, 35, '<b>', 0, 0, 0] },
  ];
  for (const track of broken) assert.equal(isValidTrack(track), false);
});

test('航跡上の位置は点の間を補間し、間隔が空いた区間には印をつける', () => {
  const points = [
    { t: 0, lat: 35, lon: 139, alt: 0 },
    { t: 60_000, lat: 35, lon: 140, alt: 6000 },
    { t: 660_000, lat: 35, lon: 141, alt: 6000 },
  ];
  const near = locate(points, 30_000);
  assert.ok(isClose(near.lon, 139.5) && isClose(near.alt, 3000));
  assert.equal(near.interpolated, undefined);
  assert.equal(locate(points, 360_000).interpolated, true);
  assert.equal(locate(points, -1), null);
  assert.equal(locate(points, 660_001), null);
});

test('日付変更線をまたぐ航跡でも経度が飛ばない', () => {
  const points = trackPoints({ t0: 0, p: [35, 179.5, 300, 0, 35, -179.5, 300, 60] });
  assert.equal(points[1].lon, 180.5);
  assert.ok(isClose(locate(points, 30_000).lon, 180));
});
