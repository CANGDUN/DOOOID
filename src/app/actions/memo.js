// メモ帳との受け渡し
import { flightToText, memoTemplate, parseMemo } from '../../core/memo.js';
import { minutesBetween } from '../../core/time.js';
import { byId, scrollToTop } from '../dom.js';
import { changeFlight, saveFlight } from '../flight-edit.js';
import { createId, liveFlights } from '../flight-store.js';
import { draw, openView, setFlightView } from '../navigation.js';
import { copyText } from '../output.js';
import { currentFlight, state } from '../state.js';
import { showToast } from '../toast.js';

/** メモを読み、入力先の便（targetId）を決める。開いている便がなければ、日付と便名で探す */
function readMemoText(text) {
  const result = parseMemo(text, currentFlight());
  if (!Object.keys(result.events).length && !result.logs.length) {
    throw Error('時刻が見つかりませんでした。');
  }
  if (state.currentId) return { ...result, targetId: state.currentId };

  const { date, no } = result.header;
  const target = liveFlights().find((flight) => flight.date === date && flight.no === no);
  if (!target) return { ...result, targetId: '' };
  return { ...parseMemo(text, target), targetId: target.id };
}

function mergeEvents(flight, events, shouldOverwrite) {
  flight.man ||= {};
  for (const [key, { t, x }] of Object.entries(events)) {
    const current = flight.man[key];
    const canReplace = shouldOverwrite && minutesBetween(current?.t, t);
    if (current?.t == null || canReplace) flight.man[key] = { ...current, t };
    if (x && (!current?.x || shouldOverwrite)) flight.man[key].x = x;
  }
}

/** メモの内容を便に入れる。今の記録は、shouldOverwrite のときだけ置き換える */
function mergeMemo(flight, { events, header, reason, skipped, logs }, shouldOverwrite) {
  mergeEvents(flight, events, shouldOverwrite);
  for (const key of ['reg', 'type', 'seat', 'op']) {
    if (header[key] && !flight[key]) flight[key] = header[key];
  }
  flight.std ??= header.std;
  flight.sta ??= header.sta;
  if (reason && !flight.why) flight.why = reason;
  flight.skip = [...new Set([...(flight.skip || []), ...skipped])].filter(
    (key) => flight.man[key]?.t == null,
  );
  for (const log of logs) {
    const isRecorded = (flight.log || []).some(
      (item) => minutesBetween(item.t, log.t) === 0 && item.s === log.s,
    );
    if (isRecorded) continue;
    flight.log ||= [];
    flight.log.push({ id: createId(), ...log });
  }
}

export const memoActions = {
  copyFlight: () => copyText(flightToText(currentFlight()), 'コピーしました'),
  copyTemplate: () =>
    copyText(memoTemplate(currentFlight()), 'ひな形をコピーしました。メモ帳に貼ってください'),

  readMemo() {
    const text = byId('memo-text').value;
    state.memo = { text, result: null };
    try {
      state.memo.result = readMemoText(text);
      draw();
    } catch (error) {
      draw();
      byId('memo-error').textContent = error.message;
    }
  },

  applyMemo() {
    const { result } = state.memo;
    const shouldOverwrite = Boolean(byId('overwrite')?.checked);
    const merge = (flight) => mergeMemo(flight, result, shouldOverwrite);
    state.memo = {};

    const target = state.flights[result.targetId];
    if (target) {
      setFlightView(target.id, 'det');
      changeFlight(target, merge, 'メモから入力しました');
      scrollToTop();
      return;
    }
    const { date, no, dep, arr } = result.base;
    const flight = { id: createId(), date, no, dep, arr, std: null, sta: null, man: {} };
    merge(flight);
    saveFlight(flight);
    openView('show', flight.id, 'sum');
    showToast('フライトを追加しました');
  },
};
