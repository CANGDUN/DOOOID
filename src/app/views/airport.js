// 空港ごとの記録。過去の便のイベントを、出発・到着ごとに重ねて見る
import { getAirport, timeZoneOf } from '../../core/airports.js';
import { actualArrival, airportOnSide } from '../../core/flight.js';
import { greatCircleKm } from '../../core/geo.js';
import { summarize } from '../../core/history.js';
import { airportRecords, TEMPORARY_SIGN_LIMIT_MINUTES } from '../../core/positions.js';
import { formatDuration, toHHMM } from '../../core/time.js';
import { altitudeOverlay } from '../charts.js';
import { joinPhrases, markRow, markRowContent, segmentButton, statTile } from '../components.js';
import { escapeHtml, formatAltitude, formatDate, roundAltitude, setHeader } from '../dom.js';
import { liveFlights, trackKey } from '../flight-store.js';
import { state } from '../state.js';

const KINDS = {
  departure: [
    ['sOff', 'サイン消灯'],
    ['temporary', '一時点灯'],
    ['taxiOut', 'Taxi Out'],
  ],
  arrival: [
    ['sOn', 'サイン点灯'],
    ['ann', 'アナウンス'],
    ['temporary', '一時点灯'],
    ['taxiIn', 'Taxi In'],
  ],
};
const kindsOnSide = (arrival) => KINDS[arrival ? 'arrival' : 'departure'];
const isTaxiKind = (kind) => kind === 'taxiOut' || kind === 'taxiIn';

// ---- 条件

/** 空港ごとの便数。[コード, 便数] の多い順 */
function countAirports(flights) {
  const counts = new Map();
  for (const flight of flights) {
    for (const code of new Set([flight.dep, actualArrival(flight)])) {
      counts.set(code, (counts.get(code) || 0) + 1);
    }
  }
  return [...counts].sort(([codeA, a], [codeB, b]) => b - a || (codeA < codeB ? -1 : 1));
}

const flightsOnSide = (flights, code, arrival) =>
  flights.filter((flight) => airportOnSide(flight, arrival) === code);

/** 記録がある条件に直す。出発と到着を切り替えたときは、Taxi Out と Taxi In を対応させる */
function normalizeQuery(query, flights, airportCounts) {
  const isKnown = airportCounts.some(([code]) => code === query.code);
  const code = isKnown ? query.code : airportCounts[0][0];
  let arrival = Boolean(query.arrival);
  if (!flightsOnSide(flights, code, arrival).length) arrival = !arrival;

  const kinds = kindsOnSide(arrival).map(([kind]) => kind);
  let { kind } = query;
  if (!kinds.includes(kind)) {
    const taxiKind = arrival ? 'taxiIn' : 'taxiOut';
    kind = isTaxiKind(kind) ? taxiKind : kinds[0];
  }
  return { ...query, code, arrival, kind };
}

function queryControls(
  { code, arrival, kind, runway },
  { flights, airportCounts, runways, records },
) {
  const airportOption = ([airport, count]) =>
    `<option value="${escapeHtml(airport)}" ${airport === code ? 'selected' : ''}>${escapeHtml(airport)}（${count}便）</option>`;
  // 「すべて」と「滑走路不明」を区別するため、滑走路名の前に = をつける
  const runwayOption = (name) => {
    const count = records.filter((record) => record.runway === name).length;
    return `<option value="=${escapeHtml(name)}" ${runway === name ? 'selected' : ''}>${name ? escapeHtml(name) : '不明'}（${count}件）</option>`;
  };
  const sideButton = (label, isArrivalButton) =>
    segmentButton({
      action: 'selectAirportSide',
      key: isArrivalButton ? 'arrival' : 'departure',
      isPressed: arrival === isArrivalButton,
      label,
      isDisabled: !flightsOnSide(flights, code, isArrivalButton).length,
    });
  const kinds = kindsOnSide(arrival);
  const kindButtons = kinds.map(([key, label]) =>
    segmentButton({ action: 'selectAirportKind', key, isPressed: key === kind, label }),
  );
  return `<div class="two-columns" style="padding-top:20px">
      <label>空港<select id="airport-select">${airportCounts.map(airportOption).join('')}</select></label>
      <label>${arrival ? '着陸' : '離陸'}滑走路<select id="runway-select"><option value="*">すべて</option>${runways.map(runwayOption).join('')}</select></label>
    </div>
    <div class="segmented">${sideButton('出発', false)}${sideButton('到着', true)}</div>
    <div class="segmented${kinds.length > 3 ? ' two' : ''}">${kindButtons.join('')}</div>`;
}

