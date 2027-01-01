// FR24のCSV / KMLを取り込む前の確認
import { timeZoneOf } from '../../core/airports.js';
import { actualArrival, airportOnSide, EVENTS } from '../../core/flight.js';
import { HOUR, toHHMM } from '../../core/time.js';
import { formatDifference } from '../components.js';
import { escapeHtml, formatDate, setHeader } from '../dom.js';
import { liveFlights, timeFromSchedule } from '../flight-store.js';
import { state } from '../state.js';

const MAX_SCHEDULE_DIFFERENCE = 36 * HOUR;

function eventRow(event, imported, target) {
  const { t, x, e: isEstimated } = imported.events[event.key];
  const manual = target?.man?.[event.key]?.t;
  const airport = target
    ? airportOnSide(target, event.arrival)
    : imported[event.arrival ? 'arr' : 'dep'];
  const timeZone = timeZoneOf(airport);
  const detail = x ? ` <span class="muted">${event.detail} ${escapeHtml(x)}</span>` : '';
  return `<tr>
    <td>${event.label}${detail}</td>
    <td>${manual != null ? toHHMM(manual, timeZone) : '—'}</td>
    <td class="fr24">${toHHMM(t, timeZone)}${isEstimated ? '*' : ''}</td>
    <td>${manual != null ? formatDifference(manual, t) : '補完'}</td>
  </tr>`;
}

function eventTable(imported, target) {
  const events = EVENTS.filter(({ key }) => imported.events[key]);
  if (!events.length) {
    return '<p class="alert">離着陸の時刻を読み取れませんでした。航跡だけを取り込みます。</p>';
  }
  return `<table class="comparison">
    <thead><tr><th>項目</th><th>手入力</th><th>FR24</th><th>差</th></tr></thead>
    <tbody>${events.map((event) => eventRow(event, imported, target)).join('')}</tbody>
  </table>`;
}

function targetWarnings(imported, target) {
  if (!target) return '';
  const warnings = [];
  if (timeFromSchedule(target, imported.summary.t0) > MAX_SCHEDULE_DIFFERENCE) {
    warnings.push('取り込み先と日付が離れています。');
  }
  if (imported.arr && imported.arr !== actualArrival(target)) {
    warnings.push(
      `航跡は${escapeHtml(imported.arr)}で終わっています。ダイバートや引き返しの場合は、先に運航結果を編集してください。`,
    );
  }
  return warnings.map((text) => `<p class="alert" style="margin-top:8px">${text}</p>`).join('');
}

export function reviewView() {
  const imported = state.pendingImport;
  const target = state.flights[imported.targetId];
  const option = (flight) =>
    `<option value="${escapeHtml(flight.id)}" ${flight.id === imported.targetId ? 'selected' : ''}>${formatDate(flight.date)} ${escapeHtml(flight.no)} ${escapeHtml(flight.dep)}-${escapeHtml(flight.arr)}</option>`;

  setHeader(`<button class="link" data-action="back">キャンセル</button><h1>取り込みの確認</h1>`);
  return `<p style="padding-top:20px">
      <b>${escapeHtml(imported.no || '便名不明')}　${escapeHtml(imported.dep || '?')} – ${escapeHtml(imported.arr || '?')}</b><br>
      <span class="muted">${imported.summary.n}点、約${imported.summary.km.toLocaleString()} km</span>
    </p>
    <label style="margin-top:14px">取り込み先<select id="import-target">${liveFlights().map(option).join('')}<option value="" ${imported.targetId ? '' : 'selected'}>新しいフライトとして追加</option></select></label>
    ${targetWarnings(imported, target)}
    ${eventTable(imported, target)}
    <p class="muted">手入力の時刻は変更しません。*は地上の動きからの推定です。</p>
    <button class="primary" data-action="applyImport" style="width:100%;margin-top:16px">取り込む</button>`;
}
