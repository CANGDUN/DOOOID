// 航跡の形式と、航跡上の位置
// 点は { t, lat, lon, alt, speed, heading }。高度はft、速度はkt、方位は度
import { nearLongitude, RADIANS } from './geo.js';
import { MINUTE } from './time.js';

/** 点の間がこれより空いた区間は「補間」として扱う */
export const GAP_MS = 2 * MINUTE;

const FULL_TRACK_FIELDS = 6; // 秒、緯度、経度、高度ft、速度kt、方位
const SUMMARY_TRACK_FIELDS = 4; // 緯度、経度、高度（100ft単位）、秒
const MAX_CALLSIGN_LENGTH = 20;

const finiteOrNull = (value) => (Number.isFinite(value) ? value : null);

/** 全点の航跡を保存形式にする。元データにない速度・方位は null のまま残す */
export function packTrack(points, callsign) {
  const t0 = points[0].t;
  return {
    v: 1,
    t0,
    cs: callsign.slice(0, MAX_CALLSIGN_LENGTH),
    p: points.flatMap((point) => [
      (point.t - t0) / 1000,
      Number(point.lat.toFixed(5)),
      Number(point.lon.toFixed(5)),
      point.alt,
      finiteOrNull(point.speed),
      finiteOrNull(point.heading),
    ]),
  };
}

/** 保存形式の全点の航跡を、点の配列に戻す */
export function unpackTrack(track) {
  const points = [];
  for (let i = 0; i < track.p.length; i += FULL_TRACK_FIELDS) {
    const [seconds, lat, lon, alt, speed, heading] = track.p.slice(i, i + FULL_TRACK_FIELDS);
    points.push({ t: track.t0 + seconds * 1000, lat, lon, alt, speed, heading });
  }
  return points;
}

function unpackSummary(summary) {
  const points = [];
  for (let i = 0; i < summary.p.length; i += SUMMARY_TRACK_FIELDS) {
    const [lat, lon, hundredFeet, seconds] = summary.p.slice(i, i + SUMMARY_TRACK_FIELDS);
    points.push({
      t: summary.t0 + seconds * 1000,
      lat,
      lon,
      alt: hundredFeet * 100,
      speed: null,
      heading: null,
    });
  }
  return points;
}

function isValidTrackValue(value, index) {
  const field = index % FULL_TRACK_FIELDS;
  if (!Number.isFinite(value)) return value === null && field > 3; // 速度と方位だけは null でもよい
  if (field === 1) return Math.abs(value) <= 90;
  if (field === 2) return Math.abs(value) <= 180;
  return true;
}

/** 外から来た全点の航跡（バックアップ、データ領域）が正しい形か */
export const isValidTrack = (track) =>
  !!track &&
  track.v === 1 &&
  Number.isFinite(track.t0) &&
  typeof track.cs === 'string' &&
  track.cs.length <= MAX_CALLSIGN_LENGTH &&
  Array.isArray(track.p) &&
  track.p.length > 0 &&
  track.p.length % FULL_TRACK_FIELDS === 0 &&
  track.p.every(isValidTrackValue);

/**
 * 地図とグラフに使う点の並び。fullTrack がなければ、便に残した間引いた航跡（trk）を使う。
 * 日付変更線をまたいでも経度が飛ばないようにつなぐ
 */
export function trackPoints(summary, fullTrack) {
  const points = fullTrack ? unpackTrack(fullTrack) : unpackSummary(summary);
  for (let i = 1; i < points.length; i++) {
    points[i].lon = nearLongitude(points[i].lon, points[i - 1].lon);
  }
  return points;
}

const toUnitVector = ({ lat, lon }) => {
  const cosLat = Math.cos(lat * RADIANS);
  return [
    cosLat * Math.cos(lon * RADIANS),
    cosLat * Math.sin(lon * RADIANS),
    Math.sin(lat * RADIANS),
  ];
};

/** 2点の間を大圏に沿って補間する。ratio は0〜1 */
function interpolateGreatCircle(from, to, ratio) {
  const a = toUnitVector(from);
  const b = toUnitVector(to);
  const chord = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const angle = 2 * Math.asin(Math.min(1, chord / 2));
  const [weightA, weightB] =
    angle < 1e-9
      ? [1 - ratio, ratio]
      : [
          Math.sin((1 - ratio) * angle) / Math.sin(angle),
          Math.sin(ratio * angle) / Math.sin(angle),
        ];
  const [x, y, z] = a.map((value, i) => value * weightA + b[i] * weightB);
  return {
    lat: Math.atan2(z, Math.hypot(x, y)) / RADIANS,
    lon: nearLongitude(Math.atan2(y, x) / RADIANS, from.lon),
  };
}

/**
 * 時刻 t の位置 { t, lat, lon, alt }。航跡の範囲外は null。
 * 点の間が GAP_MS より空いた区間なら interpolated: true をつける
 */
export function locate(points, t) {
  if (!points.length || t < points[0].t || t > points.at(-1).t) return null;

  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (points[middle].t <= t) low = middle;
    else high = middle;
  }

  const from = points[low];
  const to = points[high];
  const interval = to.t - from.t;
  const ratio = interval ? (t - from.t) / interval : 0;
  const position = {
    t,
    ...interpolateGreatCircle(from, to, ratio),
    alt: from.alt + (to.alt - from.alt) * ratio,
  };
  if (interval > GAP_MS && ratio > 0 && ratio < 1) position.interpolated = true;
  return position;
}
