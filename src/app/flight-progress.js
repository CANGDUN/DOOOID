// 便がいまどの段階にあるか
import { airportOnSide, EVENTS, effectiveEvent, eventTime } from '../core/flight.js';
import { estimateNext } from '../core/history.js';
import { HOUR, MINUTE } from '../core/time.js';
import { liveFlights } from './flight-store.js';

/** 次に記録するイベント。全部終わっていれば undefined */
export function nextEvent(flight) {
  const last = EVENTS.findLastIndex(
    ({ key }) => flight.man?.[key]?.t != null || flight.skip?.includes(key),
  );
  return EVENTS[last + 1];
}

/** 記録中として扱う便か（出発予定の8時間前から30時間後まで） */
export function isActive(flight) {
  const now = Date.now();
  const start = flight.std ?? Date.parse(`${flight.date}T00:00Z`);
  const isNearDeparture = now > start - 8 * HOUR && now < start + 30 * HOUR;
  return flight.st !== 'cnl' && Boolean(nextEvent(flight)) && isNearDeparture;
}

// 飛行機の状況。後ろの段階から順に、記録があるものを採用する
const PHASE_BY_EVENT = [
  ['open', 'arrived'],
  ['on', 'arrived'],
  ['ldg', 'landed'],
  ['ann', 'descent'],
  ['sOn', 'cruise'],
  ['sOff', 'cruise'],
  ['to', 'climb'],
  ['taxi', 'taxi'],
  ['off', 'pushback'],
];

export function flightPhase(flight) {
  if (flight.st === 'cnl') return 'cancelled';
  const match = PHASE_BY_EVENT.find(([key]) => effectiveEvent(flight, key));
  const phase = match ? match[1] : 'parked';
  return phase === 'arrived' && !nextEvent(flight) ? 'done' : phase;
}

/** 飛んだ割合（0〜1）。到着時刻は見込み、なければSTAを使う。分からなければ半分 */
export function flightProgress(flight) {
  const takeoff = eventTime(flight, 'to');
  if (takeoff == null) return 0.5;
  const estimate = estimateNext(flight, liveFlights());
  const arrival =
    estimate?.key === 'ldg' ? estimate.baseTime + estimate.median * MINUTE : flight.sta;
  if (!(arrival > takeoff)) return 0.5;
  return Math.min(1, Math.max(0, (Date.now() - takeoff) / (arrival - takeoff)));
}

/** いまの位置に近いほうの空港 */
export const nearerAirport = (flight) => airportOnSide(flight, flightProgress(flight) > 0.5);
