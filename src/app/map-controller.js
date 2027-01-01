// 開いている画面に合わせて、航跡を読み込み、地図を出す
import { getAirport } from '../core/airports.js';
import { actualArrival, airportOnSide } from '../core/flight.js';
import { nearLongitude, RADIANS } from '../core/geo.js';
import { flightMarks, routeWithoutTrack } from '../core/positions.js';
import { trackPoints } from '../core/track.js';
import { sketch } from './charts.js';
import { byId } from './dom.js';
import { liveFlights, trackKey } from './flight-store.js';
import { markIcon } from './icons.js';
import { hideMap, showMap, showMapNote } from './map-renderer.js';
import { draw } from './navigation.js';
import { currentFlight, state } from './state.js';
import { fetchFlightTrack } from './sync.js';
import { trackSummary } from './views/track-summary.js';

/** 地図・グラフ・一覧で、同じイベントを選んだ状態にする */
export function selectMark(index) {
  state.selectedMark = index;
  for (const element of document.querySelectorAll('[data-action=selectMark]')) {
    const isSelected = Number(element.dataset.index) === index;
    element.classList.toggle('selected', isSelected);
    if (element.classList.contains('mark-row')) element.setAttribute('aria-pressed', isSelected);
  }
}

/** 空港の滑走路の線。経度は nearLon の近くにそろえる */
function runwayLines(code, nearLon) {
  const runways = getAirport(code)?.runways || [];
  return runways.map((ends) => ends.map(({ lat, lon }) => [nearLongitude(lon, nearLon), lat]));
}

const flightRunways = (flight, points) => [
  ...runwayLines(flight.dep, points[0].lon),
  ...runwayLines(actualArrival(flight), points.at(-1).lon),
];

/** 表示範囲。margin は緯度・経度の余白（度） */
function boundsAround(points, margin = 0) {
  const lons = points.map((p) => p.lon);
  const lats = points.map((p) => p.lat);
  return [
    [Math.min(...lons) - margin, Math.min(...lats) - margin],
    [Math.max(...lons) + margin, Math.max(...lats) + margin],
  ];
}

/** 地図を出し、だめなら fallback(element) で代わりの表示にする */
async function showMapOr(element, content, selected, fallback) {
  try {
    await showMap(element, { markIcon, showNote: showMapNote, ...content });
    selectMark(selected);
  } catch {
    hideMap();
    if (element.isConnected) fallback(element);
  }
}

// 概要では動かさない小さな地図にし、触れたら詳しい画面を開く。圏外なら略図のまま
const shouldKeepSketch = (isDetail) => !isDetail && !navigator.onLine;

// ---- 航跡がない便

async function showRouteMap(flight, isDetail) {
  const route = routeWithoutTrack(flight);
  if (!route || shouldKeepSketch(isDetail)) {
    hideMap();
    return;
  }
  const { line, marks, tracks, isSameAirport } = route;
  const selected = isDetail ? state.selectedMark : -1;
  const content = {
    key: [
      'route',
      flight.id,
      flight.dep,
      actualArrival(flight),
      isDetail,
      ...marks.map((mark) => mark.key + mark.position.lat),
    ].join('/'),
    isPreview: !isDetail,
    tracks,
    marks,
    bounds: boundsAround(line, isSameAirport ? 0.05 : 0),
    focusZoom: 12,
    runways: flightRunways(flight, line),
  };
  await showMapOr(byId('map'), content, selected, (element) => {
    element.innerHTML = sketch(line, marks, { isRoute: true });
    selectMark(selected);
    showMapNote('地図を読み込めません。略図を表示しています。');
  });
}

// ---- 航跡がある便

/** 航跡を読み込み、まだ同じ便を開いていれば描き直す */
async function loadFlightTrack(flight) {
  const key = trackKey(flight);
  hideMap();
  if (state.flightTrack.loadingKey === key) return;
  state.flightTrack = { loadingKey: key };
  const fullTrack = await fetchFlightTrack(flight);
  if (state.flightTrack.loadingKey !== key) return;
  state.flightTrack = {
    key,
    isFull: Boolean(fullTrack),
    points: trackPoints(flight.trk, fullTrack),
  };

  const opened = currentFlight();
  if (!opened?.trk || trackKey(opened) !== key) return;
  if (state.view === 'map') {
    draw();
  } else if (byId('track-summary')) {
    byId('track-summary').innerHTML = trackSummary(opened);
    await showFlightMap(opened, false);
  }
}

