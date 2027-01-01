// Flightradar24からダウンロードしたCSV / KMLの解析と、離着陸などの時刻の推定
import { AIRLINE_IATA_BY_ICAO } from './airlines.js';
import { getAirport, nearestAirportCode } from './airports.js';
import { angleDifference, bearing, RADIANS, shortDistanceKm } from './geo.js';
import { packTrack } from './track.js';

const FEET_TO_METERS = 0.3048;
const KM_PER_SECOND_TO_KNOTS = 1943.8;
const MIN_POINTS = 10;
const SUMMARY_MAX_POINTS = 320;
const AIRBORNE_SPEED = 60;

const stripBom = (text) => text.replace(/^\uFEFF/, '');

// ---- CSV

const splitCsvLine = (line) =>
  (line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((cell) =>
    cell.replace(/,$/, '').replace(/^"|"$/g, ''),
  );

function parseCsv(text) {
  const [header, ...lines] = stripBom(text).trim().split(/\r?\n/);
  const columns = splitCsvLine(header).map((name) => name.trim().toLowerCase());
  if (!columns.includes('timestamp') || !columns.includes('position')) {
    throw Error('Flightradar24のCSVではないようです。');
  }

  let callsign = '';
  const points = lines.map((line) => {
    const cells = splitCsvLine(line);
    const cell = (name) => cells[columns.indexOf(name)];
    const [lat, lon] = (cell('position') || '').split(',').map(Number);
    callsign ||= cell('callsign') || '';
    return {
      t: Number(cell('timestamp')) * 1000,
      lat,
      lon,
      alt: Number(cell('altitude')),
      speed: Number(cell('speed')),
      heading: Number(cell('direction')),
    };
  });
  return { points, callsign };
}

// ---- KML

const elementsOf = (parent, name) => [...parent.getElementsByTagNameNS('*', name)];
const textOf = (parent, name) => elementsOf(parent, name)[0]?.textContent.trim() || '';
const metersToFeet = (meters) => Math.round((meters || 0) / FEET_TO_METERS);

/** 説明文の「Altitude: 35,000 ft」のような値を読む */
function readDescriptionNumber(description, label) {
  const match = description.match(new RegExp(`${label}\\s*:?\\s*([\\d,.]+)`, 'i'));
  return match ? Number(match[1].replace(/,/g, '')) : null;
}

function parsePlacemark(placemark) {
  const when = textOf(placemark, 'when');
  const point = elementsOf(placemark, 'Point')[0];
  if (!when || !point) return [];
  const [lon, lat, meters] = textOf(point, 'coordinates').split(',').map(Number);
  const description = textOf(placemark, 'description').replace(/<[^>]*>/g, ' ');
  return [
    {
      t: Date.parse(when),
      lat,
      lon,
      alt: readDescriptionNumber(description, 'Altitude') ?? metersToFeet(meters),
      speed: readDescriptionNumber(description, 'Speed'),
      heading: readDescriptionNumber(description, 'Heading'),
    },
  ];
}

function parseTrackElement(track) {
  const coords = elementsOf(track, 'coord');
  return elementsOf(track, 'when').map((when, i) => {
    const [lon, lat, meters] = (coords[i]?.textContent || '').trim().split(/\s+/).map(Number);
    return {
      t: Date.parse(when.textContent),
      lat,
      lon,
      alt: metersToFeet(meters),
      speed: null,
      heading: null,
    };
  });
}

function parseKml(text) {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.querySelector('parsererror')) throw Error('KMLを読み取れませんでした。');

  let points = elementsOf(doc, 'Placemark').flatMap(parsePlacemark);
  if (!points.length) points = elementsOf(doc, 'Track').flatMap(parseTrackElement);
  if (!points.length) {
    throw Error('KMLに時刻つきの航跡がありません。CSVをお使いください。');
  }
  const [callsign = ''] = textOf(doc, 'name').match(/[A-Z0-9]{2,3}\d{1,4}/) || [];
  return { points, callsign };
}

// ---- 推定

const isUsablePoint = (point) =>
  [point.t, point.lat, point.lon, point.alt].every(Number.isFinite) &&
  Math.abs(point.lat) <= 90 &&
  Math.abs(point.lon) <= 180;

/** KMLなどで速度・方位がない点を、前後の点から計算して埋める（推定にだけ使い、保存しない） */
function fillSpeedAndHeading(points) {
  points.forEach((point, i) => {
    const previous = points[i - 1];
    const next = points[i + 1];
    if (point.speed == null) {
      const neighbor = previous || next;
      const seconds = Math.max(1, Math.abs(point.t - neighbor.t) / 1000);
      point.speed = Math.round(
        (shortDistanceKm(point, neighbor) / seconds) * KM_PER_SECOND_TO_KNOTS,
      );
    }
    if (point.heading == null) point.heading = bearing(previous || point, next || point);
  });
}

