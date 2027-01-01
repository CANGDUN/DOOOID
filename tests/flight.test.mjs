import assert from 'node:assert/strict';
import { test } from 'node:test';
import { logKind, resolveSchedule } from '../src/core/flight.js';
import { estimateNext, summarize } from '../src/core/history.js';
import { formatClock, formatDuration } from '../src/core/time.js';
import { loadAirports, MINUTE, utc } from './helpers.mjs';

loadAirports();

test('STD/STAは出発地・到着地の現地時刻で、日付変更線をまたいでも翌日着になる', () => {
  const [std, sta] = resolveSchedule('2026-12-20', '21:30', '09:40', 'NRT', 'HNL');
  assert.equal(std, utc('2026-12-20T12:30Z'));
  assert.equal(sta, utc('2026-12-20T19:40Z'));
});

test('Block TimeとFlight Timeは1時間未満でもh:mmで書く', () => {
  assert.deepEqual([45, 60, 125, 5, null].map(formatClock), ['0:45', '1:00', '2:05', '0:05', '—']);
  assert.equal(formatDuration(45), '45分', 'Taxiと差分は分のまま');
});

test('一時点灯のメモは種別で見分け、以前の定型文も読める', () => {
  assert.equal(logKind({ s: 'Seat Belt Sign On（一時点灯）' }), 'sOn');
  assert.equal(logKind({ s: 'Seat Belt Sign Off（再消灯）' }), 'sOff');
  assert.equal(logKind({ s: '揺れ' }), '');
  assert.equal(logKind({ s: '揺れ', k: 'sOn' }), 'sOn');
  assert.equal(
    logKind({ s: 'Seat Belt Sign On', k: '' }),
    '',
    '手で「メモ」に直したものは戻さない',
  );
});

test('集計は件数・範囲・中央値を返し、値のないものは数えない', () => {
  assert.deepEqual(summarize([7, null, 9, 30]), { count: 3, min: 7, max: 30, median: 9 });
});

test('過去の同じ路線の記録から見込みを出す（往復は別、ダイバートは除く）', () => {
  const pastFlight = (id, day, flightTime, extra = {}) => {
    const off = utc(`2026-11-${day}T00:00Z`);
    return {
      id,
      date: `2026-11-${day}`,
      dep: 'HND',
      arr: 'ITM',
      std: off,
      man: {
        off: { t: off },
        to: { t: off + 15 * MINUTE },
        ldg: { t: off + (15 + flightTime) * MINUTE },
        on: { t: off + (20 + flightTime) * MINUTE },
      },
      ...extra,
    };
  };
  const now = utc('2026-12-01T00:00Z');
  const current = {
    id: 'now',
    date: '2026-12-01',
    dep: 'HND',
    arr: 'ITM',
    std: now,
    man: { off: { t: now }, to: { t: now + 15 * MINUTE } },
  };
  const flights = [
    pastFlight('a', '01', 60),
    pastFlight('b', '02', 70),
    pastFlight('c', '03', 62),
    pastFlight('d', '04', 10, { st: 'div' }),
    pastFlight('e', '05', 99, { dep: 'ITM', arr: 'HND' }),
    current,
  ];
  const estimate = estimateNext(current, flights);
  assert.equal(estimate.key, 'ldg');
  assert.equal(estimate.count, 3);
  assert.equal(estimate.median, 62);
});
