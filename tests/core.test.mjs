// 計算部分（src/core.js）のテスト。実行: npm test
// 個人の記録は使わず、架空の便と合成した航跡だけで確かめる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../src/core.js');
C.setAP(JSON.parse(readFileSync(new URL('../src/airports.json', import.meta.url))));
const M = 60000, at = s => Date.parse(s);

test('STD/STAは出発地・到着地の現地時刻で、日付変更線をまたいでも翌日着になる', () => {
  const [std, sta] = C.sched('2026-12-20', '21:30', '09:40', 'NRT', 'HNL');
  assert.equal(std, at('2026-12-20T12:30Z'));
  assert.equal(sta, at('2026-12-20T19:40Z'));
});

test('メモ帳の旧書式（Pushback、DEP、(+8)など）を読める', () => {
  const r = C.memo(['261201 XX100 NRT-TPE', 'JA000X', 'STD 0900', 'Door Close 0930 (Due to late connection)',
    'Pushback 0935 Spot12', 'DEP 0950 RWY34L', 'Signs Off 1000', 'Signs On ——',
    'Prepare for landing / Remain seated 1130(+8)', 'LDG 1150(+8) RWY05L', 'Spot in 1158(+8) SpotC3', 'STA 1145(+8)'].join('\n'));
  assert.equal(r.base.no, 'XX100');
  assert.equal(r.h.reg, 'JA000X');
  assert.equal(r.ev.off.t, at('2026-12-01T00:35Z'));
  assert.equal(r.ev.off.x, '12');
  assert.equal(r.ev.to.x, '34L');
  assert.equal(r.ev.ldg.t, at('2026-12-01T03:50Z'));
  assert.equal(r.ev.on.x, 'C3');
  assert.deepEqual(r.skip, ['sOn']);
  assert.equal(r.why, 'late connection');
  assert.deepEqual(r.un, []);
});

test('コピー用テキストはそのままメモ帳から読み戻せる', () => {
  const [std, sta] = C.sched('2026-12-01', '09:00', '11:45', 'NRT', 'TPE');
  const f = { id: 'a', date: '2026-12-01', no: 'XX100', dep: 'NRT', arr: 'TPE', std, sta, man: {
    door: { t: std + 30 * M }, off: { t: std + 35 * M, x: '12' }, to: { t: std + 50 * M, x: '34L' },
    sOn: { t: std + 200 * M }, ann: { t: std + 220 * M }, ldg: { t: std + 240 * M, x: '05L' }, on: { t: std + 248 * M } },
    log: [{ id: 'l', t: std + 120 * M, s: '揺れでサイン一時点灯' }] };
  const r = C.memo(C.text(f));
  for (const k in f.man) assert.deepEqual(r.ev[k], f.man[k], k);
  assert.deepEqual(r.log.map(l => l.t), [std + 120 * M]);
  assert.deepEqual(r.un, []);
});

test('ベルトサイン点灯と着陸アナウンスは別々に記録し、同時なら1行にまとめる', () => {
  const t = at('2026-12-01T03:00Z'), base = { id: 'a', date: '2026-12-01', no: 'XX1', dep: 'HND', arr: 'ITM', man: {} };
  const apart = C.text({ ...base, man: { sOn: { t }, ann: { t: t + 10 * M } } });
  assert.match(apart, /Seat Belt Sign On 1200/);
  assert.match(apart, /Landing Announcement 1210/);
  assert.match(C.text({ ...base, man: { sOn: { t }, ann: { t } } }), /Seat Belt Sign On \/ Landing Announcement 1200/);
});

