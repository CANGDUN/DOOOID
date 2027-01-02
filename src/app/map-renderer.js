// MapLibreで地図を描く。本体は大きいので、地図を出すときだけ読み込む
// 外部との通信は背景地図（OpenFreeMap）の取得だけ。届かないときは背景なしで航跡とイベントを出す
import maplibreStyleUrl from 'maplibre-gl/dist/maplibre-gl.css?url';
import maplibreScriptUrl from 'maplibre-gl/dist/maplibre-gl.js?url';
import { nearLongitude, RADIANS } from '../core/geo.js';
import { GAP_MS, locate } from '../core/track.js';
import { byId } from './dom.js';

const STYLE_BASE_URL = 'https://tiles.openfreemap.org/styles/';
const STYLE_TIMEOUT_MS = 8000;
// 概要の小さな地図では出典がアイコンを隠すので、地図の下に文字で出す（表示はライセンス上必要）
const CREDIT = '背景地図：OpenFreeMap © OpenMapTiles、Data from OpenStreetMap';
const PADDING = { top: 44, right: 72, bottom: 64, left: 44 };
const PREVIEW_PADDING = 34;
const GAP_STEPS = 48;
const RING_DISTANCES_KM = [50, 100, 200];
const KM_PER_DEGREE = 111.2;
const DARK_SCHEME = matchMedia('(prefers-color-scheme:dark)');

/**
 * 表示中の地図の内容。
 * {
 *   key          同じなら地図を作り直さず、中身だけ差し替える
 *   isPreview    概要用の動かない地図か
 *   tracks       航跡の点の配列の配列
 *   runways      滑走路 [[lon, lat], [lon, lat]] の配列
 *   marks        イベントの位置（core/positions.js の mark）
 *   markIcon     mark からアイコンのSVGを返す関数
 *   showNote     地図の下に出す文を受け取る関数
 *   bounds       表示範囲 [[西, 南], [東, 北]]。省くと航跡の全体
 *   focusZoom    イベントを選んだときの倍率
 *   airport      空港ごとの地図だけ { center: [lon, lat], labelBearing: 距離の目盛りを置く方位 }
 * }
 */
let content = null;
let library = null;
let map = null;
let container = null;
let markers = [];
/** 読み込みを待つ間に別の地図へ切り替わったことを見分ける番号 */
let generation = 0;

// ---- MapLibreの読み込み

function loadElement(tagName, properties) {
  return new Promise((resolve, reject) => {
    const element = Object.assign(document.createElement(tagName), properties);
    element.onload = resolve;
    element.onerror = () => {
      element.remove();
      reject(Error(tagName));
    };
    document.head.append(element);
  });
}

function loadLibrary() {
  library ||= Promise.all([
    loadElement('link', { rel: 'stylesheet', href: maplibreStyleUrl }),
    loadElement('script', { src: maplibreScriptUrl }),
  ]).catch((error) => {
    library = null;
    throw error;
  });
  return library;
}

// ---- 線のデータ（GeoJSON）

const toLngLat = ({ lon, lat }) => [lon, lat];

const lineFeature = (coordinates, properties = {}) => ({
  type: 'Feature',
  properties,
  geometry: { type: 'LineString', coordinates },
});

const geoJsonSource = (features) => ({
  type: 'geojson',
  tolerance: 0.1,
  data: { type: 'FeatureCollection', features },
});

/** 点の間隔が空いた区間の、大圏に沿った線 */
function gapCoordinates(from, to) {
  const coordinates = [];
  for (let i = 0; i <= GAP_STEPS; i++) {
    const [lon, lat] = toLngLat(locate([from, to], from.t + ((to.t - from.t) * i) / GAP_STEPS));
    coordinates.push([i ? nearLongitude(lon, coordinates[i - 1][0]) : lon, lat]);
  }
  return coordinates;
}

/** 航跡を線に分ける。間隔が空いた区間は isGap として破線にする */
function trackFeatures(points) {
  const features = [];
  let run = [toLngLat(points[0])];
  const finishRun = () => {
    if (run.length > 1) features.push(lineFeature(run));
  };
  for (let i = 1; i < points.length; i++) {
    const previous = points[i - 1];
    const point = points[i];
    if (point.t - previous.t > GAP_MS) {
      finishRun();
      features.push(lineFeature(gapCoordinates(previous, point), { isGap: true }));
      run = [];
    }
    run.push(toLngLat(point));
  }
  finishRun();
  return features;
}

const trackSource = () => geoJsonSource(content.tracks.flatMap(trackFeatures));

/** 分単位の時刻の、1分間に通った区間 */
const segmentSource = () =>
  geoJsonSource(
    content.marks
      .filter((mark) => mark.segment)
      .map((mark) => lineFeature(mark.segment.map(toLngLat))),
  );