// ---- 集計

const summarizeMinutes = (records) => summarize(records.map((record) => record.minutes));

function taxiTiles({ arrival, runway }, { records, allRecords, runways }) {
  const total = statTile(
    arrival ? 'Taxi In' : 'Taxi Out',
    summarizeMinutes(records),
    formatDuration,
  );
  const runwayTile = (name) =>
    statTile(
      name ? `RWY ${escapeHtml(name)}` : '滑走路不明',
      summarizeMinutes(allRecords.filter((record) => record.runway === name)),
      formatDuration,
    );
  const showsRunways = runway == null && runways.length > 1;
  // 滑走路不明は最後に置く
  const byRunway = showsRunways
    ? `<h2>滑走路別</h2><div class="stats two">${[...runways]
        .sort((a, b) => Number(!a) - Number(!b))
        .map(runwayTile)
        .join('')}</div>`
    : '';
  return `<div class="stats two">${total}</div>${byRunway}`;
}

function eventTiles({ code, arrival }, records) {
  const airport = getAirport(code);
  const positions = records.map((record) => record.position).filter(Boolean);
  const distances = airport ? positions.map((position) => greatCircleKm(airport, position)) : [];
  return `<div class="stats">
    ${statTile(arrival ? '着陸前' : '離陸後', summarizeMinutes(records), String, '分')}
    ${statTile(
      '高度',
      summarize(positions.map(({ alt }) => alt)),
      (feet) => roundAltitude(feet).toLocaleString(),
      ' ft',
    )}
    ${statTile('空港から', summarize(distances), (km) => String(Math.round(km)), ' km')}
  </div>`;
}

function summaryTiles(query, results) {
  if (!results.records.length) {
    return '<p class="muted" style="margin-top:20px">この条件の記録はまだありません。</p>';
  }
  return isTaxiKind(query.kind) ? taxiTiles(query, results) : eventTiles(query, results.records);
}

// ---- 位置と高度

function positionSection({ arrival, kind }, records, isLoading) {
  if (isTaxiKind(kind)) return '';
  if (isLoading) return '<p class="muted" style="margin-top:20px">航跡を読み込み中</p>';
  if (records.some((record) => record.position)) {
    return `<h2>位置</h2>
      <div id="map" class="tall"></div>
      <p id="map-note" class="muted" role="status"></p>
      <h2>高度</h2>
      ${altitudeOverlay(records, arrival)}`;
  }
  return records.length
    ? '<p class="muted" style="margin-top:20px">航跡を取り込むと、位置と高度も表示します。</p>'
    : '';
}

// ---- 一覧

const flightTitle = ({ date, no }) => `${formatDate(date)}　${escapeHtml(no)}`;

/** 「HNDから、RWY 34L」。相手の空港と滑走路 */
const routePhrases = ({ flight, runway }, arrival) => [
  arrival ? `${escapeHtml(flight.dep)}から` : `${escapeHtml(actualArrival(flight))}へ`,
  runway && `RWY ${escapeHtml(runway)}`,
];

const usesFr24 = ({ start, end }) => start.source === 'fr24' || end.source === 'fr24';

