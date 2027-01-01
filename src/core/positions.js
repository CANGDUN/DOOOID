// イベントの位置。保存はせず、時刻と航跡からそのつど求める
import { getAirport } from './airports.js';
import {
  actualArrival,
  airportOnSide,
  EVENTS,
  effectiveEvent,
  eventTime,
  flightStats,
  getEvent,
  isSignOnWithAnnouncement,
  logKind,
  SIGN_ON_WITH_ANNOUNCEMENT_LABEL,
} from './flight.js';
import { nearLongitude } from './geo.js';
import { MINUTE, minutesBetween } from './time.js';
import { locate } from './track.js';

/** 一時点灯を空港に結びつける範囲（離陸後・着陸前の分数） */
export const TEMPORARY_SIGN_LIMIT_MINUTES = 60;

const IN_FLIGHT_EVENT_KEYS = ['to', 'sOff', 'sOn', 'ann', 'ldg'];
const MAX_TAXI_MINUTES = 24 * 60;

/**
 * イベントやメモ1つ分の位置。
 * 手入力で秒が0なら分単位の時刻とみなし、その1分間に通った区間を segment に入れて、
 * 真ん中を position とする。航跡の範囲外なら position は null
 */
function createMark(flight, points, { key, label, t, source, arrival }) {
  const isWholeMinute = source === 'manual' && t % MINUTE === 0;
  const start = isWholeMinute ? locate(points, t) : null;
  const end = isWholeMinute ? locate(points, t + MINUTE) : null;
  const hasSegment = Boolean(start && end);
  return {
    key,
    label,
    t,
    source,
    arrival,
    position: locate(points, hasSegment ? t + MINUTE / 2 : t),
    segment: hasSegment ? [start, ...points.filter((p) => p.t > t && p.t < t + MINUTE), end] : null,
    minutesAfterTakeoff: minutesBetween(eventTime(flight, 'to'), t),
    minutesBeforeLanding: minutesBetween(t, eventTime(flight, 'ldg')),
  };
}

const createEventMark = (flight, points, event, label = event.label) => {
  const { t, source } = effectiveEvent(flight, event.key);
  return createMark(flight, points, {
    key: event.key,
    label,
    t,
    source,
    arrival: event.arrival,
  });
};

const createLogMark = (flight, points, log, arrival) => ({
  ...createMark(flight, points, {
    key: 'log',
    label: log.s || 'メモ',
    t: log.t,
    source: 'manual',
    arrival,
  }),
  logKind: logKind(log),
});

/** 飛行中のイベントと時刻つきメモの位置（時刻順） */
export function flightMarks(flight, points) {
  const isCombined = isSignOnWithAnnouncement(flight);
  const marks = EVENTS.filter(
    ({ key }) =>
      IN_FLIGHT_EVENT_KEYS.includes(key) &&
      !(key === 'ann' && isCombined) &&
      effectiveEvent(flight, key),
  ).map((event) =>
    createEventMark(
      flight,
      points,
      event,
      event.key === 'sOn' && isCombined ? SIGN_ON_WITH_ANNOUNCEMENT_LABEL : event.label,
    ),
  );

  const start = eventTime(flight, 'to') ?? points[0]?.t;
  const end = eventTime(flight, 'ldg') ?? points.at(-1)?.t;
  for (const log of flight.log || []) {
    if (!(log.t >= start && log.t <= end)) continue;
    const isNearerToLanding = log.t - start > end - log.t;
    marks.push(createLogMark(flight, points, log, isNearerToLanding));
  }
  return marks.sort((a, b) => a.t - b.t);
}

// ---- 航跡がない便

const ROUTE_STEPS = 48;
const ROUTE_STEP_MS = 100_000;

/** 入力した名前の滑走路の [使い始める端, 反対の端]。見つからなければ空港の位置だけ */
function runwayEnds(airport, runwayName) {
  for (const [endA, endB] of airport.runways) {
    if (endA.name === runwayName) return [endA, endB];
    if (endB.name === runwayName) return [endB, endA];
  }
  return [airport];
}

const midpoint = ([a, b]) =>
  b ? { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 } : { lat: a.lat, lon: a.lon };

const groundPoints = (ends, t0, lonOffset = 0) =>
  ends.map(({ lat, lon }, i) => ({ t: t0 + i * 1000, lat, lon: lon + lonOffset, alt: 0 }));

/**
 * 航跡がない便の略線。入力した滑走路と空港の位置を大圏で結ぶ（実際に飛んだ経路ではない）。
 * tracks は滑走路の端だけで、間は GAP_MS より空けて破線にする。line は略図と表示範囲に使う。
 * 離着陸の記録がないか、空港が分からなければ null
 */