async function showFlightMap(flight, isDetail) {
  if (shouldKeepSketch(isDetail)) {
    hideMap();
    return;
  }
  const { key, points } = state.flightTrack;
  const marks = flightMarks(flight, points);
  state.flightTrack.marks = marks;
  const selected = isDetail ? state.selectedMark : -1;
  const content = {
    key: `${key}/${isDetail}`,
    isPreview: !isDetail,
    tracks: [points],
    marks,
    runways: flightRunways(flight, points),
  };
  await showMapOr(byId('map'), content, selected, (element) => {
    element.innerHTML = sketch(points, marks);
    selectMark(selected);
    showMapNote('地図を読み込めません。航跡とイベントだけを表示しています。');
  });
}

// ---- 空港ごとの記録

const AIRPORT_MARGIN_DEGREES = 0.3;
const MAX_MAP_LATITUDE = 85;

const shiftLongitude = (point, offset) => ({ ...point, lon: point.lon + offset });

/** 表示に必要な航跡だけを読み、trackCache に覚えておく */
async function loadAirportTracks({ code, arrival }) {
  const missing = liveFlights().filter(
    (flight) =>
      flight.trk &&
      flight.st !== 'cnl' &&
      airportOnSide(flight, arrival) === code &&
      !state.trackCache.has(trackKey(flight)),
  );
  await Promise.all(
    missing.map(async (flight) => {
      const points = trackPoints(flight.trk, await fetchFlightTrack(flight));
      state.trackCache.set(trackKey(flight), points);
    }),
  );
  return missing.length > 0;
}

function airportMapContent({ code, arrival, records }) {
  const airport = getAirport(code);
  const located = records.filter((record) => record.position);
  const { lon: centerLon, lat: centerLat } = airport ?? located[0].position;

  // 日付変更線の近くでも空港のそばに並ぶよう、航跡ごとに経度をそろえる
  const pointsOf = (record) => state.trackCache.get(trackKey(record.flight));
  const offsetOf = (record) => {
    const { lon } = pointsOf(record).at(arrival ? -1 : 0);
    return nearLongitude(lon, centerLon) - lon;
  };
  const marks = records.map((record) => {
    if (!record.position) return record;
    const offset = offsetOf(record);
    return {
      ...record,
      position: shiftLongitude(record.position, offset),
      segment: record.segment?.map((point) => shiftLongitude(point, offset)),
    };
  });
  const tracks = located.map((record) => {
    const offset = offsetOf(record);
    return pointsOf(record).map((point) => shiftLongitude(point, offset));
  });

  const positions = marks.filter((mark) => mark.position).map((mark) => mark.position);
  const cosLat = Math.cos(centerLat * RADIANS);
  const lonMargin = AIRPORT_MARGIN_DEGREES / cosLat;
  const [[west, south], [east, north]] = boundsAround([
    { lon: centerLon - lonMargin, lat: centerLat - AIRPORT_MARGIN_DEGREES },
    { lon: centerLon + lonMargin, lat: centerLat + AIRPORT_MARGIN_DEGREES },
    ...positions,
  ]);

  // 距離の目盛りは、イベントが集まる側の反対に置く
  const awayX = positions.reduce((sum, p) => sum + (centerLon - p.lon) * cosLat, 0);
  const awayY = positions.reduce((sum, p) => sum + centerLat - p.lat, 0);
  return {
    key: `airport/${code}/${arrival}`,
    airport: {
      center: [centerLon, centerLat],
      labelBearing: Math.atan2(awayX, awayY) / RADIANS,
    },
    bounds: [
      [west, Math.max(-MAX_MAP_LATITUDE, south)],
      [east, Math.min(MAX_MAP_LATITUDE, north)],
    ],
    tracks,
    marks,
    runways: runwayLines(code, centerLon),
  };
}

async function showAirportMap() {
  const hasLoaded = await loadAirportTracks(state.airportQuery);
  if (hasLoaded) {
    if (state.view === 'apt') draw();
    return;
  }
  const element = byId('map');
  if (!element) {
    hideMap();
    return;
  }
  const content = airportMapContent(state.airportQuery);
  await showMapOr(element, content, state.selectedMark, () => {
    element.classList.remove('tall');
    showMapNote('地図を読み込めません。高度と一覧だけを表示しています。');
  });
}

/** 画面を描いたあとに呼ぶ。地図のない画面では片づける */
export async function updateMapView() {
  if (state.view === 'apt') {
    await showAirportMap();
    return;
  }
  const flight = currentFlight();
  const isDetail = state.view === 'map';
  if (flight && !flight.trk && byId('map')) {
    await showRouteMap(flight, isDetail);
  } else if (!flight?.trk || (!isDetail && !byId('track-summary'))) {
    hideMap();
  } else if (state.flightTrack.key !== trackKey(flight)) {
    await loadFlightTrack(flight);
  } else {
    await showFlightMap(flight, isDetail);
  }
}
