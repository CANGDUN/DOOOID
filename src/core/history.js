// 過去の自分の記録の集計と、そこからの見込み
import { effectiveEvent, eventTime, flightStats } from './flight.js';
import { MINUTE } from './time.js';

const MAX_MINUTES = 24 * 60;

/** 便を時間順に並べるときの時刻 */
export const flightOrderTime = (flight) =>
  flight.std ??
  eventTime(flight, 'off') ??
  eventTime(flight, 'to') ??
  Date.parse(`${flight.date}T12:00Z`);

/** 同じ路線・同じ方向の便（自分自身も含む） */
export const sameRouteFlights = (flight, flights) =>
  flights.filter((f) => !f.del && f.dep === flight.dep && f.arr === flight.arr);

/** 同じ路線の、その便より前の記録 */
export const pastFlights = (flight, flights) =>
  sameRouteFlights(flight, flights).filter(
    (f) => f.id !== flight.id && flightOrderTime(f) < flightOrderTime(flight),
  );

/** 件数・最小・中央値・最大。値が1つもなければ null */
export function summarize(values) {
  const sorted = values.filter((value) => value != null).sort((a, b) => a - b);
  const count = sorted.length;
  if (!count) return null;
  const lower = sorted[(count - 1) >> 1];
  const upper = sorted[count >> 1];
  return {
    count,
    min: sorted[0],
    max: sorted[count - 1],
    median: Math.round((lower + upper) / 2),
  };
}

/** flightStats の1項目を集計する。ダイバート・引き返し・欠航は除く */
export function summarizeStat(flights, statKey) {
  const values = flights
    .filter((flight) => !flight.st)
    .map((flight) => flightStats(flight)[statKey])
    .filter((minutes) => minutes != null && minutes >= 0 && minutes < MAX_MINUTES);
  return summarize(values);
}

// 記録済みの項目（from）に過去の所要時間を足して、次の項目（to）を見込む。先に書いたものを優先
const ESTIMATE_RULES = [
  { from: 'ldg', to: 'on', statKey: 'taxiIn', label: 'Taxi In' },
  { from: 'to', to: 'ldg', statKey: 'flightTime', label: 'Flight Time' },
  { from: 'off', to: 'on', statKey: 'blockTime', label: 'Block Time' },
];

/** 見込み。key の時刻は baseTime に median などの分数を足したもの。出せなければ null */
export function estimateNext(flight, flights) {
  const recorded = (key) => effectiveEvent(flight, key) != null;
  if (flight.st || recorded('on') || recorded('open')) return null;

  const past = pastFlights(flight, flights);
  for (const { from, to, statKey, label } of ESTIMATE_RULES) {
    if (!recorded(from) || recorded(to)) continue;
    const summary = summarizeStat(past, statKey);
    if (!summary) continue;
    const baseTime = Math.floor(eventTime(flight, from) / MINUTE) * MINUTE;
    return { key: to, statKey, label, baseTime, ...summary };
  }
  return null;
}