export function routeWithoutTrack(flight) {
  const departure = getAirport(flight.dep);
  const arrival = getAirport(actualArrival(flight));
  const takeoff = effectiveEvent(flight, 'to');
  const landing = effectiveEvent(flight, 'ldg');
  if (!departure || !arrival || flight.st === 'cnl' || (!takeoff && !landing)) return null;

  const runwayName = (key) => effectiveEvent(flight, key)?.x || flight.man?.[key]?.x;
  const departureEnds = runwayEnds(departure, runwayName('to'));
  const arrivalEnds = runwayEnds(arrival, runwayName('ldg'));

  const routeMark = (key, record, position) => ({
    key,
    label: getEvent(key).label,
    t: record.t,
    source: record.source,
    arrival: getEvent(key).arrival,
    position,
    segment: null,
  });
  // 離陸は滑走路の中ほど、着陸は手前側の端に置く
  const createMarks = (lonOffset) => {
    const { lat, lon } = arrivalEnds[0];
    return [
      takeoff && routeMark('to', takeoff, midpoint(departureEnds)),
      landing && routeMark('ldg', landing, { lat, lon: lon + lonOffset }),
    ].filter(Boolean);
  };

  const start = groundPoints(departureEnds, 0);
  for (let i = 1; i < start.length; i++) {
    start[i].lon = nearLongitude(start[i].lon, start[i - 1].lon);
  }

  const isSameAirport = flight.dep === actualArrival(flight);
  if (isSameAirport) {
    return {
      isSameAirport,
      line: [...start, ...arrivalEnds],
      tracks: [groundPoints(departureEnds, 0), groundPoints(arrivalEnds, 0)],
      marks: createMarks(0),
    };
  }

  const from = start.at(-1);
  const landingTime = from.t + ROUTE_STEPS * ROUTE_STEP_MS;
  const to = { ...arrivalEnds[0], t: landingTime, alt: 0 };
  const line = [...start];
  for (let i = 1; i <= ROUTE_STEPS; i++) {
    const point = locate([from, to], from.t + i * ROUTE_STEP_MS);
    line.push({ ...point, lon: nearLongitude(point.lon, line.at(-1).lon) });
  }
  const lonOffset = line.at(-1).lon - arrivalEnds[0].lon;
  const end = groundPoints(arrivalEnds, landingTime, lonOffset);
  if (end.length > 1) line.push(end.at(-1));
  return { isSameAirport, line, tracks: [[...start, ...end]], marks: createMarks(lonOffset) };
}

// ---- 空港ごとの集計

/** 地上走行の記録。分数と、始まり・終わりの記録（start / end）を返す */
function taxiRecord(flight, arrival) {
  const minutes = flightStats(flight)[arrival ? 'taxiIn' : 'taxiOut'];
  if (minutes == null || minutes < 0 || minutes >= MAX_TAXI_MINUTES) return [];
  const [start, end] = (arrival ? ['ldg', 'on'] : ['off', 'to']).map((key) =>
    effectiveEvent(flight, key),
  );
  return [{ key: arrival ? 'ldg' : 'to', t: start.t, start, end, minutes }];
}

/** 一時点灯のうち、離着陸の近いほうがこちら側で、60分以内のもの */
function temporarySignMarks(flight, points, arrival) {
  return (flight.log || [])
    .filter((log) => logKind(log) === 'sOn')
    .map((log) => createLogMark(flight, points, log, arrival))
    .filter((mark) => {
      const afterTakeoff = mark.minutesAfterTakeoff ?? Infinity;
      const beforeLanding = mark.minutesBeforeLanding ?? Infinity;
      const isNearerToLanding = afterTakeoff > beforeLanding;
      const minutes = arrival ? beforeLanding : afterTakeoff;
      return isNearerToLanding === arrival && minutes <= TEMPORARY_SIGN_LIMIT_MINUTES;
    });
}

/**
 * 空港ごとの記録（新しい順）。ダイバートは実際の到着地で数え、欠航は除く。
 * kind は 'sOff' / 'sOn' / 'ann' / 'temporary'（一時点灯）/ 'taxiOut' / 'taxiIn'。
 * 各要素の minutes は離陸後・着陸前の分数か、地上走行の分数。
 * getPoints は便の航跡の点を返す関数（なければ null）
 */
export function airportRecords({ code, arrival, kind, flights, getPoints }) {
  const isTaxi = kind === 'taxiOut' || kind === 'taxiIn';
  const recordsOf = (flight) => {
    if (isTaxi) return taxiRecord(flight, arrival);
    const points = getPoints(flight) || [];
    let marks = [];
    if (kind === 'temporary') marks = temporarySignMarks(flight, points, arrival);
    else if (effectiveEvent(flight, kind)) {
      marks = [{ ...createEventMark(flight, points, getEvent(kind)), arrival }];
    }
    return marks
      .map((mark) => ({
        ...mark,
        minutes: arrival ? mark.minutesBeforeLanding : mark.minutesAfterTakeoff,
      }))
      .filter(({ minutes }) => minutes == null || minutes >= 0);
  };

  return flights
    .filter((flight) => flight.st !== 'cnl' && airportOnSide(flight, arrival) === code)
    .flatMap((flight) => {
      const runway = effectiveEvent(flight, arrival ? 'ldg' : 'to')?.x || '';
      return recordsOf(flight).map((record) => ({ ...record, flight, runway }));
    })
    .sort((a, b) => b.t - a.t);
}
