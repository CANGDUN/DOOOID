// 1便の記録の読み方。フィールド名とイベントのキーは保存形式なので変えない（docs/spec.md）
import { timeZoneOf } from './airports.js';
import { fromLocalIso, minutesBetween, shiftDate } from './time.js';

/**
 * 記録するイベント（起きる順）。
 * arrival: 到着側の現地時刻で扱うか。detail: 時刻に添える項目（Spot / RWY）
 */
export const EVENTS = [
  { key: 'brd', label: 'Boarding', hint: '自分が搭乗した', arrival: false },
  { key: 'door', label: 'Door Closed', hint: 'ドアクローズ', arrival: false },
  {
    key: 'off',
    label: 'Off-block',
    hint: '駐機位置を離れ、動き始めた',
    arrival: false,
    detail: 'Spot',
  },
  { key: 'taxi', label: 'Taxi Start', hint: '自走開始', arrival: false },
  { key: 'to', label: 'Takeoff', hint: '車輪が滑走路を離れた', arrival: false, detail: 'RWY' },
  { key: 'sOff', label: 'Seat Belt Sign Off', hint: 'ベルトサイン消灯', arrival: false },
  {
    key: 'sOn',
    label: 'Seat Belt Sign On',
    hint: '着陸まで続く点灯（揺れで先に点いた場合も）',
    arrival: true,
  },
  {
    key: 'ann',
    label: 'Landing Announcement',
    hint: '10,000 ft付近の着陸準備アナウンス',
    arrival: true,
  },
  { key: 'ldg', label: 'Landing', hint: '接地', arrival: true, detail: 'RWY' },
  { key: 'on', label: 'On-block', hint: '駐機位置に停止', arrival: true, detail: 'Spot' },
  { key: 'open', label: 'Door Open', hint: 'ドアオープン', arrival: true },
];

export const SIGN_ON_WITH_ANNOUNCEMENT_LABEL = 'Seat Belt Sign On / Landing Announcement';

const eventsByKey = new Map(EVENTS.map((event) => [event.key, event]));
export const getEvent = (key) => eventsByKey.get(key);

/** 運航結果（f.st）。通常運航は空 */
export const STATUS_LABELS = { div: 'ダイバート', rtn: '引き返し', cnl: '欠航' };

/**
 * 表示や計算に使うイベントの記録。手入力（man）を優先し、なければFR24の値（imp）を使う。
 * source は 'manual' か 'fr24'。どちらもなければ null
 */
export function effectiveEvent(flight, key) {
  const manual = flight.man?.[key];
  const imported = flight.imp?.[key];
  if (manual?.t != null) return { ...manual, source: 'manual' };
  if (imported?.t != null) {
    return { ...imported, source: 'fr24', x: manual?.x || imported.x };
  }
  return null;
}

export const eventTime = (flight, key) => effectiveEvent(flight, key)?.t;

/** 実際に着いた空港 */
export function actualArrival(flight) {
  if (flight.st === 'rtn') return flight.dep;
  return (flight.st === 'div' && flight.act) || flight.arr;
}

/** その側で使う空港。到着側は実際の到着地 */
export const airportOnSide = (flight, arrival) => (arrival ? actualArrival(flight) : flight.dep);

/** イベントの時刻を表示するタイムゾーン */
export const eventTimeZone = (flight, event) => timeZoneOf(airportOnSide(flight, event.arrival));

/** メモなどの時刻を表示するタイムゾーン。到着側の最初の記録より後なら到着地 */
export function timeZoneAt(flight, t) {
  const arrivalTimes = EVENTS.filter((event) => event.arrival)
    .map((event) => eventTime(flight, event.key))
    .filter((time) => time != null);
  const isArrival = arrivalTimes.length > 0 && t >= Math.min(...arrivalTimes);
  return timeZoneOf(airportOnSide(flight, isArrival));
}

/** ベルトサイン点灯と着陸アナウンスを同じ時刻で記録したか */
export function isSignOnWithAnnouncement(flight) {
  const signOn = flight.man?.sOn?.t;
  return signOn != null && signOn === flight.man?.ann?.t;
}

/**
 * 時刻つきメモの種別。'sOn'（一時点灯）、'sOff'（再消灯）、''（普通のメモ）。
 * k がない以前のメモは、一時点灯の定型文から判別する
 */
export function logKind(log) {
  if (log.k != null) return log.k;
  if (/^Seat Belt Sign On/.test(log.s || '')) return 'sOn';
  if (/^Seat Belt Sign Off/.test(log.s || '')) return 'sOff';
  return '';
}

/** イベントと時刻つきメモを時刻順に並べる。要素は { event } か { log } */
export function timeline(flight) {
  const logs = [...(flight.log || [])].sort((a, b) => a.t - b.t);
  const items = [];
  for (const event of EVENTS) {
    const t = eventTime(flight, event.key);
    while (t != null && logs.length && logs[0].t < t) items.push({ log: logs.shift() });
    items.push({ event });
  }
  // 残ったメモは、最後に記録した項目のすぐ後ろに置く
  const lastRecorded = items.findLastIndex(
    ({ log, event }) => log || effectiveEvent(flight, event.key),
  );
  items.splice(lastRecorded + 1, 0, ...logs.map((log) => ({ log })));
  return items;
}

/** 便の時間と遅延（分）。求められないものは null */
export function flightStats(flight) {
  const time = (key) => eventTime(flight, key);
  return {
    departureDelay: minutesBetween(flight.std, time('off')),
    arrivalDelay: flight.st ? null : minutesBetween(flight.sta, time('on')),
    blockTime: minutesBetween(time('off'), time('on')),
    flightTime: minutesBetween(time('to'), time('ldg')),
    taxiOut: minutesBetween(time('off'), time('to')),
    taxiIn: minutesBetween(time('ldg'), time('on')),
  };
}

/**
 * 出発日と「HH:MM」のSTD・STAから、UTCの [std, sta] を求める。
 * STAは到着地の時刻なので、STDより後になる最初の日を選ぶ
 */
export function resolveSchedule(date, std, sta, dep, arr) {
  const depZone = timeZoneOf(dep);
  const arrZone = timeZoneOf(arr);
  const departure = std ? fromLocalIso(`${date}T${std}`, depZone) : null;
  if (!sta) return [departure, null];
  if (departure == null) return [null, fromLocalIso(`${date}T${sta}`, arrZone)];

  const arrival = [-1, 0, 1, 2]
    .map((days) => fromLocalIso(`${shiftDate(date, days)}T${sta}`, arrZone))
    .find((t) => t > departure);
  return [departure, arrival ?? null];
}
