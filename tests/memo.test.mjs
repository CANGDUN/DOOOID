import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveSchedule } from '../src/core/flight.js';
import { flightToText, parseMemo } from '../src/core/memo.js';
import { loadAirports, MINUTE, utc } from './helpers.mjs';

loadAirports();

test('メモ帳の旧書式（Pushback、DEP、(+8)など）を読める', () => {
  const memo = parseMemo(
    [
      '261201 XX100 NRT-TPE',
      'JA000X',
      'STD 0900',
      'Door Close 0930 (Due to late connection)',
      'Pushback 0935 Spot12',
      'DEP 0950 RWY34L',
      'Signs Off 1000',
      'Signs On ——',
      'Prepare for landing / Remain seated 1130(+8)',
      'LDG 1150(+8) RWY05L',
      'Spot in 1158(+8) SpotC3',
      'STA 1145(+8)',
    ].join('\n'),
  );
  assert.equal(memo.base.no, 'XX100');
  assert.equal(memo.header.reg, 'JA000X');
  assert.equal(memo.events.off.t, utc('2026-12-01T00:35Z'));
  assert.equal(memo.events.off.x, '12');
  assert.equal(memo.events.to.x, '34L');
  assert.equal(memo.events.ldg.t, utc('2026-12-01T03:50Z'));
  assert.equal(memo.events.on.x, 'C3');
  assert.deepEqual(memo.skipped, ['sOn']);
  assert.equal(memo.reason, 'late connection');
  assert.deepEqual(memo.unread, []);
});

test('コピー用テキストはそのままメモ帳から読み戻せる', () => {
  const [std, sta] = resolveSchedule('2026-12-01', '09:00', '11:45', 'NRT', 'TPE');
  const after = (minutes) => std + minutes * MINUTE;
  const flight = {
    id: 'a',
    date: '2026-12-01',
    no: 'XX100',
    dep: 'NRT',
    arr: 'TPE',
    std,
    sta,
    man: {
      door: { t: after(30) },
      off: { t: after(35), x: '12' },
      to: { t: after(50), x: '34L' },
      sOn: { t: after(200) },
      ann: { t: after(220) },
      ldg: { t: after(240), x: '05L' },
      on: { t: after(248) },
    },
    log: [{ id: 'l', t: after(120), s: '揺れでサイン一時点灯' }],
  };
  const memo = parseMemo(flightToText(flight));
  for (const key in flight.man) assert.deepEqual(memo.events[key], flight.man[key], key);
  assert.deepEqual(
    memo.logs.map((log) => log.t),
    [after(120)],
  );
  assert.deepEqual(memo.unread, []);
});

test('ベルトサイン点灯と着陸アナウンスは別々に記録し、同時なら1行にまとめる', () => {
  const t = utc('2026-12-01T03:00Z');
  const textOf = (man) =>
    flightToText({ id: 'a', date: '2026-12-01', no: 'XX1', dep: 'HND', arr: 'ITM', man });

  const apart = textOf({ sOn: { t }, ann: { t: t + 10 * MINUTE } });
  assert.match(apart, /Seat Belt Sign On 1200/);
  assert.match(apart, /Landing Announcement 1210/);

  const together = textOf({ sOn: { t }, ann: { t } });
  assert.match(together, /Seat Belt Sign On \/ Landing Announcement 1200/);
});

test('Spot・RWYを使わない項目に番号が入っていても、コピー用テキストには出さない', () => {
  const t = utc('2026-12-01T03:00Z');
  const man = { door: { t, x: '61' } };
  const text = flightToText({ date: '2026-12-01', no: 'XX1', dep: 'HND', arr: 'ITM', man });
  assert.match(text, /^Door Closed 1200$/m);
});