function taxiRow(record, { code, arrival }) {
  const { flight, start, end, minutes } = record;
  const timeZone = timeZoneOf(code);
  const content = markRowContent({
    mark: record,
    title: flightTitle(flight),
    detail: joinPhrases(
      ...routePhrases(record, arrival),
      `${toHHMM(start.t, timeZone)}〜${toHHMM(end.t, timeZone)}`,
      (start.e || end.e) && '推定を含む',
    ),
    time: formatDuration(minutes),
    isFr24: usesFr24(record),
  });
  return `<button class="mark-row" data-action="openFlight" data-id="${escapeHtml(flight.id)}">${content}</button>`;
}

function eventRow(record, index, { arrival }) {
  const { flight, position, minutes } = record;
  const row = markRow({
    mark: record,
    index,
    isSelected: index === state.selectedMark,
    title: flightTitle(flight),
    detail: joinPhrases(
      ...routePhrases(record, arrival),
      position ? formatAltitude(position.alt) : '航跡なし',
      position?.interpolated && '補間',
    ),
    time: minutes == null ? '—' : `${minutes}分${arrival ? '前' : '後'}`,
  });
  return `${row}<button class="open-flight link" data-action="openFlight" data-id="${escapeHtml(flight.id)}">この便を開く</button>`;
}

function recordList(query, records) {
  if (!records.length) return '';
  const rows = records.map((record, index) =>
    isTaxiKind(query.kind) ? taxiRow(record, query) : eventRow(record, index, query),
  );
  return `<h2>記録</h2>${rows.join('')}`;
}

function taxiFootnote(arrival, records) {
  const definition = arrival
    ? 'Taxi InはLandingからOn-blockまでの時間です。'
    : 'Taxi OutはOff-blockからTakeoffまでの時間です。';
  const source = records.some(usesFr24) ? '青い値はFlightradar24の時刻を使っています。' : '';
  return definition + source;
}

function eventFootnote({ arrival, kind }, records, isLoading) {
  const withoutTrack = records.filter((record) => !record.position).length;
  const hasBoth = withoutTrack > 0 && withoutTrack < records.length;
  return [
    hasBoth && !isLoading && `航跡のない${withoutTrack}件は、時間だけを集計しています。`,
    records.some((record) => record.segment) &&
      '分単位の時刻は、その1分間に通った区間を赤い線で示し、真ん中の値を集計します。',
    kind === 'temporary' &&
      `一時点灯は、${arrival ? '着陸前' : '離陸後'}${TEMPORARY_SIGN_LIMIT_MINUTES}分以内のものだけを表示します。`,
  ]
    .filter(Boolean)
    .join('');
}

// ---- 画面全体

export function airportView() {
  setHeader('<button class="link" data-action="back">戻る</button><h1>空港ごとの記録</h1>');
  const flights = liveFlights().filter((flight) => flight.st !== 'cnl');
  if (!flights.length) {
    return '<p class="muted" style="padding-top:20px">まだ記録がありません。</p>';
  }

  const airportCounts = countAirports(flights);
  const query = normalizeQuery(state.airportQuery, flights, airportCounts);
  const { code, arrival, kind } = query;
  const sideFlights = flightsOnSide(flights, code, arrival);
  const allRecords = airportRecords({
    code,
    arrival,
    kind,
    flights: sideFlights,
    getPoints: (flight) => state.trackCache.get(trackKey(flight)),
  });
  const runways = [...new Set(allRecords.map((record) => record.runway))].sort();
  if (!runways.includes(query.runway)) query.runway = null;
  const records = allRecords.filter(
    (record) => query.runway == null || record.runway === query.runway,
  );
  // 地図と、画面の幅が変わったときのグラフでも使う
  state.airportQuery = { ...query, records };

  const isLoading = sideFlights.some(
    (flight) => flight.trk && !state.trackCache.has(trackKey(flight)),
  );
  const note = isTaxiKind(kind)
    ? taxiFootnote(arrival, records)
    : eventFootnote(query, records, isLoading);
  return `${queryControls(query, { flights, airportCounts, runways, records: allRecords })}
    ${summaryTiles(query, { records, allRecords, runways })}
    ${positionSection(query, records, isLoading)}
    ${recordList(query, records)}
    <p class="muted" style="margin-top:14px">${note}</p>`;
}