// HNDからITMへの合成航跡（FR24のCSVと同じ列）
function track({ endSpeed = 0 } = {}) {
  const rows = ['Timestamp,UTC,Callsign,Position,Altitude,Speed,Direction'], t0 = at('2026-12-01T00:00Z') / 1000;
  const A = [35.5494, 139.7798], B = [34.7855, 135.4382];
  const add = (s, p, alt, spd, dir) => rows.push(`${t0 + s},x,XXX100,"${p[0].toFixed(5)},${p[1].toFixed(5)}",${alt},${spd},${dir}`);
  for (let s = 0; s < 300; s += 30) add(s, A, 0, 0, 0);                            // 駐機
  for (let s = 300; s < 900; s += 30) add(s, [A[0] + (s - 300) * 2e-6, A[1]], 0, 15, 0); // 地上走行
  for (let i = 0; i <= 40; i++) {                                                   // 飛行
    const k = i / 40, p = [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k];
    add(960 + i * 90, p, Math.round(Math.sin(k * Math.PI) * 30000) + 100, 250, 255);
  }
  for (let s = 0; s <= 300; s += 30) add(4560 + 30 + s, [B[0], B[1] + s * 2e-6], 0, s === 300 ? endSpeed : 12, 90);
  return rows.join('\n');
}

test('FR24のCSVから出発地・到着地と離着陸を読み取る', () => {
  const r = C.parse(track(), 'XX100_1a2b3c4d.csv');
  assert.equal(r.dep, 'HND');
  assert.equal(r.arr, 'ITM');
  assert.equal(r.no, 'XX100');
  assert.equal(r.imp.to.t, at('2026-12-01T00:16Z'));
  assert.ok(r.imp.ldg.t > r.imp.to.t);
  assert.ok(r.imp.on, '停止して終わる航跡はOn-blockを推定する');
});

test('取り込んだ航跡は、間引かずに全点を残す', () => {
  const rows = track().split('\n'), head = rows[0], t0 = at('2026-12-01T00:00Z') / 1000;
  const long = [head, ...Array.from({ length: 1000 }, (_, i) => `${t0 + i * 10},x,XXX100,"${(35 + i * 1e-3).toFixed(5)},139.12345",${i * 25},300,0`)].join('\n');
  const r = C.parse(long, 'x.csv'), pts = C.unpack(r.full);
  assert.ok(r.trk.p.length / 4 < 330);
  assert.equal(pts.length, 1000);
  assert.deepEqual(pts[501], { t: (t0 + 5010) * 1000, lat: 35.501, lon: 139.12345, alt: 12525, spd: 300, dir: 0 });
  assert.ok(C.okTrack(JSON.parse(JSON.stringify(r.full))));
});

