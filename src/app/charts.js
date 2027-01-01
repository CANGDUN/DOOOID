// 航跡の略図と、高度のグラフ（SVG文字列）
import { eventTime } from '../core/flight.js';
import { RADIANS } from '../core/geo.js';
import { MINUTE } from '../core/time.js';
import { locate } from '../core/track.js';
import { escapeHtml, formatDate } from './dom.js';
import { trackKey } from './flight-store.js';
import { markIcon } from './icons.js';
import { state } from './state.js';

const pointList = (points) => points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

/** 0からmaxまで、step刻みの値 */
function range(max, step) {
  const values = [];
  for (let value = 0; value <= max; value += step) values.push(value);
  return values;
}

const roundUpTo = (value, unit) => Math.ceil(value / unit) * unit;

// ---- 略図

const SKETCH = { width: 640, height: 420, margin: 40 };

/** 地図を使えないときの略図。isRoute なら実際の航跡ではないので破線にする */
export function sketch(points, marks, { isRoute = false } = {}) {
  const { width, height, margin } = SKETCH;
  const meanLat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
  const lonScale = Math.cos(meanLat * RADIANS);
  const lons = points.map((p) => p.lon * lonScale);
  const lats = points.map((p) => p.lat);
  const [minX, maxX] = [Math.min(...lons), Math.max(...lons)];
  const [minY, maxY] = [Math.min(...lats), Math.max(...lats)];
  const scale = Math.min(
    (width - 2 * margin) / (maxX - minX || 1),
    (height - 2 * margin) / (maxY - minY || 1),
  );
  const project = ({ lat, lon }) => [
    width / 2 + (lon * lonScale - (minX + maxX) / 2) * scale,
    height / 2 - (lat - (minY + maxY) / 2) * scale,
  ];

  const dash = isRoute ? 'stroke-dasharray="4 10" stroke-linecap="round"' : '';
  const markers = marks.map((mark, i) => {
    if (!mark.position) return '';
    const [x, y] = project(mark.position).map((value) => value.toFixed(1));
    return `<g class="graph-marker" data-action="selectMark" data-index="${i}">
      <circle cx="${x}" cy="${y}" r="24"/>
      ${markIcon(mark, `x="${x - 16}" y="${y - 16}" width="32" height="32"`)}
    </g>`;
  });
  return `<svg class="map-host" viewBox="0 0 ${width} ${height}" role="img" aria-label="航跡とイベントの略図">
    <polyline points="${pointList(points.map(project))}" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round" ${dash}/>
    ${markers.join('')}
  </svg>`;
}

// ---- 高度のグラフに共通する部分

const ALTITUDE_STEP = 10_000;
const MIN_TICK_SPACING = 70;
const LAST_TICK_STEP = 240;

const graphWidth = () => Math.max(300, Math.min(688, document.documentElement.clientWidth - 32));

/** 目盛りの文字が重ならない、時間の刻み（分） */
const tickStep = (minutes, width, candidates) =>
  candidates.find((step) => minutes / step <= width / MIN_TICK_SPACING) || LAST_TICK_STEP;

const maxAltitude = (points) =>
  roundUpTo(Math.max(ALTITUDE_STEP, ...points.map((p) => p.alt)), ALTITUDE_STEP);

const altitudeScale = (max, top, bottom) => (altitude) =>
  bottom - (Math.max(0, altitude) / max) * (bottom - top);

const gridLine = (y, label, { left, right }) =>
  `<path d="M${left} ${y}H${right}" class="grid-line"/><text x="${left - 8}" y="${y + 4}" text-anchor="end">${label}</text>`;

const timeTick = (x, height, label) =>
  `<text x="${x}" y="${height - 8}" text-anchor="middle">${label}</text>`;

/** 「離陸」「5分後」「着陸」「5分前」 */
function tickLabel(minutes, isBeforeLanding) {
  if (!minutes) return isBeforeLanding ? '着陸' : '離陸';
  return `${minutes}分${isBeforeLanding ? '前' : '後'}`;
}

// ---- 便ごとの高度

const PROFILE = { height: 236, left: 52, right: 16, top: 50, bottom: 208 };
const PROFILE_ICON_SPACING = 32;
const PROFILE_TICK_STEPS = [5, 10, 20, 30, 60, 120, 180];

