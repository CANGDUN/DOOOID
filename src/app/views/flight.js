// 便の画面。「記録中」「概要」「詳細」のタブがある
import { getAirport, timeZoneOf } from '../../core/airports.js';
import {
  actualArrival,
  EVENTS,
  effectiveEvent,
  eventTimeZone,
  flightStats,
  getEvent,
  isSignOnWithAnnouncement,
  STATUS_LABELS,
  timeline,
  timeZoneAt,
} from '../../core/flight.js';
import { estimateNext, pastFlights, sameRouteFlights, summarizeStat } from '../../core/history.js';
import { routeWithoutTrack } from '../../core/positions.js';
import { formatClock, formatDuration, formatUtcOffset, MINUTE, toHHMM } from '../../core/time.js';
import { formatDifference, formatRange, statFormatter, valueTile } from '../components.js';
import { escapeHtml, formatDate, setHeader } from '../dom.js';
import { isActive, nextEvent } from '../flight-progress.js';
import { liveFlights } from '../flight-store.js';
import { icon, toolbarButton } from '../icons.js';
import { planeSvg } from '../plane.js';
import { currentFlight, state } from '../state.js';
import { routeNote } from './route-note.js';
import { mapPreview, trackSummary } from './track-summary.js';

const LATE_MINUTES = 15;

const button = (action, label, className = '') =>
  `<button class="${className}" data-action="${action}">${label}</button>`;

const delayReasonInput = (flight) =>
  `<label>遅延理由<input id="delay-reason" data-text="why" value="${escapeHtml(flight.why)}" placeholder="貨物室の確認など"></label>`;

// ---- イベントとメモの行

function eventHint(flight, event) {
  if (isSignOnWithAnnouncement(flight)) {
    if (event.key === 'sOn') return '着陸アナウンスと同時';
    if (event.key === 'ann') return 'ベルトサイン点灯と同時';
  }
  return event.hint;
}

const detailInput = (event, record) =>
  `<label class="row" style="gap:6px">${event.detail}<input id="detail-${event.key}" data-detail="${event.key}" value="${escapeHtml(record.x)}" autocapitalize="characters" autocomplete="off" style="margin:0"></label>`;

/** FR24の値と、手入力との差 */
function fr24Comparison(flight, event) {
  const imported = flight.imp[event.key];
  const manual = flight.man?.[event.key]?.t;
  const estimated = imported.e ? '（推定）' : '';
  if (manual == null) return `<span class="fr24">FR24${estimated}</span>`;
  const time = toHHMM(imported.t, eventTimeZone(flight, event));
  return `<span class="fr24">FR24 ${time}${estimated} ${formatDifference(manual, imported.t)}</span>`;
}

function eventRow(flight, event, { showsFr24 = false } = {}) {
  const record = effectiveEvent(flight, event.key);
  const time = record ? toHHMM(record.t, eventTimeZone(flight, event)) : '—';
  const details = [
    event.detail && record && detailInput(event, record),
    showsFr24 && flight.imp?.[event.key] && fr24Comparison(flight, event),
  ].filter(Boolean);
  const canCopyAnnouncement = event.key === 'sOn' && !record && flight.man?.ann?.t != null;
  return `<div class="event-row">
    <div>${event.label}<small>${eventHint(flight, event)}</small></div>
    <button class="time ${record?.source === 'fr24' ? 'fr24' : ''}" data-action="editTime" data-key="${event.key}" aria-label="${event.label} ${time} 編集">${time}</button>
    ${details.length ? `<div class="event-detail">${details.join('')}</div>` : ''}
    ${canCopyAnnouncement ? `<div class="event-detail">${button('copyAnnouncementTime', '着陸アナウンスと同時にする', 'link')}</div>` : ''}
  </div>`;
}

const logRow = (flight, log) =>
  `<button class="event-row log-entry" data-action="editLog" data-id="${escapeHtml(log.id)}"><span>${escapeHtml(log.s || '（内容なし）')}</span><b>${toHHMM(log.t, timeZoneAt(flight, log.t))}</b></button>`;

// ---- 「記録中」タブ