function pointFrom([lon, lat], distanceKm, bearingDegrees) {
  const degrees = distanceKm / KM_PER_DEGREE;
  const angle = bearingDegrees * RADIANS;
  return [
    lon + (degrees * Math.sin(angle)) / Math.cos(lat * RADIANS),
    lat + degrees * Math.cos(angle),
  ];
}

/** 空港からの距離の目安になる円 */
function ringSource() {
  if (!content.airport) return geoJsonSource([]);
  const ring = (distance) =>
    Array.from({ length: 73 }, (_, i) => pointFrom(content.airport.center, distance, i * 5));
  return geoJsonSource(RING_DISTANCES_KM.map((distance) => lineFeature(ring(distance))));
}

// ---- 地図のスタイル

function isDarkMode() {
  const { colorScheme } = getComputedStyle(document.documentElement);
  if (colorScheme === 'dark') return true;
  return colorScheme !== 'light' && DARK_SCHEME.matches;
}

/** 背景地図の地名を日本語にする */
function localizeLabels(layers) {
  for (const layer of layers) {
    const textField = layer.layout?.['text-field'];
    if (textField && /name[:_](latin|en)/.test(JSON.stringify(textField))) {
      layer.layout['text-field'] = [
        'coalesce',
        ['get', 'name:ja'],
        ['get', 'name:latin'],
        ['get', 'name'],
      ];
    }
  }
}

const emptyBaseStyle = (isDark) => ({
  version: 8,
  sources: {},
  layers: [
    {
      id: 'bg',
      type: 'background',
      paint: { 'background-color': isDark ? '#161615' : '#f3f3ee' },
    },
  ],
});

const lineLayer = (id, source, paint, options = {}) => ({
  id,
  source,
  type: 'line',
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint,
  ...options,
});

/** 背景（なければ無地）の上に、滑走路・航跡・区間を重ねる */
function createStyle(baseStyle) {
  const isDark = isDarkMode();
  const base = baseStyle || emptyBaseStyle(isDark);
  localizeLabels(base.layers);

  const ink = isDark ? '#e6e6e0' : '#111';
  const isAirportMap = Boolean(content.airport);
  const isFlown = ['!', ['has', 'isGap']];
  const trackPaint = isAirportMap
    ? { 'line-color': ink, 'line-width': 1.5, 'line-opacity': 0.45 }
    : { 'line-color': '#ffd200', 'line-width': 2.5 };
  return {
    ...base,
    sources: {
      ...base.sources,
      runways: geoJsonSource(content.runways.map((runway) => lineFeature(runway))),
      rings: ringSource(),
      tracks: trackSource(),
      segments: segmentSource(),
    },
    layers: [
      ...base.layers,
      lineLayer('runways', 'runways', {
        'line-color': ink,
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1, 14, 8],
      }),
      lineLayer('rings', 'rings', { 'line-color': ink, 'line-width': 1, 'line-opacity': 0.35 }),
      lineLayer(
        'track-outline',
        'tracks',
        { 'line-color': '#111', 'line-width': isAirportMap ? 0 : 5 },
        { filter: isFlown },
      ),
      lineLayer('track', 'tracks', trackPaint, { filter: isFlown }),
      lineLayer(
        'track-gaps',
        'tracks',
        { 'line-color': ink, 'line-width': 2, 'line-dasharray': [1, 3] },
        { filter: ['has', 'isGap'] },
      ),
      lineLayer('segments', 'segments', {
        'line-color': isDark ? '#ff7a75' : '#c4161c',
        'line-width': isAirportMap ? 5 : 7,
      }),
    ],
  };
}

