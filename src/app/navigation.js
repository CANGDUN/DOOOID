// 画面の切り替え
import { scrollToTop } from './dom.js';
import { isActive } from './flight-progress.js';
import { state } from './state.js';

let drawView = () => {};

/** 描画の実体は main.js が登録する（画面と操作が互いに import しないようにするため） */
export const setDrawView = (fn) => {
  drawView = fn;
};

/** 今の状態で画面全体を描き直す */
export const draw = () => drawView();

export function openView(view, flightId = null, tab = null) {
  state.view = view;
  state.currentId = flightId;
  if (view === 'show') state.tab = tab || (isActive(state.flights[flightId]) ? 'rec' : 'sum');
  draw();
  scrollToTop();
}

/** 便を変更したあとに描き直せるよう、画面だけ切り替えておく */
export function setFlightView(flightId, tab) {
  state.view = 'show';
  state.currentId = flightId;
  state.tab = tab;
}