/** 過去の自分の記録からの見込み */
function estimateNote(flight) {
  const estimate = estimateNext(flight, liveFlights());
  if (!estimate) return '';
  const { key, label, count, min, max, median, baseTime, statKey } = estimate;
  const timeZone = timeZoneOf(flight.arr);
  const format = statFormatter(statKey);
  const timeAfter = (minutes) => toHHMM(baseTime + minutes * MINUTE, timeZone);
  const range = min === max ? `${timeAfter(min)}ごろ` : `${timeAfter(min)}〜${timeAfter(max)}`;

  let basis = `前回の${label} ${format(median)}から`;
  if (count === 2) {
    basis = `過去2回の${label} ${formatRange(estimate, format)}から`;
  } else if (count > 2) {
    const width = min === max ? '' : `、幅は${range}`;
    basis = `過去${count}回の${label}の中央値 ${format(median)}から${width}`;
  }
  const time = count === 2 ? range : `${timeAfter(median)}ごろ`;
  return `<p id="estimate"><span>見込み</span> <b>${getEvent(key).label} ${time}</b>（${formatUtcOffset(baseTime, timeZone)}）<small>${basis}</small></p>`;
}

const OFFLINE_ICON =
  '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0"/><circle cx="12" cy="19" r="1.3" fill="currentColor"/><path d="M3 3l18 18"/></svg>';

const wideButton = (action, label) =>
  `<button data-action="${action}" style="width:100%;min-height:56px;margin-top:10px">${label}</button>`;

/** 記録ボタンの下に、その場面だけ出すボタン */
function extraRecordButton(flight, event) {
  if (event.key === 'sOn')
    return wideButton('recordSignOnWithAnnouncement', '着陸アナウンスと同時に点灯');
  if (event.key === 'ann' && flight.man?.sOn?.t != null) {
    return wideButton('recordSignOffAgain', 'ベルトサインが再び消えた');
  }
  return '';
}

const recorder = (flight, event) =>
  `<div id="recorder">
    <button id="record-button" data-action="record" data-key="${event.key}"><i id="record-clock"></i><b>${event.label}</b><span>${event.hint}</span></button>
    ${extraRecordButton(flight, event)}
    <div class="status-row">
      <p id="sync-status" role="status"></p>
      <button class="icon-button" data-action="showOfflineGuide" aria-label="機内Wi-Fiがないときの手順" title="機内Wi-Fiがないとき">${OFFLINE_ICON}</button>
    </div>
    <div class="row" style="margin-top:10px;justify-content:space-between">
      ${button('addLog', '時刻つきメモ')}
      <button class="link" data-action="skipEvent" data-key="${event.key}">記録せず次へ</button>
    </div>
    ${estimateNote(flight)}
  </div>`;

function latestRecords(flight) {
  const event = EVENTS.findLast(({ key }) => flight.man?.[key]?.t != null);
  const log = [...(flight.log || [])].sort((a, b) => b.t - a.t)[0];
  if (!event && !log) return '';
  return `<h2>直前の記録</h2>
    ${event ? eventRow(flight, event) : ''}
    ${log ? logRow(flight, log) : ''}`;
}

const recordTab = (flight, event) =>
  `${recorder(flight, event)}
  ${latestRecords(flight)}
  <div style="margin-top:22px">${delayReasonInput(flight)}</div>
  <div class="row" style="margin-top:10px">${button('editFlight', '便の情報・運航結果を編集', 'link')}</div>`;

// ---- 「詳細」タブ

function trackStatus({ trk }) {
  if (!trk) return 'Flightradar24のデータは未取り込みです。';
  const stored = trk.id
    ? '全点の航跡を保存しています。'
    : '概要の航跡だけを保存しています。CSV / KMLを取り込み直すと、全点を保存します。';
  return `Flightradar24 ${trk.n}点を取り込み済み。${stored}`;
}

