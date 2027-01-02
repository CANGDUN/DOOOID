// 確認・時刻・メモなどのダイアログ
import { timeZoneOf } from '../core/airports.js';
import {
  airportOnSide,
  effectiveEvent,
  eventTimeZone,
  getEvent,
  isSignOnWithAnnouncement,
  logKind,
  timeZoneAt,
} from '../core/flight.js';
import { formatUtcOffset, fromLocalIso, toHHMM, toLocalIso } from '../core/time.js';
import { byId, escapeHtml } from './dom.js';
import { changeFlight, unskip } from './flight-edit.js';
import { isActive } from './flight-progress.js';
import { icon } from './icons.js';
import { currentFlight } from './state.js';

const CANCEL_BUTTON = '<button data-action="closeDialog">キャンセル</button>';

function openDialog(html) {
  const dialog = byId('dialog');
  dialog.innerHTML = html;
  // showModal() は最初の入力欄に移動し、iOSでは触る前に日時のピッカーが開く。見出しに移動させて防ぐ
  const heading = dialog.querySelector('h3');
  heading.tabIndex = -1;
  heading.autofocus = true;
  dialog.showModal();
}

export const closeDialog = () => byId('dialog').close();

/** ボタンを押したら、ダイアログを閉じる前の入力値を read で読み、閉じてから run に渡す */
function onDialogButton(id, run, read = () => undefined) {
  const button = byId(id);
  if (!button) return;
  button.onclick = () => {
    const values = read();
    closeDialog();
    run(values);
  };
}

export function confirmAction({ title, body, button, run }) {
  openDialog(`<h3>${escapeHtml(title)}</h3>
    <p>${escapeHtml(body)}</p>
    <div class="row"><button class="danger" id="dialog-ok">${button}</button>${CANCEL_BUTTON}</div>`);
  onDialogButton('dialog-ok', run);
}

// ---- イベントの時刻

// 同時に記録できる組み合わせ
const PAIRED_EVENTS = {
  sOn: { key: 'ann', label: '着陸アナウンス' },
  ann: { key: 'sOn', label: 'ベルトサイン点灯' },
};

/** 入力欄に最初に入れる時刻 */
function initialEventTime(flight, event, pair) {
  const recorded = effectiveEvent(flight, event.key)?.t ?? (pair && flight.man?.[pair.key]?.t);
  if (recorded != null) return recorded;
  if (isActive(flight)) return Date.now();
  const scheduled = event.arrival ? flight.sta : flight.std;
  return scheduled ?? Date.parse(`${flight.date}T03:00Z`);
}

export function openTimeDialog(key) {
  const flight = currentFlight();
  const event = getEvent(key);
  const pair = PAIRED_EVENTS[key];
  const timeZone = timeZoneOf(airportOnSide(flight, event.arrival));
  const manualTime = flight.man?.[key]?.t;
  const importedTime = flight.imp?.[key]?.t;
  const initialTime = initialEventTime(flight, event, pair);
  const initialValue = toLocalIso(initialTime, timeZone);

  const pairOption = pair
    ? `<label class="row" style="font-size:16px;color:var(--ink);margin-top:12px"><input type="checkbox" id="both-events" ${isSignOnWithAnnouncement(flight) ? 'checked' : ''} style="width:24px;min-height:24px;margin:0"> ${pair.label}も同じ時刻にする</label>`
    : '';
  const clearButton = manualTime != null ? '<button id="dialog-clear">時刻を消す</button>' : '';
  const fr24Note =
    importedTime != null && manualTime != null
      ? `<p class="muted" style="margin-top:14px">時刻を消すと、FR24の ${toHHMM(importedTime, eventTimeZone(flight, event))} を表示します。</p>`
      : '';
  openDialog(`<h3>${event.label}</h3>
    <label>${escapeHtml(airportOnSide(flight, event.arrival))}の現地時刻（${formatUtcOffset(initialTime, timeZone)}）<input type="datetime-local" id="time-input" value="${initialValue}"></label>
    ${pairOption}
    <div class="row"><button class="primary" id="dialog-ok">保存</button>${clearButton}${CANCEL_BUTTON}</div>
    ${fr24Note}`);

  byId('dialog-ok').onclick = () => {
    const value = byId('time-input').value;
    if (!value) return;
    const isBoth = byId('both-events')?.checked;
    closeDialog();
    // 変えていなければ、ボタンで記録した秒を残す
    const isUnchanged = manualTime != null && value === initialValue;
    if (isUnchanged && !isBoth) return;
    const t = isUnchanged ? manualTime : fromLocalIso(value, timeZone);
    const keys = isBoth ? [key, pair.key] : [key];
    changeFlight(
      flight,
      (f) => {
        f.man ||= {};
        for (const k of keys) f.man[k] = { ...f.man[k], t };
        unskip(f, ...keys);
      },
      `${event.label}を保存しました`,
    );
  };
  onDialogButton('dialog-clear', () =>
    changeFlight(
      flight,
      (f) => {
        delete f.man[key];
      },
      `${event.label}の時刻を消しました`,
    ),
  );
}

// ---- 時刻つきメモ

const LOG_KINDS = [
  ['', 'メモ'],
  ['sOn', 'ベルトサイン 一時点灯'],
  ['sOff', 'ベルトサイン 再消灯'],
];

