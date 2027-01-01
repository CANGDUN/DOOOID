// 画面下の短い知らせ
import { byId, escapeHtml } from './dom.js';

const DURATION_MS = 4000;
const DURATION_WITH_UNDO_MS = 9000;

let undoAction = null;
let timer;

const hide = () => {
  byId('toast').className = '';
};

export function showToast(message, undo = null) {
  undoAction = undo;
  const button = undo ? '<button class="link" data-action="undo">元に戻す</button>' : '';
  byId('toast').innerHTML = `<span>${escapeHtml(message)}</span>${button}`;
  byId('toast').className = 'visible';
  clearTimeout(timer);
  timer = setTimeout(hide, undo ? DURATION_WITH_UNDO_MS : DURATION_MS);
}

export function undoLast() {
  const undo = undoAction;
  undoAction = null;
  hide();
  undo?.();
}
