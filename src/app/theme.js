// 表示（ダーク・ライト）の切り替え
import { byId } from './dom.js';
import { showToast } from './toast.js';

const STORAGE_KEY = 'dooid.mode';
const DARK_SCHEME = matchMedia('(prefers-color-scheme:dark)');

const MODES = {
  auto: {
    label: '端末の設定に合わせる',
    next: 'dark',
    icon: '<path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/>',
  },
  dark: {
    label: 'ダーク',
    next: 'light',
    icon: '<path d="M15 3.5a8.5 8.5 0 1 0 5.5 13A7 7 0 0 1 15 3.5z" fill="currentColor"/>',
  },
  light: {
    label: 'ライト',
    next: 'auto',
    icon: '<circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  },
};

function loadMode() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return Object.hasOwn(MODES, saved) ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

let mode = loadMode();

/** 端末のステータスバーの色を、ヘッダーに合わせる */
function updateThemeColor() {
  const meta = document.querySelector('meta[name=theme-color]');
  if (!meta) return;
  const { colorScheme } = getComputedStyle(document.documentElement);
  const isDark = colorScheme.startsWith('dark') || (mode === 'auto' && DARK_SCHEME.matches);
  meta.content = isDark ? '#111111' : '#ffd200';
}

function applyMode() {
  const root = document.documentElement;
  if (mode === 'auto') delete root.dataset.mode;
  else root.dataset.mode = mode;

  const { label, icon } = MODES[mode];
  const button = byId('theme-toggle');
  button.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${icon}</svg>`;
  button.setAttribute('aria-label', `表示：${label}（押すと切り替え）`);
  button.title = label;
  updateThemeColor();
}

function switchMode() {
  mode = MODES[mode].next;
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // 保存できなくても、この画面の間は効く
  }
  applyMode();
  showToast(`表示：${MODES[mode].label}`);
}

export function startTheme() {
  byId('theme-toggle').onclick = switchMode;
  DARK_SCHEME.addEventListener?.('change', applyMode);
  applyMode();
}
