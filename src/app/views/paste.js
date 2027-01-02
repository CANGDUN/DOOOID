// メモ帳から入力
import { timeZoneOf } from '../../core/airports.js';
import { actualArrival, EVENTS, effectiveEvent, eventTimeZone } from '../../core/flight.js';
import { minutesBetween, toHHMM } from '../../core/time.js';
import { escapeHtml, formatDate, setHeader } from '../dom.js';
import { state } from '../state.js';

const PLACEHOLDER = [
  '260401 XX5678 HND-CTS',
  'Door Closed 0855',
  'Off-block 0900 Spot10',
  '0910 時刻つきメモ',
].join('&#10;');

const inputForm = (text, hasResult) =>
  `<div style="padding-top:20px">
    <label>メモを貼り付け<textarea id="memo-text" rows="${hasResult ? 5 : 13}" autocomplete="off" spellcheck="false" placeholder="${PLACEHOLDER}">${escapeHtml(text)}</textarea></label>
    <p class="muted" style="margin-top:6px">到着側の項目は到着地の現地時刻で読みます。「0910 内容」は時刻つきメモになります。</p>
    <p id="memo-error" class="alert" role="alert"></p>
    <button class="${hasResult ? '' : 'primary'}" data-action="readMemo" style="margin-top:12px">内容を確認</button>
  </div>`;

/** 「今の記録」の欄。手入力がなければFR24の時刻を青で出し、手入力と見分けられるようにする */
function currentCell(current, memoTime, timeZone) {
  if (!current) return '<td>—</td>';
  const time = toHHMM(current.t, timeZone);
  if (current.source === 'fr24') return `<td class="fr24">${time}${current.e ? '*' : ''}</td>`;
  const isDifferent = minutesBetween(current.t, memoTime) !== 0;
  return `<td class="${isDifferent ? 'alert' : ''}">${time}</td>`;
}

function comparisonTable(result, target) {
  const { events, logs } = result;
  const flight = target || result.base;
  const memoEvents = EVENTS.filter(({ key }) => events[key]);
  const currentOf = ({ key }) => target && effectiveEvent(target, key);

  const eventRow = (event) => {
    const { t, x } = events[event.key];
    const timeZone = eventTimeZone(flight, event);
    const detail = x ? ` <span class="muted">${event.detail || ''} ${escapeHtml(x)}</span>` : '';
    return `<tr>
      <td>${event.label}${detail}</td>
      <td><b>${toHHMM(t, timeZone)}</b></td>
      ${currentCell(currentOf(event), t, timeZone)}
    </tr>`;
  };

  const arrivalStart = (events.sOn ?? events.ann ?? events.ldg)?.t ?? Infinity;
  const logRow = ({ t, s }) => {
    const airport = t >= arrivalStart ? actualArrival(flight) : flight.dep;
    return `<tr><td>${escapeHtml(s)}</td><td><b>${toHHMM(t, timeZoneOf(airport))}</b></td><td>メモ</td></tr>`;
  };

  const fr24Note = memoEvents.some((event) => currentOf(event)?.source === 'fr24')
    ? '<p class="muted">青字はFR24の時刻です（*は推定）。手入力がないので、メモの時刻を優先して使います。</p>'
    : '';

  return `<table class="comparison">
    <thead><tr><th>項目</th><th>メモ</th><th>今の記録</th></tr></thead>
    <tbody>
      ${memoEvents.map(eventRow).join('')}
      ${logs.map(logRow).join('')}
    </tbody>
  </table>${fr24Note}`;
}

function resultSection(result) {
  const { header, base, events, unread } = result;
  const target = state.flights[result.targetId];
  const title = target
    ? `${formatDate(target.date)} ${escapeHtml(target.no)}に入力`
    : `${formatDate(base.date)} ${escapeHtml(base.no)}を新しく追加`;

  const isOtherFlight =
    target && header.no && (header.no !== target.no || header.date !== target.date);
  const otherFlightNote = isOtherFlight
    ? `<p class="alert">メモの1行目は${formatDate(header.date)} ${escapeHtml(header.no)}です。入力先を確かめてください。</p>`
    : '';
  const unreadNote = unread.length
    ? `<p class="alert">読み取れなかった行：${unread.map(escapeHtml).join('、')}</p>`
    : '';

  const hasDifference = Object.entries(events).some(
    ([key, { t }]) => minutesBetween(target?.man?.[key]?.t, t), // 同じか未記録なら 0 か null
  );
  const overwriteOption = hasDifference
    ? '<label class="row" style="margin-top:10px;font-size:16px;color:var(--ink)"><input type="checkbox" id="overwrite" style="width:24px;min-height:24px;margin:0"> 今の記録と違う時刻も、メモの内容に置き換える</label>'
    : '';
  return `<h2>${title}</h2>
    ${otherFlightNote}
    ${comparisonTable(result, target)}
    ${unreadNote}
    ${overwriteOption}
    <button class="primary" data-action="applyMemo" style="width:100%;margin-top:16px">この内容で入力</button>`;
}

export function pasteView() {
  const { text, result } = state.memo;
  setHeader(`<button class="link" data-action="back">戻る</button><h1>メモ帳から入力</h1>`);
  return inputForm(text, Boolean(result)) + (result ? resultSection(result) : '');
}
