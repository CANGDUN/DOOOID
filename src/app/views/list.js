// 便の一覧（最初の画面）
import { flightStats, STATUS_LABELS } from '../../core/flight.js';
import { escapeHtml, formatDate, setHeader } from '../dom.js';
import { isActive } from '../flight-progress.js';
import { liveFlights } from '../flight-store.js';
import { toolbarButton } from '../icons.js';
import { isSyncConnected } from '../sync.js';

const LATE_MINUTES = 15;

function arrivalText(delay) {
  if (delay == null) return '';
  if (delay > 0) {
    return `<span class="${delay >= LATE_MINUTES ? 'alert' : ''}">到着 +${delay}分</span>`;
  }
  return delay < 0 ? `到着 ${-delay}分早い` : '到着 定刻';
}

function flightState(flight) {
  if (isActive(flight)) return '<strong class="alert">記録中</strong>';
  if (flight.st) return `<strong>${STATUS_LABELS[flight.st]}</strong>`;
  return arrivalText(flightStats(flight).arrivalDelay);
}

const flightItem = (flight) =>
  `<button class="flight-item" data-action="openFlight" data-id="${escapeHtml(flight.id)}">
    <span class="row"><b>${escapeHtml(flight.dep)} – ${escapeHtml(flight.arr)}</b><span>${escapeHtml(flight.no)}</span></span>
    <span class="row muted"><span>${formatDate(flight.date)}${flight.reg ? ` · ${escapeHtml(flight.reg)}` : ''}</span><span>${flightState(flight)}</span></span>
  </button>`;

const EMPTY_LIST = `<div class="empty">
  <b>まだ記録がありません</b>
  <p class="muted">搭乗前にフライトを追加しておくと、機内ではボタンを押すだけで時刻を記録できます。</p>
</div>`;

function backupSection(flights) {
  const place = isSyncConnected()
    ? '記録はこの端末と、このページのデータ領域に保存されます。'
    : '記録はこのブラウザだけに保存されます。定期的に書き出してください。';
  const incomplete = flights.filter((flight) => flight.trk && !flight.trk.id).length;
  const incompleteNote = incomplete
    ? `<p class="muted" style="margin-top:14px">全点の航跡がない便が${incomplete}件あります。Flightradar24でダウンロードできる期間のうちに、CSV / KMLを取り込み直してください。</p>`
    : '';
  const purgeButton = flights.some((flight) => flight.trk)
    ? '<button class="link danger" data-action="purgeTracks" style="margin-top:10px">FR24の取り込みデータをすべて削除</button>'
    : '';
  return `<h2>バックアップ</h2>
    <p class="muted">${place}</p>
    <div class="toolbar">
      ${toolbarButton('exportBackup', 'export', '書き出す', flights.length ? '' : 'disabled')}
      ${toolbarButton('pickBackupFile', 'import', '読み込む')}
    </div>
    ${incompleteNote}
    ${purgeButton}`;
}

export function listView() {
  const flights = liveFlights();
  setHeader(`<h1 class="logo">DOOOID<small>Door to door flight log</small></h1>
    <div class="toolbar">
      ${toolbarButton('newFlight', 'plus', '追加', 'aria-label="フライトを追加"')}
      ${toolbarButton('chooseImport', 'import', '取り込む')}
      ${flights.length ? toolbarButton('openAirport', 'pin', '空港別', 'aria-label="空港ごとの記録"') : ''}
    </div>`);
  const items = flights.length ? flights.map(flightItem).join('') : EMPTY_LIST;
  return items + backupSection(flights);
}
