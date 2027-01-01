// アイコン（24×24）。色は currentColor で描く

// 離着陸はヘッダーの飛行機と同じ形
const planeIcon = (rotation) =>
  `<path d="M3 21.5h18"/><g transform="translate(12 12) rotate(${rotation}) scale(.44)" fill="currentColor" stroke="none"><path d="M-22-13h5l6 8h22c6 0 11 2 12 4c-1 3-6 4-12 4h-25c-3 0-5-2-6-6z"/><path d="M-3 0h9l-10 9h-6z"/></g>`;

const ICONS = {
  // イベント（キーは core/flight.js の EVENTS と同じ）
  to: planeIcon(-24),
  ldg: planeIcon(18),
  sOn: '<path d="M1 12h6M17 12h6"/><rect x="7" y="6.5" width="10" height="11" rx="2"/><path d="M12 10v4"/>',
  sOff: '<path d="M1 15h4M19 9h4M11 11H7a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h4M13 5h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4"/>',
  ann: '<path d="M3 9.5v5h4l8 4.5V5L7 9.5z" fill="currentColor"/><path d="M18 9a4.5 4.5 0 0 1 0 6M20.5 6.5a8 8 0 0 1 0 11"/>',
  log: '<path d="M5 3h14v18H5zM8.5 8h7M8.5 12h7M8.5 16h4"/>',

  // 操作
  plus: '<path d="M12 4v16M4 12h16"/>',
  import: '<path d="M12 3v11M7.5 10l4.5 4.5 4.5-4.5M4 15v5h16v-5"/>',
  export: '<path d="M12 14.5V3.5M7.5 8L12 3.5 16.5 8M4 15v5h16v-5"/>',
  pin: '<path d="M12 21.5s-7-6.6-7-11.7a7 7 0 0 1 14 0c0 5.1-7 11.7-7 11.7z"/><circle cx="12" cy="9.8" r="2.3"/>',
  copy: '<path d="M8.5 8.5h12v12h-12zM15.5 8.5v-5h-12v12h5"/>',
  pen: '<path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14 6.5L17.5 10"/>',
  trash: '<path d="M4 6.5h16M9 6.5v-3h6v3M6 6.5l1 14h10l1-14M10 10.5v6M14 10.5v6"/>',
  unlink: '<path d="M3 21.5h18M5 4l14 14M19 4L5 18"/>',
  expand: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
};

export const icon = (name, attributes = '') =>
  `<svg viewBox="0 0 24 24" ${attributes} fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

/** 位置（core/positions.js の mark）のアイコン。一時点灯のメモはベルトサインにする */
export const markIcon = (mark, attributes) =>
  icon(mark.key === 'log' ? mark.logKind || 'log' : mark.key, attributes);

/** 並べて使う操作ボタン（アイコン＋短い名前）。名前を略したときは attributes に aria-label をつける */
export const toolbarButton = (action, iconName, label, attributes = '') =>
  `<button data-action="${action}" ${attributes}>${icon(iconName)}<span>${label}</span></button>`;