function detailTab(flight) {
  const { taxiOut, taxiIn } = flightStats(flight);
  const rows = timeline(flight).map(({ log, event }) =>
    log ? logRow(flight, log) : eventRow(flight, event, { showsFr24: true }),
  );
  return `<div class="stats two">
      ${valueTile('Taxi Out', formatDuration(taxiOut))}
      ${valueTile('Taxi In', formatDuration(taxiIn))}
    </div>
    <h2>時刻</h2>
    ${rows.join('')}
    <div class="row" style="margin-top:16px">${button('addLog', '時刻つきメモを追加')}</div>
    <h2>データの管理</h2>
    <p class="muted">${trackStatus(flight)}</p>
    <div class="toolbar">
      ${toolbarButton('chooseImport', 'import', '取り込む')}
      ${flight.trk ? toolbarButton('removeImport', 'unlink', 'FR24を外す', 'aria-label="FR24データを削除"') : ''}
      ${toolbarButton('deleteFlight', 'trash', '便を削除', 'class="danger"')}
    </div>`;
}

// ---- 「概要」タブ

function delayText(minutes) {
  if (minutes == null) return '';
  if (minutes > 0) return `+${minutes}分`;
  return minutes < 0 ? `${-minutes}分早い` : '定刻';
}

/** 予定と実績を1行に並べる */
function scheduleRow(planned, actual, delay) {
  const { record } = actual;
  return `<div class="schedule-row">
    <div><span>${planned.label}</span><b>${planned.t != null ? toHHMM(planned.t, planned.timeZone) : '—'}</b></div>
    <i aria-hidden="true">→</i>
    <div><span>${actual.label}</span><b class="${record?.source === 'fr24' ? 'fr24' : ''}">${record ? toHHMM(record.t, actual.timeZone) : '—'}</b></div>
    <strong class="${delay >= LATE_MINUTES ? 'alert' : ''}">${delayText(delay)}</strong>
  </div>`;
}

function scheduleSection(flight) {
  const { departureDelay, arrivalDelay } = flightStats(flight);
  const arrivalCode = actualArrival(flight);
  const depZone = timeZoneOf(flight.dep);
  const arrZone = timeZoneOf(flight.arr);
  const actualZone = timeZoneOf(arrivalCode);
  const hasTimeDifference =
    flight.sta != null &&
    formatUtcOffset(flight.sta, arrZone) !== formatUtcOffset(flight.sta, depZone);
  const diverted = arrivalCode !== flight.arr ? `、STAは${escapeHtml(flight.arr)}の現地時刻` : '';
  const zoneNote = hasTimeDifference
    ? `<p class="muted" style="margin-top:8px">到着側は${escapeHtml(arrivalCode)}の現地時刻（${formatUtcOffset(flight.sta, actualZone)}）${diverted}</p>`
    : '';
  return `<div style="padding-top:8px">
      ${scheduleRow(
        { label: 'STD', t: flight.std, timeZone: depZone },
        { label: 'Off-block', record: effectiveEvent(flight, 'off'), timeZone: depZone },
        departureDelay,
      )}
      ${scheduleRow(
        { label: 'STA', t: flight.sta, timeZone: arrZone },
        { label: 'On-block', record: effectiveEvent(flight, 'on'), timeZone: actualZone },
        arrivalDelay,
      )}
    </div>
    ${zoneNote}`;
}

/** 過去の同じ路線の記録との比較 */
function pastComparison(flight, statKey, minutes) {
  if (minutes == null || flight.st) return '';
  const past = summarizeStat(pastFlights(flight, liveFlights()), statKey);
  if (!past) return '';
  if (past.count === 2) {
    return `<small>過去2回 ${formatRange(past, statFormatter(statKey))}</small>`;
  }
  const reference = past.count === 1 ? '前回' : 'いつも';
  const difference = minutes - past.median;
  if (!difference) return `<small>${reference}と同じ</small>`;
  const sign = difference > 0 ? '+' : '-';
  return `<small>${reference}より ${sign}${formatDuration(Math.abs(difference))}</small>`;
}

function timeTiles(flight) {
  const { blockTime, flightTime } = flightStats(flight);
  return `<div class="stats two">
    ${valueTile('Block Time', formatClock(blockTime), pastComparison(flight, 'blockTime', blockTime))}
    ${valueTile('Flight Time', formatClock(flightTime), pastComparison(flight, 'flightTime', flightTime))}
  </div>`;
}

function routeButton(flight) {
  const count = sameRouteFlights(flight, liveFlights()).length;
  return count > 1 ? button('openRoute', `この路線の記録（${count}件）`, 'link') : '';
}