/** 着陸の時刻がない便は、いつも離陸からを基準にする */
export const isGraphFromLanding = (flight) =>
  state.graphBase === 'ldg' && eventTime(flight, 'ldg') != null;

/** 上に並べるアイコンが重ならないよう、左右へずらす */
function spreadIcons(markers, width) {
  const { left, right } = PROFILE;
  let limit = left - PROFILE_ICON_SPACING;
  for (const marker of markers) {
    marker.iconX = Math.max(marker.x, limit + PROFILE_ICON_SPACING);
    limit = marker.iconX;
  }
  limit = width - right + PROFILE_ICON_SPACING;
  for (const marker of markers.toReversed()) {
    marker.iconX = Math.min(marker.iconX, limit - PROFILE_ICON_SPACING);
    limit = marker.iconX;
  }
}

function profileMarker({ mark, index, x, iconX }, xOf, yOf) {
  const y = yOf(mark.position.alt);
  const segment = mark.segment
    ? `<polyline points="${pointList(mark.segment.map((p) => [xOf(p.t), yOf(p.alt)]))}" class="span-line"/>`
    : '';
  return `<g class="graph-marker" data-action="selectMark" data-index="${index}">
    <path d="M${iconX} 30L${x} ${PROFILE.top - 4}V${y}"/>
    ${segment}
    <circle class="point" cx="${x}" cy="${y}" r="5"/>
    <rect x="${iconX - 16}" y="0" width="32" height="44"/>
    <circle cx="${iconX}" cy="16" r="14"/>
    ${markIcon(mark, `x="${iconX - 9.5}" y="6.5" width="19" height="19"`)}
  </g>`;
}

/** 便ごとの高度のグラフ。アイコンは地図・一覧と同じ */
export function altitudeProfile(flight, points, marks) {
  const { height, left, right, top, bottom } = PROFILE;
  const width = graphWidth();
  const start = points[0].t;
  const end = points.at(-1).t;
  const altitudeMax = maxAltitude(points);
  const xOf = (t) => left + ((t - start) / (end - start || 1)) * (width - left - right);
  const yOf = altitudeScale(altitudeMax, top, bottom);

  const takeoff = eventTime(flight, 'to') ?? start;
  const fromLanding = isGraphFromLanding(flight);
  const origin = fromLanding ? eventTime(flight, 'ldg') : takeoff;
  const minutes = (fromLanding ? origin - takeoff : end - takeoff) / MINUTE;
  const ticks = range(minutes, tickStep(minutes, width - left, PROFILE_TICK_STEPS));

  const markers = marks
    .map((mark, index) => ({ mark, index }))
    .filter(({ mark }) => mark.position)
    .map((marker) => ({ ...marker, x: xOf(marker.mark.position.t) }));
  spreadIcons(markers, width);

  const line = pointList(points.map((p) => [xOf(p.t), yOf(p.alt)]));
  const gridLines = [0, altitudeMax / 2, altitudeMax].map((altitude) =>
    gridLine(yOf(altitude), altitude.toLocaleString(), { left, right: width - right }),
  );
  const timeTicks = ticks.map((tick) =>
    timeTick(
      xOf(origin + (fromLanding ? -tick : tick) * MINUTE),
      height,
      tickLabel(tick, fromLanding),
    ),
  );
  return `<svg id="altitude-profile" viewBox="0 0 ${width} ${height}" role="img" aria-label="高度の変化。値は下の一覧にもあります">
    ${gridLines.join('')}
    <text x="${left - 8}" y="${top - 16}" text-anchor="end">ft</text>
    ${timeTicks.join('')}
    <polygon points="${xOf(start)},${bottom} ${line} ${xOf(end)},${bottom}" class="altitude-area"/>
    <polyline points="${line}" class="altitude-line"/>
    <path id="graph-cursor" class="graph-cursor"/>
    ${markers.map((marker) => profileMarker(marker, xOf, yOf)).join('')}
  </svg>`;
}

