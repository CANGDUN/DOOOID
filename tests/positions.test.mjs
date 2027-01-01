import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAirport } from '../src/core/airports.js';
import { parseTrackFile } from '../src/core/fr24.js';
import { airportRecords, flightMarks, routeWithoutTrack } from '../src/core/positions.js';
import { GAP_MS, trackPoints } from '../src/core/track.js';
import { createTrackCsv, loadAirports, MINUTE, utc } from './helpers.mjs';

loadAirports();

const keysOf = (marks) => marks.map((mark) => mark.key);

/** 空港ごとの記録を [便のID, 分数, 滑走路] にして比べる */
const listRecords = (flights, code, side, kind) =>
  airportRecords({ code, arrival: side === 'arrival', kind, flights, getPoints: () => null })
    .map((record) => [record.flight.id, record.minutes, record.runway])
    .sort();

test('イベントの位置を求める。分単位の時刻は1分間の区間、ボタンの時刻は1点', () => {
  const { events, summary, fullTrack } = parseTrackFile(createTrackCsv(), 'x.csv');
  const points = trackPoints(summary, fullTrack);
  const takeoff = events.to.t;
  const flight = {
    dep: 'HND',
    arr: 'ITM',
    imp: events,
    man: {
      sOff: { t: takeoff + 10 * MINUTE },
      sOn: { t: takeoff + 45 * MINUTE + 1234 },
      ann: { t: takeoff + 50 * MINUTE },
    },
    log: [
      { id: 'a', t: takeoff + 20 * MINUTE, s: '揺れ' },
      { id: 'b', t: takeoff - 5 * MINUTE, s: '地上' },
    ],
  };
  const marks = flightMarks(flight, points);
  const markOf = (key) => marks.find((mark) => mark.key === key);
  assert.deepEqual(keysOf(marks), ['to', 'sOff', 'log', 'sOn', 'ann', 'ldg']);
  assert.equal(markOf('sOff').minutesAfterTakeoff, 10);
  assert.equal(markOf('sOff').segment[0].t, takeoff + 10 * MINUTE);
  assert.equal(markOf('sOff').segment.at(-1).t, takeoff + 11 * MINUTE);
  assert.equal(markOf('sOff').position.t, takeoff + 10.5 * MINUTE);
  assert.equal(markOf('sOn').segment, null);
  assert.equal(markOf('to').segment, null, 'FR24の時刻は秒まで正しい');

  const combined = { ...flight, man: { sOn: { t: takeoff }, ann: { t: takeoff } } };
  const signMarks = keysOf(flightMarks(combined, points)).filter((key) =>
    ['sOn', 'ann'].includes(key),
  );
  assert.equal(signMarks.length, 1);

  const outside = { ...flight, man: { sOff: { t: takeoff - 999 * MINUTE } } };
  assert.equal(flightMarks(outside, points)[0].position, null);
});

test('空港ごとの集計は出発と到着を分け、実際の到着地で数える', () => {
  const t = utc('2026-12-01T00:00Z');
  const createFlight = (id, { man, ...extra } = {}) => ({
    id,
    dep: 'HND',
    arr: 'ITM',
    log: [],
    ...extra,
    man: {
      to: { t, x: '34R' },
      sOff: { t: t + 7 * MINUTE },
      sOn: { t: t + 40 * MINUTE },
      ann: { t: t + 40 * MINUTE },
      ldg: { t: t + 60 * MINUTE, x: '32L' },
      ...man,
    },
  });
  const flights = [
    createFlight('a', {
      log: [
        { t: t + 20 * MINUTE, s: 'Seat Belt Sign On（一時点灯）' },
        { t: t + 50 * MINUTE, k: 'sOn', s: '揺れ' },
      ],
    }),
    createFlight('b', { st: 'div', act: 'KIX' }),
    createFlight('c', { st: 'cnl' }),
    createFlight('d', { man: { to: undefined, ldg: undefined } }),
  ];
  assert.deepEqual(listRecords(flights, 'HND', 'departure', 'sOff'), [
    ['a', 7, '34R'],
    ['b', 7, '34R'],
    ['d', null, ''],
  ]);
  assert.deepEqual(
    listRecords(flights, 'ITM', 'arrival', 'ann'),
    [
      ['a', 20, '32L'],
      ['d', null, ''],
    ],
    '点灯と同時でもアナウンスとして数える',
  );
  assert.deepEqual(listRecords(flights, 'KIX', 'arrival', 'sOn'), [['b', 20, '32L']]);
  assert.deepEqual(listRecords(flights, 'HND', 'departure', 'temporary'), [['a', 20, '34R']]);
  assert.deepEqual(listRecords(flights, 'ITM', 'arrival', 'temporary'), [['a', 10, '32L']]);
});