function flightInfo(flight) {
  const items = [
    ['機体記号', flight.reg],
    ['機種', flight.type],
    ['座席', flight.seat],
    ['運航便名', flight.op],
  ].filter(([, value]) => value);
  if (!items.length) return '';
  const rows = items.map(
    ([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`,
  );
  return `<dl>${rows.join('')}</dl>`;
}

const mapHeading = (title, label) =>
  `<div class="section-heading"><h2>${title}</h2><button class="icon-button" data-action="openMap" aria-label="${label}" title="大きく表示">${icon('expand')}</button></div>`;

function mapSection(flight) {
  if (flight.trk) {
    return `${mapHeading('航跡', '地図とイベントの位置を大きく表示')}
      <div id="track-summary">${trackSummary(flight)}</div>
      <p class="muted" style="margin-top:6px">Flightradar24、約${flight.trk.km.toLocaleString()} km</p>`;
  }
  const route = routeWithoutTrack(flight);
  if (!route) return '';
  return `${mapHeading('離着陸', '離着陸の地図を大きく表示')}
    <div id="track-summary">${mapPreview(route.line, route.marks, { isRoute: true })}</div>
    <p class="muted" style="margin-top:6px">${routeNote(flight)}</p>`;
}

function summaryTab(flight) {
  const isCancelled = flight.st === 'cnl';
  return `${isCancelled ? '' : scheduleSection(flight)}
    <div style="margin-top:16px">${delayReasonInput(flight)}</div>
    ${isCancelled ? '' : timeTiles(flight)}
    ${routeButton(flight)}
    ${flightInfo(flight)}
    ${mapSection(flight)}
    <div style="margin-top:22px"><label>メモ<textarea id="flight-note" data-text="note" rows="3">${escapeHtml(flight.note)}</textarea></label></div>
    <div class="toolbar">
      ${toolbarButton('copyFlight', 'copy', 'コピー', 'aria-label="テキストをコピー"')}
      ${toolbarButton('chooseImport', 'import', '取り込む')}
      ${toolbarButton('editFlight', 'pen', '編集', 'aria-label="便の情報・運航結果を編集"')}
    </div>`;
}

// ---- 画面全体

function flightHeader(flight, isRecording) {
  const tabs = [isRecording && ['rec', '記録中'], ['sum', '概要'], ['det', '詳細']].filter(Boolean);
  const tabButton = ([key, label]) =>
    `<button data-action="selectTab" data-key="${key}" aria-pressed="${state.tab === key}">${label}</button>`;
  const landedAt = flight.st === 'div' ? `：${escapeHtml(actualArrival(flight))}に着陸` : '';
  const status = flight.st ? `　<b>${STATUS_LABELS[flight.st]}${landedAt}</b>` : '';
  return `<button class="link" data-action="back">一覧</button>
    <div class="route-title"><span>${escapeHtml(flight.dep)}</span>${planeSvg(flight)}<span>${escapeHtml(flight.arr)}</span></div>
    <p><b>${escapeHtml(flight.no)}</b>　${formatDate(flight.date)}${status}</p>
    <div class="tabs">${tabs.map(tabButton).join('')}</div>`;
}

function unknownAirportWarning(flight) {
  const codes = new Set([flight.dep, flight.arr, actualArrival(flight)]);
  const unknown = [...codes].filter((code) => !getAirport(code));
  if (!unknown.length) return '';
  return `<p class="alert" style="padding-top:14px">${escapeHtml(unknown.join('、'))}は空港データにないため、時刻をUTCで表示しています。</p>`;
}

export function flightView() {
  const flight = currentFlight();
  const recordingEvent = isActive(flight) ? nextEvent(flight) : null;
  if (state.tab === 'rec' && !recordingEvent) state.tab = 'sum';

  setHeader(flightHeader(flight, Boolean(recordingEvent)));
  const warning = unknownAirportWarning(flight);
  if (state.tab === 'rec') return warning + recordTab(flight, recordingEvent);
  if (state.tab === 'det') return warning + detailTab(flight);
  return warning + summaryTab(flight);
}