/** グラフの横位置（画面のpx）に当たる時刻と、そこに縦線を引くパス */
export function profileCursor(svg, clientX, points) {
  const { left, right, top, bottom } = PROFILE;
  const { width } = svg.viewBox.baseVal;
  const plotWidth = width - left - right;
  const x = ((clientX - svg.getBoundingClientRect().left) / svg.clientWidth) * width;
  const ratio = Math.min(1, Math.max(0, (x - left) / plotWidth));
  const start = points[0].t;
  return {
    t: start + ratio * (points.at(-1).t - start),
    path: `M${left + ratio * plotWidth} ${top}V${bottom}`,
  };
}

// ---- 空港ごとの高度

const OVERLAY = { height: 240, left: 52, right: 16, top: 14, bottom: 212 };
const OVERLAY_TICK_STEPS = [5, 10, 20, 30, 60, 120];

/** 離陸後・着陸前の高度を、過去の便で重ねる。records は airportRecords の結果 */
export function altitudeOverlay(records, arrival) {
  const { height, left, right, top, bottom } = OVERLAY;
  const width = graphWidth();
  const entries = records
    .map((record, index) => ({
      record,
      index,
      origin: eventTime(record.flight, arrival ? 'ldg' : 'to'),
    }))
    .filter(({ record, origin }) => record.position && origin != null);
  if (!entries.length) {
    return '<p class="muted">離着陸の時刻がないため、グラフにできません。</p>';
  }

  const minutesFrom = (origin, t) => ((t - origin) / MINUTE) * (arrival ? -1 : 1);
  const farthest =
    Math.max(15, ...entries.map(({ record, origin }) => minutesFrom(origin, record.position.t))) *
    1.15;
  const step = tickStep(farthest, width - left, OVERLAY_TICK_STEPS);
  const maxMinutes = roundUpTo(farthest, step);

  // グラフの範囲に入る点。端は補間して、線が枠まで届くようにする
  const visiblePoints = ({ record, origin }) => {
    const points = state.trackCache.get(trackKey(record.flight));
    const visible = points.filter((p) => {
      const minutes = minutesFrom(origin, p.t);
      return minutes >= 0 && minutes <= maxMinutes;
    });
    const edge = locate(points, origin + (arrival ? -maxMinutes : maxMinutes) * MINUTE);
    if (!edge) return visible;
    return arrival ? [edge, ...visible] : [...visible, edge];
  };
  const tracks = entries.map((entry) => ({ ...entry, points: visiblePoints(entry) }));

  const altitudeMax = maxAltitude(tracks.flatMap(({ points }) => points));
  const plotWidth = width - left - right;
  const xOf = (minutes) => {
    const offset = (minutes / maxMinutes) * plotWidth;
    return arrival ? width - right - offset : left + offset;
  };
  const yOf = altitudeScale(altitudeMax, top, bottom);
  const line = (points, origin) =>
    pointList(points.map((p) => [xOf(minutesFrom(origin, p.t)), yOf(p.alt)]));

  const marker = ({ record, index, origin }) => {
    const { flight, position, segment } = record;
    const x = xOf(minutesFrom(origin, position.t));
    const y = yOf(position.alt);
    return `<g class="graph-marker" data-action="selectMark" data-index="${index}">
      <title>${formatDate(flight.date)} ${escapeHtml(flight.no)}</title>
      ${segment ? `<polyline points="${line(segment, origin)}" class="span-line"/>` : ''}
      <rect x="${x - 14}" y="${y - 14}" width="28" height="28"/>
      <circle cx="${x}" cy="${y}" r="6"/>
    </g>`;
  };
  const gridLines = range(altitudeMax, ALTITUDE_STEP).map((altitude) =>
    gridLine(yOf(altitude), altitude ? altitude.toLocaleString() : '0 ft', {
      left,
      right: width - right,
    }),
  );
  const timeTicks = range(maxMinutes, step).map((minutes) =>
    timeTick(xOf(minutes), height, tickLabel(minutes, arrival)),
  );
  return `<svg id="altitude-overlay" viewBox="0 0 ${width} ${height}" role="img" aria-label="${arrival ? '着陸前' : '離陸後'}の高度とイベント。値は下の一覧にもあります">
    ${gridLines.join('')}
    ${timeTicks.join('')}
    ${tracks.map(({ points, origin }) => `<polyline points="${line(points, origin)}" class="track-line"/>`).join('')}
    ${tracks.map(marker).join('')}
  </svg>`;
}
