// 開いている間、1秒ごとに進める表示
import { airportOnSide, eventTimeZone, getEvent } from '../core/flight.js';
import { pad2, toLocalClock } from '../core/time.js';
import { byId } from './dom.js';
import { advancePlane } from './plane.js';
import { currentFlight } from './state.js';

/** 記録ボタンの時計。「12:34:56（HND）」 */
function updateRecordClock(flight) {
  const clock = byId('record-clock');
  if (!clock || !flight) return;
  const event = getEvent(byId('record-button').dataset.key);
  const now = Date.now();
  const seconds = pad2(new Date(now).getUTCSeconds());
  const time = toLocalClock(now, eventTimeZone(flight, event));
  clock.textContent = `${time}:${seconds}（${airportOnSide(flight, event.arrival)}）`;
}

export function updateLiveParts() {
  const flight = currentFlight();
  advancePlane(flight);
  updateRecordClock(flight);
}
