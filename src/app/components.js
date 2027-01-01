// 複数の画面で使うHTMLの部品
import { formatClock, formatDuration, minutesBetween } from '../core/time.js';
import { markIcon } from './icons.js';

/** flightStats の項目ごとの書き方 */
export const statFormatter = (statKey) =>
  statKey === 'blockTime' || statKey === 'flightTime' ? formatClock : formatDuration;

/** 「1:05〜1:20」。同じ値なら1つだけ */
export function formatRange({ min, max }, format = formatDuration) {
  const from = format(min);
  const to = format(max);
  return from === to ? from : `${from}〜${to}`;
}

/** 符号つきの差。「+5分」「-3分」、同じなら「一致」 */
export function formatDifference(from, to) {
  const minutes = minutesBetween(from, to);
  return minutes ? `${minutes > 0 ? '+' : ''}${minutes}分` : '一致';
}

/**
 * 集計の数値。3件以上なら中央値と範囲、2件なら範囲、1件ならその値。
 * summary は summarize の結果（なければ null）、unit は後ろにつける単位
 */
export function statTile(label, summary, format, unit = '') {
  if (!summary) return `<div><span>${label}</span><b>—</b></div>`;
  const { count, median } = summary;
  const range = formatRange(summary, format) + unit;
  const hasMedian = count > 2;
  return `<div>
    <span>${label}${hasMedian ? '（中央値）' : ''}</span>
    <b class="${count === 2 ? 'small' : ''}">${hasMedian ? format(median) + unit : range}</b>
    <small>${hasMedian ? `${range}、` : ''}${count}件</small>
  </div>`;
}

/** 便の概要の数値 */
export const valueTile = (label, value, note = '') =>
  `<div><span>${label}</span><b>${value}</b>${note}</div>`;

/** 「、」でつなぐ。空の項目は除く */
export const joinPhrases = (...phrases) => phrases.filter(Boolean).join('、');

/** 一覧の1行の中身。title と detail はエスケープ済みの文字列を渡す */
export const markRowContent = ({ mark, title, detail, time, isFr24 = false }) =>
  `<i>${markIcon(mark)}</i><span>${title}<small>${detail}</small></span><b class="time ${isFr24 ? 'fr24' : ''}">${time}</b>`;

/** 押すと地図とグラフで選ばれる、イベントの1行 */
export function markRow({ index, isSelected, ...content }) {
  return `<button class="mark-row${isSelected ? ' selected' : ''}" data-action="selectMark" data-index="${index}" aria-pressed="${isSelected}">${markRowContent(content)}</button>`;
}

/** 切り替えボタンの1つ */
export const segmentButton = ({ action, key, isPressed, label, isDisabled = false }) =>
  `<button data-action="${action}" data-key="${key}" aria-pressed="${isPressed}" ${isDisabled ? 'disabled' : ''}>${label}</button>`;