async function fetchBaseStyle() {
  if (window.claude) return null; // アーティファクト版からは外部に通信できない
  try {
    const response = await fetch(STYLE_BASE_URL + (isDarkMode() ? 'dark' : 'positron'), {
      signal: AbortSignal.timeout(STYLE_TIMEOUT_MS),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function baseStyleNote(hasBaseStyle) {
  if (hasBaseStyle) return content.isPreview ? CREDIT : '';
  return window.claude
    ? 'この画面では背景地図を表示できません。航跡とイベントだけを表示しています。'
    : '背景地図を読み込めません。航跡とイベントだけを表示しています。';
}

async function applyBaseStyle() {
  generation++;
  const current = generation;
  const baseStyle = await fetchBaseStyle();
  if (current !== generation || !map) return;
  map.setStyle(createStyle(baseStyle), { diff: false });
  content.showNote(baseStyleNote(Boolean(baseStyle)));
}

function refreshTheme() {
  if (!map) return;
  map.setStyle(createStyle(null), { diff: false });
  applyBaseStyle();
}

new MutationObserver(refreshTheme).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-mode', 'data-theme'],
});
DARK_SCHEME.addEventListener?.('change', refreshTheme);

// ---- 目印

function createMarkButton(mark, index) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = content.airport ? 'map-marker dot' : 'map-marker';
  button.dataset.action = 'selectMark';
  button.dataset.index = index;
  button.setAttribute('aria-label', mark.label);
  button.title = mark.label;
  const face = document.createElement('span');
  if (!content.airport) face.innerHTML = content.markIcon(mark);
  button.append(face);
  return button;
}

function createRingLabel(distance) {
  const label = document.createElement('span');
  label.className = 'ring-label';
  label.textContent = `${distance} km`;
  return label;
}

const addMarker = (element, lngLat) =>
  new window.maplibregl.Marker({ element }).setLngLat(lngLat).addTo(map);

function updateMarkers() {
  for (const marker of markers) marker.remove();
  markers = [];
  content.marks.forEach((mark, i) => {
    if (mark.position) markers.push(addMarker(createMarkButton(mark, i), toLngLat(mark.position)));
  });
  if (!content.airport) return;
  const { center, labelBearing } = content.airport;
  for (const distance of RING_DISTANCES_KM) {
    markers.push(addMarker(createRingLabel(distance), pointFrom(center, distance, labelBearing)));
  }
}

// ---- 表示

function boundsOf(points) {
  const lons = points.map((p) => p.lon);
  const lats = points.map((p) => p.lat);
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ];
}

/** 画面を描き直したときに、同じ地図をつなぎ直して中身だけ差し替える */
function updateMap(element, newContent) {
  const previousBounds = JSON.stringify(content.bounds);
  content = newContent;
  element.replaceChildren(container);
  map.resize();
  map.getSource('tracks')?.setData(trackSource().data);
  map.getSource('segments')?.setData(segmentSource().data);
  updateMarkers();
  if (content.bounds && previousBounds !== JSON.stringify(content.bounds)) {
    map.fitBounds(content.bounds, { padding: PADDING, animate: false });
  }
}

function createMap(element) {
  const { isPreview } = content;
  container = document.createElement('div');
  container.className = 'map-host';
  element.replaceChildren(container);
  map = new window.maplibregl.Map({
    container,
    style: createStyle(null),
    bounds: content.bounds || boundsOf(content.tracks.flat()),
    interactive: !isPreview,
    fitBoundsOptions: { padding: isPreview ? PREVIEW_PADDING : PADDING, maxZoom: 11 },
    attributionControl: isPreview ? false : { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxPitch: 0,
    locale: {
      'NavigationControl.ZoomIn': '拡大',
      'NavigationControl.ZoomOut': '縮小',
      'AttributionControl.ToggleAttribution': '地図の出典',
      'Map.Title': '地図',
    },
  });
  if (!isPreview) {
    map.touchZoomRotate.disableRotation();
    map.addControl(new window.maplibregl.NavigationControl({ showCompass: false }));
  }
  map.on('error', (event) => {
    if (event.sourceId === 'openmaptiles') {
      content?.showNote('背景地図の一部を読み込めません。');
    }
  });
}

/** element に地図を出す。MapLibreを読み込めないときは例外を投げる */
export async function showMap(element, newContent) {
  if (map && content.key === newContent.key) {
    updateMap(element, newContent);
    return;
  }
  hideMap();
  const current = generation;
  content = newContent;
  await loadLibrary();
  if (current !== generation || content !== newContent || !element.isConnected) return;
  createMap(element);
  updateMarkers();
  applyBaseStyle();
}

export function hideMap() {
  generation++;
  map?.remove();
  map = null;
  container = null;
  content = null;
  markers = [];
}

export function focusMark(index) {
  const position = content?.marks[index]?.position;
  if (!map || !position) return;
  map.easeTo({
    center: toLngLat(position),
    zoom: Math.max(map.getZoom(), content.focusZoom || 8),
  });
}

const CREDIT_LINKS = {
  OpenFreeMap: 'https://openfreemap.org',
  OpenMapTiles: 'https://openmaptiles.org/',
  OpenStreetMap: 'https://www.openstreetmap.org/copyright',
};

/** 地図の下に文を出す。出典の名前はリンクにする */
export function showMapNote(text) {
  const element = byId('map-note');
  if (!element) return;
  const parts = text.split(/(OpenFreeMap|OpenMapTiles|OpenStreetMap)/).map((part) => {
    if (!CREDIT_LINKS[part]) return part;
    return Object.assign(document.createElement('a'), {
      href: CREDIT_LINKS[part],
      target: '_blank',
      rel: 'noopener',
      textContent: part,
    });
  });
  element.replaceChildren(...parts);
}