test('空港ごとのTaxi OutとTaxi Inは、両端の時刻がある便だけを滑走路つきで返す', () => {
  const t = utc('2026-12-01T00:00Z');
  const record = (minutes, x) => ({ t: t + minutes * MINUTE, x });
  const flight = {
    id: 'a',
    dep: 'HND',
    arr: 'CTS',
    man: { off: record(0), to: record(18, '34R'), ldg: record(90, '19L'), on: record(96) },
  };
  const { to, ldg } = flight.man;
  const flights = [
    flight,
    { ...flight, id: 'noOff', man: { to, ldg } },
    { ...flight, id: 'cnl', st: 'cnl' },
    { ...flight, id: 'div', st: 'div', act: 'HKD' },
    { ...flight, id: 'fr', man: { to }, imp: { off: { ...record(3), e: 1 } } },
  ];
  assert.deepEqual(listRecords(flights, 'HND', 'departure', 'taxiOut'), [
    ['a', 18, '34R'],
    ['div', 18, '34R'],
    ['fr', 15, '34R'],
  ]);
  assert.deepEqual(listRecords(flights, 'CTS', 'arrival', 'taxiIn'), [['a', 6, '19L']]);
  assert.deepEqual(listRecords(flights, 'HKD', 'arrival', 'taxiIn'), [['div', 6, '19L']]);

  const estimated = airportRecords({
    code: 'HND',
    arrival: false,
    kind: 'taxiOut',
    flights,
    getPoints: () => null,
  }).filter(({ start }) => start.e);
  assert.deepEqual(
    estimated.map((item) => item.flight.id),
    ['fr'],
  );
});

test('航跡がない便は、入力した滑走路と空港を大圏で結ぶ', () => {
  const t = utc('2026-12-01T00:00Z');
  const flight = {
    dep: 'HND',
    arr: 'HNL',
    man: { to: { t, x: '34R' }, ldg: { t: t + 420 * MINUTE } },
  };
  const { marks, line, tracks } = routeWithoutTrack(flight);
  assert.deepEqual(keysOf(marks), ['to', 'ldg']);

  const [endA, endB] = getAirport('HND').runways.find((ends) =>
    ends.some(({ name }) => name === '34R'),
  );
  const [takeoff, landing] = marks.map((mark) => mark.position);
  assert.ok(
    Math.abs(takeoff.lat - (endA.lat + endB.lat) / 2) < 1e-9,
    '離陸は入力した滑走路の中ほど',
  );
  assert.ok(
    Math.abs(landing.lon - (getAirport('HNL').lon + 360)) < 1e-6,
    '日付変更線をまたいでも続いた経度になる',
  );
  for (let i = 1; i < line.length; i++) assert.ok(Math.abs(line[i].lon - line[i - 1].lon) < 10);
  const hasGap = tracks[0].some((point, i, all) => i && point.t - all[i - 1].t > GAP_MS);
  assert.ok(hasGap, '空港の間は破線になる');

  assert.equal(routeWithoutTrack({ ...flight, man: {} }), null, '離着陸の記録がなければ出さない');
  assert.equal(routeWithoutTrack({ ...flight, arr: 'ZZZ' }), null);
  assert.equal(routeWithoutTrack({ ...flight, st: 'rtn' }).isSameAirport, true);
});
