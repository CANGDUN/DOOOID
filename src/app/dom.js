// 画面の要素とHTML文字列の小さな道具

export const byId = (id) => document.getElementById(id);

/** HTML文字列に入れる値は、必ずこれを通す */
export const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const setHeader = (html) => {
  byId('header-content').innerHTML = html;
};

export const scrollToTop = () => scrollTo(0, 0);

export const formatDate = (date) => date.replace(/-/g, '/');

/** 高度は100 ft単位に丸める */
export const roundAltitude = (feet) => Math.round(feet / 100) * 100;
export const formatAltitude = (feet) => `${roundAltitude(feet).toLocaleString()} ft`;
