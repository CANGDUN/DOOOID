// 便の読み書き（localStorage）。キーと形は変えない（docs/spec.md）
import { state } from './state.js';

const STORAGE_KEY = 'flightlog.v1';

/** 端末に保存できず、記録がメモリにしかない状態か */
let memoryOnly = false;
export const isMemoryOnly = () => memoryOnly;

export function loadFlights() {
  try {
    state.flights = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    state.flights = {};
  }
}

export function persistFlights() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.flights));
    memoryOnly = false;
  } catch {
    memoryOnly = true;
  }
}

export const clone = (value) => JSON.parse(JSON.stringify(value));

export const createId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const scheduledTime = (flight) => flight.std ?? Date.parse(flight.date);

/** 削除していない便（新しい順） */
export const liveFlights = () =>
  Object.values(state.flights)
    .filter((flight) => !flight.del)
    .sort((a, b) => scheduledTime(b) - scheduledTime(a));

/** 取り込んだ航跡の時刻と、便の予定（なければ日付）の差 */
export const timeFromSchedule = (flight, t) => Math.abs(t - scheduledTime(flight));

const isTrackId = (id) => typeof id === 'string' && /^[\w-]{1,40}$/.test(id);

/** 便の全点の航跡のID。なければ null */
export const fullTrackId = (flight) => (isTrackId(flight.trk?.id) ? flight.trk.id : null);

/** いずれかの便が使っている航跡のID */
export const usedTrackIds = () => new Set(liveFlights().map(fullTrackId).filter(Boolean));

/** 読み込んだ航跡を見分けるキー。取り込み直すと変わる */
export const trackKey = (flight) =>
  `${flight.id}/${flight.trk?.id || `${flight.trk?.t0}-${flight.trk?.n}`}`;
