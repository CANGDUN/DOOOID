// 便の地図と高度、イベントの位置を大きく表示する画面
import { getAirport, timeZoneOf } from '../../core/airports.js';
import {
  actualArrival,
  airportOnSide,
  effectiveEvent,
  eventTime,
  timeZoneAt,
} from '../../core/flight.js';
import { greatCircleKm } from '../../core/geo.js';
import { flightMarks, routeWithoutTrack } from '../../core/positions.js';
import { minutesBetween, toHHMM } from '../../core/time.js';
import { altitudeProfile, isGraphFromLanding } from '../charts.js';
import { joinPhrases, markRow, segmentButton } from '../components.js';
import { escapeHtml, formatAltitude, formatDate, roundAltitude, setHeader } from '../dom.js';
import { trackKey } from '../flight-store.js';
import { toolbarButton } from '../icons.js';
import { currentFlight, state } from '../state.js';
import { routeNote } from './route-note.js';

const MAP_BOX =
  '<div id="map-box"><div id="map"></div></div><p id="map-note" class="muted" role="status"></p>';
const READOUT_HINT = 'グラフに触れると、その時点の高度を表示します。';

/** 「離陸5分後」「着陸5分前」。基準より外側なら空 */
export function relativeTime(flight, t) {
  const fromLanding = isGraphFromLanding(flight);
  const minutes = fromLanding
    ? minutesBetween(t, eventTime(flight, 'ldg'))
    : minutesBetween(eventTime(flight, 'to'), t);
  if (minutes == null || minutes < 0) return '';
  return fromLanding ? `着陸${minutes}分前` : `離陸${minutes}分後`;
}

// ---- 航跡がない便

function routeMapView(flight) {
  const route = routeWithoutTrack(flight);
  if (!route) {
    return '<p class="muted" style="padding-top:20px">Flightradar24のデータは未取り込みです。</p>';
  }
  const row = (mark, index) => {
    const code = airportOnSide(flight, mark.arrival);
    const runway = effectiveEvent(flight, mark.key).x;
    return markRow({
      mark,
      index,
      isSelected: index === state.selectedMark,
      title: mark.label,
      detail: escapeHtml(joinPhrases(code, runway ? `RWY ${runway}` : '滑走路は未入力')),
      time: toHHMM(mark.t, timeZoneOf(code)),
      isFr24: mark.source === 'fr24',
    });
  };
  return `${MAP_BOX}
    <h2>離着陸</h2>
    ${route.marks.map(row).join('')}
    <p class="muted" style="margin-top:14px">${routeNote(flight)}CSV / KMLを取り込むと、実際の航跡とイベントの位置を表示します。</p>
    <div class="toolbar">${toolbarButton('chooseImport', 'import', '取り込む')}</div>`;
}

// ---- 航跡がある便

/** 分単位の時刻なら、その1分間の高度の幅 */
function altitudeText({ position, segment }) {
  const altitudes = (segment || []).map(({ alt }) => roundAltitude(alt));
  const min = Math.min(...altitudes);
  const max = Math.max(...altitudes);
  return altitudes.length && min !== max
    ? `${min.toLocaleString()}〜${max.toLocaleString()} ft`
    : formatAltitude(position.alt);
}

function distanceText(flight, { key, position, arrival }) {
  const code = airportOnSide(flight, arrival);
  const airport = getAirport(code);
  if (!airport || key === 'to' || key === 'ldg') return '';
  return `${code}から${Math.round(greatCircleKm(airport, position))} km`;
}

function markDetail(flight, mark) {
  const originKey = isGraphFromLanding(flight) ? 'ldg' : 'to';
  const when = mark.key === originKey ? '' : relativeTime(flight, mark.t);
  if (!mark.position) return joinPhrases(when, '航跡の範囲外');
  return joinPhrases(
    when,
    altitudeText(mark),
    distanceText(flight, mark),
    mark.position.interpolated && '補間',
  );
}

function footnote(marks, isFull) {
  const notes = [
    marks.some((mark) => mark.segment) &&
      '分単位の時刻は、その1分間に通った区間を赤い線で示します。',
    marks.some((mark) => mark.position?.interpolated) &&
      '「補間」は、航跡の点が2分以上空いた区間の位置です。',
    marks.some((mark) => mark.source === 'fr24') && '青い時刻はFlightradar24の値です。',
    '高度はFlightradar24の値で、気圧によって実際と数百ftずれることがあります。',
    !isFull &&
      '<br>概要の航跡から求めた、おおよその位置です。CSV / KMLを取り込み直すと細かくなります。',
  ];
  return `<p class="muted" style="margin-top:14px">${notes.filter(Boolean).join('')}</p>`;
}

function trackMapView(flight) {
  const { points, isFull } = state.flightTrack;
  const marks = flightMarks(flight, points);
  state.flightTrack.marks = marks;
  const fromLanding = isGraphFromLanding(flight);
  const dep = escapeHtml(flight.dep);
  const arr = escapeHtml(actualArrival(flight));

  const row = (mark, index) =>
    markRow({
      mark,
      index,
      isSelected: index === state.selectedMark,
      title: escapeHtml(mark.label),
      detail: escapeHtml(markDetail(flight, mark)),
      time: toHHMM(mark.t, timeZoneAt(flight, mark.t)),
      isFr24: mark.source === 'fr24',
    });
  return `${MAP_BOX}
    <h2>高度</h2>
    <div class="segmented" role="group" aria-label="時間の基準">
      ${segmentButton({ action: 'selectGraphBase', key: 'to', isPressed: !fromLanding, label: '離陸から' })}
      ${segmentButton({
        action: 'selectGraphBase',
        key: 'ldg',
        isPressed: fromLanding,
        label: '着陸まで',
        isDisabled: eventTime(flight, 'ldg') == null,
      })}
    </div>
    <p id="graph-readout" class="muted">${READOUT_HINT}</p>
    ${altitudeProfile(flight, points, marks)}
    <h2>イベントの位置</h2>
    ${marks.length ? marks.map(row).join('') : '<p class="muted">飛行中の記録がありません。</p>'}
    <div class="toolbar">
      ${toolbarButton('openAirport', 'to', `${dep}出発の記録`, `data-code="${dep}" data-side="departure"`)}
      ${toolbarButton('openAirport', 'ldg', `${arr}到着の記録`, `data-code="${arr}" data-side="arrival"`)}
    </div>
    ${footnote(marks, isFull)}`;
}

export function mapView() {
  const flight = currentFlight();
  setHeader(`<button class="link" data-action="back">概要に戻る</button>
    <h1>${escapeHtml(flight.dep)} – ${escapeHtml(actualArrival(flight))}</h1>
    <p>${formatDate(flight.date)}　${escapeHtml(flight.no)}</p>`);
  if (!flight.trk) return routeMapView(flight);
  if (state.flightTrack.key !== trackKey(flight)) {
    return '<p class="muted" style="padding-top:20px">航跡を読み込み中</p>';
  }
  return trackMapView(flight);
}