test('元データにない速度・方位は、計算した値で埋めずに空のまま残す', () => {
  const r = C.parse(track().replace(/^((?:[^,]*,){3}"[^"]*",[^,]*),.*$/gm, '$1').replace(/^Timestamp.*$/m, 'Timestamp,UTC,Callsign,Position,Altitude'), 'x.csv');
  assert.ok(C.unpack(r.full).every(p => p.spd === null && p.dir === null));
  assert.ok(C.okTrack(r.full));
});

test('壊れた航跡は受け付けない', () => {
  const ok = { v: 1, t0: 0, cs: '', p: [0, 35, 139, 0, null, null] };
  assert.ok(C.okTrack(ok));
  for (const bad of [null, {}, { ...ok, v: 2 }, { ...ok, t0: null }, { ...ok, p: [] }, { ...ok, p: [0, 35, 139] },
    { ...ok, p: [0, 95, 139, 0, 0, 0] }, { ...ok, p: [0, 35, 139, null, 0, 0] }, { ...ok, p: [0, 35, '<b>', 0, 0, 0] }])
    assert.equal(C.okTrack(bad), false);
});

test('航跡上の位置は点の間を補間し、間隔が空いた区間には印をつける', () => {
  const pts = [[0, 35, 139, 0], [60, 35, 140, 6000], [660, 35, 141, 6000]].map(([s, lat, lon, alt]) => ({ t: s * 1000, lat, lon, alt }));
  const a = C.locate(pts, 30000), b = C.locate(pts, 360000);
  assert.ok(Math.abs(a.lon - 139.5) < 1e-6 && Math.abs(a.alt - 3000) < 1e-6);
  assert.equal(a.g, undefined);
  assert.equal(b.g, 1);
  assert.equal(C.locate(pts, -1), null);
  assert.equal(C.locate(pts, 660001), null);
});

test('日付変更線をまたぐ航跡でも経度が飛ばない', () => {
  const pts = C.points({ t0: 0, p: [35, 179.5, 300, 0, 35, -179.5, 300, 60] });
  assert.equal(pts[1].lon, 180.5);
  assert.ok(Math.abs(C.locate(pts, 30000).lon - 180) < 1e-6);
});

test('イベントの位置を求める。分単位の時刻は1分間の区間、ボタンの時刻は1点', () => {
  const r = C.parse(track(), 'x.csv'), pts = C.points(r.trk, r.full), to = r.imp.to.t;
  const f = { dep: 'HND', arr: 'ITM', imp: r.imp, man: { sOff: { t: to + 10 * M }, sOn: { t: to + 45 * M + 1234 }, ann: { t: to + 50 * M } },
    log: [{ id: 'a', t: to + 20 * M, s: '揺れ' }, { id: 'b', t: to - 5 * M, s: '地上' }] };
  const m = C.marks(f, pts), g = k => m.find(x => x.k === k);
  assert.deepEqual(m.map(x => x.k), ['to', 'sOff', 'log', 'sOn', 'ann', 'ldg']);
  assert.equal(g('sOff').af, 10);
  assert.equal(g('sOff').seg[0].t, to + 10 * M);
  assert.equal(g('sOff').seg.at(-1).t, to + 11 * M);
  assert.equal(g('sOff').p.t, to + 10.5 * M);
  assert.equal(g('sOn').seg, null);
  assert.equal(g('to').seg, null, 'FR24の時刻は秒まで正しい');
  assert.equal(C.marks({ ...f, man: { sOn: { t: to }, ann: { t: to } } }, pts).filter(x => x.k === 'sOn' || x.k === 'ann').length, 1);
  assert.equal(C.marks({ ...f, man: { sOff: { t: to - 999 * M } } }, pts)[0].p, null);
});

test('一時点灯のメモは種別で見分け、以前の定型文も読める', () => {
  assert.equal(C.logK({ s: 'Seat Belt Sign On（一時点灯）' }), 'sOn');
  assert.equal(C.logK({ s: 'Seat Belt Sign Off（再消灯）' }), 'sOff');
  assert.equal(C.logK({ s: '揺れ' }), '');
  assert.equal(C.logK({ s: '揺れ', k: 'sOn' }), 'sOn');
  assert.equal(C.logK({ s: 'Seat Belt Sign On', k: '' }), '', '手で「メモ」に直したものは戻さない');
});

test('空港ごとの集計は出発と到着を分け、実際の到着地で数える', () => {
  const t = at('2026-12-01T00:00Z'), mk = (id, x = {}) => ({ id, dep: 'HND', arr: 'ITM', log: [], ...x, man: {
    to: { t, x: '34R' }, sOff: { t: t + 7 * M }, sOn: { t: t + 40 * M }, ann: { t: t + 40 * M }, ldg: { t: t + 60 * M, x: '32L' }, ...x.man } });
  const all = [mk('a', { log: [{ t: t + 20 * M, s: 'Seat Belt Sign On（一時点灯）' }, { t: t + 50 * M, k: 'sOn', s: '揺れ' }] }),
    mk('b', { st: 'div', act: 'KIX' }), mk('c', { st: 'cnl' }), mk('d', { man: { to: undefined, ldg: undefined } })];
  const g = (c, side, ev) => C.airport(c, side, ev, all, () => null).map(m => [m.f.id, m.v, m.rw]).sort();
  assert.deepEqual(g('HND', 0, 'sOff'), [['a', 7, '34R'], ['b', 7, '34R'], ['d', null, '']]);
  assert.deepEqual(g('ITM', 1, 'ann'), [['a', 20, '32L'], ['d', null, '']], '点灯と同時でもアナウンスとして数える');
  assert.deepEqual(g('KIX', 1, 'sOn'), [['b', 20, '32L']]);
  assert.deepEqual(g('HND', 0, 'tmp'), [['a', 20, '34R']]);
  assert.deepEqual(g('ITM', 1, 'tmp'), [['a', 10, '32L']]);
  assert.deepEqual(C.mid([7, null, 9, 30]), { n: 3, lo: 7, hi: 30, mid: 9 });
});

test('空港の個別の補正（tools/airport-overrides.json）が airports.json に反映されている', () => {
  const fix = JSON.parse(readFileSync(new URL('../tools/airport-overrides.json', import.meta.url)));
  for (const [c, o] of Object.entries(fix)) {
    assert.deepEqual(Object.keys(o).filter(k => !['tz', 'rw', 'city', 'note'].includes(k)), [], c + ' に使えない項目がある');
    const a = C.ap(c);
    assert.ok(a, c + ' が airports.json にない');
    if (o.tz) assert.equal(a.tz, o.tz, c);
    if (o.city) assert.ok(a.name.startsWith(o.city), c);
    const names = a.rw.flatMap(r => [r[0], r[3]]);
    for (const [from, to] of Object.entries(o.rw || {})) assert.ok(names.includes(to) && !names.includes(from), `${c} の滑走路 ${from} → ${to}`);
  }
});

test('空港ごとのTaxi OutとTaxi Inは、両端の時刻がある便だけを滑走路つきで返す', () => {
  const t = at('2026-12-01T00:00Z'), e = (m, x) => ({ t: t + m * M, x });
  const f = { id: 'a', dep: 'HND', arr: 'CTS', man: { off: e(0), to: e(18, '34R'), ldg: e(90, '19L'), on: e(96) } };
  const all = [f, { ...f, id: 'noOff', man: { to: f.man.to, ldg: f.man.ldg } }, { ...f, id: 'cnl', st: 'cnl' }, { ...f, id: 'div', st: 'div', act: 'HKD' },
    { ...f, id: 'fr', man: { to: f.man.to }, imp: { off: { ...e(3), e: 1 } } }];
  const g = (c, side, ev) => C.airport(c, side, ev, all, () => null).map(m => [m.f.id, m.v, m.rw]).sort();
  assert.deepEqual(g('HND', 0, 'xo'), [['a', 18, '34R'], ['div', 18, '34R'], ['fr', 15, '34R']]);
  assert.deepEqual(g('CTS', 1, 'xi'), [['a', 6, '19L']]);
  assert.deepEqual(g('HKD', 1, 'xi'), [['div', 6, '19L']]);
  assert.deepEqual(C.airport('HND', 0, 'xo', all, () => null).filter(m => m.a.e).map(m => m.f.id), ['fr']);
});

test('Block TimeとFlight Timeは1時間未満でもh:mmで書く', () => {
  assert.deepEqual([45, 60, 125, 5, null].map(C.clock), ['0:45', '1:00', '2:05', '0:05', '—']);
  assert.equal(C.dur(45), '45分', 'Taxiと差分は分のまま');
});

test('機種は省略表記から正式な機種名に直し、分からないものは変えない', () => {
  const o = { 359: 'A350-900', 763: 'B767-300ER', a35k: 'A350-1000', B738: 'B737-800', '７８９': 'B787-9', '7M8': 'B737-8', 772: 'B777-200', A21N: 'A321neo', '777-300er': 'B777-300ER', 'B737 800': 'B737-800', 320: 'A320', Q400: 'DHC-8-Q400' };
  for (const k in o) assert.equal(C.plane(k), o[k], k);
  assert.deepEqual(['', '737', 'B737', 'ATR', 'XYZ'].map(C.plane), ['', '', '', '', ''], '1つに決まらない呼び方は直さない');
  for (const t of C.TYPES) assert.equal(C.plane(t[0]), t[0], '正式な機種名はそのまま');
});

test('空港はコードでも名前でも指定でき、決まらないときは空にする', () => {
  assert.deepEqual(['hnd', 'RJTT', 'Haneda', 'Tokyo(Haneda)', 'tokyo haneda', 'ＮＲＴ', 'Taoyuan'].map(C.lookup), ['HND', 'HND', 'HND', 'HND', 'HND', 'NRT', 'TPE']);
  assert.deepEqual(['', 'Tokyo', 'zzzz'].map(C.lookup), ['', '', '']);
  assert.deepEqual(['NRT', 'KIX', 'FUK', 'TPE'].map(c => C.ap(c).name), ['Tokyo(Narita)', 'Osaka(Kansai)', 'Fukuoka', 'Taipei(Taiwan Taoyuan)']);
  assert.deepEqual(C.airports().filter(a => !a.name).map(a => a.iata), [], '地名のない空港はない');
});

test('航跡がない便は、入力した滑走路と空港を大圏で結ぶ', () => {
  const t = at('2026-12-01T00:00Z'), f = { dep: 'HND', arr: 'HNL', man: { to: { t, x: '34R' }, ldg: { t: t + 420 * M } } }, r = C.route(f);
  assert.deepEqual(r.marks.map(m => m.k), ['to', 'ldg']);
  const w = C.ap('HND').rw.find(x => x[0] === '34R' || x[3] === '34R');
  assert.ok(Math.abs(r.marks[0].p.lat - (w[1] + w[4]) / 2) < 1e-9, '離陸は入力した滑走路の中ほど');
  assert.ok(Math.abs(r.marks[1].p.lon - (C.ap('HNL').lon + 360)) < 1e-6, '日付変更線をまたいでも続いた経度になる');
  r.line.forEach((p, i) => assert.ok(!i || Math.abs(p.lon - r.line[i - 1].lon) < 10));
  assert.ok(r.tracks[0].some((p, i, a) => i && p.t - a[i - 1].t > C.GAP), '空港の間は破線になる');
  assert.equal(C.route({ ...f, man: {} }), null, '離着陸の記録がなければ出さない');
  assert.equal(C.route({ ...f, arr: 'ZZZ' }), null);
  assert.equal(C.route({ ...f, st: 'rtn' }).same, true);
});

test('地上走行の途中で終わる航跡ではOn-blockを推定しない', () => {
  assert.equal(C.parse(track({ endSpeed: 12 }), 'x.csv').imp.on, undefined);
});

test('過去の同じ路線の記録から見込みを出す（往復は別、ダイバートは除く）', () => {
  const mk = (id, day, ft, extra = {}) => {
    const off = at(`2026-11-${day}T00:00Z`);
    return { id, date: `2026-11-${day}`, dep: 'HND', arr: 'ITM', std: off, man: {
      off: { t: off }, to: { t: off + 15 * M }, ldg: { t: off + (15 + ft) * M }, on: { t: off + (20 + ft) * M } }, ...extra };
  };
  const now = at('2026-12-01T00:00Z');
  const cur = { id: 'now', date: '2026-12-01', dep: 'HND', arr: 'ITM', std: now, man: { off: { t: now }, to: { t: now + 15 * M } } };
  const all = [mk('a', '01', 60), mk('b', '02', 70), mk('c', '03', 62), mk('d', '04', 10, { st: 'div' }),
    { ...mk('e', '05', 99), dep: 'ITM', arr: 'HND' }, cur];
  const e = C.est(cur, all);
  assert.equal(e.k, 'ldg');
  assert.equal(e.n, 3);
  assert.equal(e.mid, 62);
});