/** 走行中の点に向きと位置が最も合う滑走路の名前。なければ空 */
function detectRunway(airportCode, points) {
  const airport = getAirport(airportCode);
  if (!airport || !points.length) return '';

  let bestName = '';
  let bestOffset = 0.12; // 滑走路の中心線からの平均のずれ（km）
  for (const [endA, endB] of airport.runways) {
    for (const [start, end] of [
      [endA, endB],
      [endB, endA],
    ]) {
      const heading = bearing(start, end);
      if (points.some((point) => angleDifference(point.heading, heading) > 20)) continue;
      const totalOffset = points.reduce((sum, point) => {
        const angle = (bearing(start, point) - heading) * RADIANS;
        return sum + Math.abs(shortDistanceKm(start, point) * Math.sin(angle));
      }, 0);
      const offset = totalOffset / points.length;
      if (offset < bestOffset) {
        bestOffset = offset;
        bestName = start.name;
      }
    }
  }
  return bestName;
}

const withDetail = (record, x) => (x ? { ...record, x } : record);

/** 離陸前の地上の点から、動き始め（off）と自走開始（taxi）を推定する。e: 1 は推定の印 */
function estimateDeparture(groundPoints) {
  const events = {};
  const firstMove = groundPoints.findIndex(
    ({ speed }, i) => speed > 0 && speed < 40 && (i > 0 || groundPoints.length > 5),
  );
  if (firstMove >= 0 && groundPoints[firstMove].speed < 10) {
    events.off = { t: groundPoints[firstMove].t, e: 1 };
  }

  // プッシュバック中は後ろ向きに動くので、機首の向きへ進み始めた点を自走開始とみなす
  for (let i = Math.max(1, firstMove + 1); i < groundPoints.length; i++) {
    const previous = groundPoints[i - 1];
    const point = groundPoints[i];
    const isMovingForward =
      point.speed >= 4 &&
      shortDistanceKm(previous, point) > 0.005 &&
      angleDifference(bearing(previous, point), point.heading) < 60;
    if (isMovingForward) {
      events.taxi = { t: point.t, e: 1 };
      break;
    }
  }
  return events;
}

function detectEvents(points, dep, arr) {
  const isAirborne = ({ alt, speed }) => alt > 0 && speed > AIRBORNE_SPEED;
  const first = points.findIndex(isAirborne);
  const last = points.findLastIndex(isAirborne);
  const events = {};

  if (first > 0) {
    const takeoffRoll = points
      .slice(Math.max(0, first - 3), first + 2)
      .filter(({ speed }) => speed > 25);
    events.to = withDetail({ t: points[first].t }, detectRunway(dep, takeoffRoll));
    Object.assign(events, estimateDeparture(points.slice(0, first)));
  }
  if (last >= 0 && last < points.length - 1) {
    const landingRoll = points.slice(Math.max(0, last - 3), last + 2);
    events.ldg = withDetail({ t: points[last + 1].t }, detectRunway(arr, landingRoll));
    const end = points.at(-1);
    if (points.length - last > 6 && end.speed < 8) events.on = { t: end.t, e: 1 };
  }
  return events;
}

/** 便に残す、間引いた航跡（trk）。概要の表示に使う */
function summarizeTrack(points) {
  const step = Math.ceil(points.length / SUMMARY_MAX_POINTS);
  const t0 = points[0].t;
  const p = [];
  let distance = 0;
  points.forEach((point, i) => {
    if (i) distance += shortDistanceKm(points[i - 1], point);
    if (i % step === 0 || i === points.length - 1) {
      p.push(
        Number(point.lat.toFixed(3)),
        Number(point.lon.toFixed(3)),
        Math.round(point.alt / 100),
        Math.round((point.t - t0) / 1000),
      );
    }
  });
  return { t0, n: points.length, km: Math.round(distance), p };
}

/** 便名。「JL123_1a2b3c4d.csv」のようなファイル名を優先し、なければコールサインから作る */
function detectFlightNumber(fileName, callsign) {
  const fromFileName = fileName.match(/(?:^|[^A-Z0-9])([A-Z0-9]{2}\d{1,4})_[0-9a-f]{6,}/)?.[1];
  if (fromFileName) return fromFileName;
  const airline = AIRLINE_IATA_BY_ICAO[callsign.slice(0, 3)];
  return airline ? airline + callsign.slice(3) : callsign;
}

function analyzeTrack(rawPoints, callsign, fileName) {
  const points = rawPoints.filter(isUsablePoint).sort((a, b) => a.t - b.t);
  if (points.length < MIN_POINTS) throw Error('航跡の点が少なすぎます。');

  const fullTrack = packTrack(points, callsign); // 計算値で埋める前の、元データのまま残す
  fillSpeedAndHeading(points);

  const dep = nearestAirportCode(points[0]);
  const arr = nearestAirportCode(points.at(-1));
  return {
    dep,
    arr,
    no: detectFlightNumber(fileName, callsign),
    events: detectEvents(points, dep, arr),
    summary: summarizeTrack(points),
    fullTrack,
  };
}

/**
 * CSV / KMLの中身を読む。
 * events は便の imp に、summary は trk に入れる形。fullTrack は全点の航跡
 */
export function parseTrackFile(text, fileName = '') {
  const isKml = /^\s*(<\?xml|<kml)/i.test(stripBom(text));
  const { points, callsign } = isKml ? parseKml(text) : parseCsv(text);
  return analyzeTrack(points, callsign, fileName);
}