/** 一時点灯・再消灯のメモの定型文。logKind が判別に使うので変えない */
export const TEMPORARY_SIGN_TEXT = {
  sOn: 'Seat Belt Sign On（一時点灯）',
  sOff: 'Seat Belt Sign Off（再消灯）',
};

function updateLog(log, { kind, text, t }) {
  log.s = text;
  // 種別のない以前のメモは、定型文から分かる種別と違うときだけ k を書く
  if (kind !== logKind({ ...log, k: undefined }) || log.k != null) log.k = kind;
  if (t != null) log.t = t;
}

/** isNew は、いま追加したばかりのメモか */
export function openLogDialog(id, { isNew = false } = {}) {
  const flight = currentFlight();
  const log = flight.log.find((item) => item.id === id);
  const timeZone = timeZoneAt(flight, log.t);
  const initialValue = toLocalIso(log.t, timeZone);
  const kindOption = ([kind, label]) =>
    `<option value="${kind}" ${logKind(log) === kind ? 'selected' : ''}>${label}</option>`;
  openDialog(`<h3>時刻つきメモ</h3>
    <label>内容<input id="log-text" value="${escapeHtml(log.s)}" autocomplete="off" placeholder="機内アナウンス、揺れなど"></label>
    <label style="margin-top:12px">種別<select id="log-kind">${LOG_KINDS.map(kindOption).join('')}</select></label>
    <label style="margin-top:12px">時刻（${formatUtcOffset(log.t, timeZone)}）<input type="datetime-local" id="time-input" value="${initialValue}"></label>
    <div class="row"><button class="primary" id="dialog-ok">保存</button><button class="danger" id="dialog-clear">${isNew ? '取り消す' : '削除'}</button>${isNew ? '' : CANCEL_BUTTON}</div>`);

  const readInputs = () => {
    const kind = byId('log-kind').value;
    const value = byId('time-input').value;
    const isTimeChanged = value && value !== initialValue;
    return {
      kind,
      text: byId('log-text').value.trim() || TEMPORARY_SIGN_TEXT[kind] || '',
      t: isTimeChanged ? fromLocalIso(value, timeZone) : null,
    };
  };
  const save = (values) =>
    changeFlight(
      flight,
      (f) => {
        const target = f.log.find((item) => item.id === id);
        if (target) updateLog(target, values);
      },
      'メモを保存しました',
    );
  const remove = () =>
    changeFlight(
      flight,
      (f) => {
        f.log = f.log.filter((item) => item.id !== id);
      },
      'メモを削除しました',
    );
  onDialogButton('dialog-ok', save, readInputs);
  onDialogButton('dialog-clear', remove);

  byId('log-text').onkeydown = (event) => {
    // 変換を確定するEnterでは保存しない（isComposing が false になる環境では keyCode が229）
    const isConverting = event.isComposing || event.keyCode === 229;
    if (event.key !== 'Enter' || isConverting) return;
    event.preventDefault();
    byId('dialog-ok').click();
  };
  byId('log-text').focus();
}

// ---- 案内

export function openImportDialog() {
  openDialog(`<h3>取り込む</h3>
    <div class="import-options">
      <button data-action="pickTrackFile">${icon('to')}<span>CSV / KMLファイル<small>Flightradar24の航跡データ</small></span></button>
      <button data-action="openPaste">${icon('log')}<span>メモ帳のテキスト<small>貼り付けて時刻を読み取ります</small></span></button>
    </div>
    <div class="row">${CANCEL_BUTTON}</div>`);
}

// アーティファクト版は圏外で開き直せないので、手順が違う
const ARTIFACT_GUIDE = [
  '<b>搭乗前：</b>通信のあるうちにこの画面を開き、予備のひな形をメモ帳に貼っておく',
  '<b>機内：</b>画面を開いたまま、ボタンで記録する。通信は不要',
  '<b>画面が閉じて開けないとき：</b>メモ帳のひな形に時刻を書く',
  '<b>到着後：</b>この画面を開けば自動で同期。メモ帳に書いた分は「メモ帳から入力」に貼り付ける',
];
const PWA_GUIDE = [
  '<b>搭乗前：</b>通信のあるうちに一度開いておく',
  '<b>機内：</b>機内モードのまま開き、ボタンで記録する',
  '<b>メモ帳に書いたとき：</b>到着後に「メモ帳から入力」へ貼り付ける',
];

export function openOfflineGuide() {
  const steps = window.claude ? ARTIFACT_GUIDE : PWA_GUIDE;
  const warning = window.claude
    ? '<p class="alert" style="font-size:14px">通信がない間は、再読み込みしたりアプリを終了したりしないでください。再表示できません。</p>'
    : '';
  openDialog(`<h3>機内Wi-Fiがないとき</h3>
    <ol>${steps.map((step) => `<li>${step}</li>`).join('')}</ol>
    ${warning}
    <div class="row" style="margin-top:10px"><button data-action="copyTemplate">ひな形をコピー</button><button class="link" data-action="openPaste">メモ帳から入力</button><button data-action="closeDialog">閉じる</button></div>`);
}

/** クリップボードを使えないときに、手で選んでコピーしてもらう */
export function openCopyDialog(text) {
  openDialog(`<h3>テキスト</h3>
    <textarea rows="14" readonly id="copy-text">${escapeHtml(text)}</textarea>
    <div class="row"><button data-action="closeDialog">閉じる</button></div>`);
  byId('copy-text').select();
}
