// 便の保存と変更
import { clone, isMemoryOnly, persistFlights } from './flight-store.js';
import { draw } from './navigation.js';
import { state } from './state.js';
import { queueFlight, showSyncStatus } from './sync.js';
import { showToast } from './toast.js';

export function saveFlight(flight) {
  flight.u = Date.now();
  state.flights[flight.id] = flight;
  persistFlights();
  queueFlight(flight.id);
  showSyncStatus();
  if (isMemoryOnly()) showToast('端末に保存できません。バックアップを取ってください');
}

/** mutate(flight) で便を書き換えて保存し、描き直す。message があれば「元に戻す」つきで知らせる */
export function changeFlight(flight, mutate, message) {
  const before = clone(flight);
  mutate(flight);
  saveFlight(flight);
  draw();
  if (!message) return;
  showToast(message, () => {
    saveFlight(before);
    draw();
  });
}

/** 飛ばした印（skip）を外す */
export const unskip = (flight, ...keys) => {
  flight.skip = (flight.skip || []).filter((key) => !keys.includes(key));
};
