// テストの共通部品。個人の記録は使わず、架空の便と合成した航跡だけで確かめる
import { readFileSync } from 'node:fs';
import { setAirports } from '../src/core/airports.js';

export const MINUTE = 60_000;
export const utc = (iso) => Date.parse(iso);

export const readJson = (path) =>
  JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

export const loadAirports = () => setAirports(readJson('src/airports.json'));

const HANEDA = [35.5494, 139.7798];
const ITAMI = [34.7855, 135.4382];

/** HNDからITMへの合成航跡（FR24のCSVと同じ列）。endSpeed は最後の点の速度 */
export function createTrackCsv({ endSpeed = 0 } = {}) {
  const start = utc('2026-12-01T00:00Z') / 1000;
  const rows = ['Timestamp,UTC,Callsign,Position,Altitude,Speed,Direction'];
  const add = (seconds, [lat, lon], altitude, speed, direction) =>
    rows.push(
      `${start + seconds},x,XXX100,"${lat.toFixed(5)},${lon.toFixed(5)}",${altitude},${speed},${direction}`,
    );

  // 駐機
  for (let s = 0; s < 300; s += 30) add(s, HANEDA, 0, 0, 0);
  // 地上走行
  for (let s = 300; s < 900; s += 30) {
    add(s, [HANEDA[0] + (s - 300) * 2e-6, HANEDA[1]], 0, 15, 0);
  }
  // 飛行
  for (let i = 0; i <= 40; i++) {
    const ratio = i / 40;
    const position = HANEDA.map((from, axis) => from + (ITAMI[axis] - from) * ratio);
    add(960 + i * 90, position, Math.round(Math.sin(ratio * Math.PI) * 30000) + 100, 250, 255);
  }
  // 着陸後
  for (let s = 0; s <= 300; s += 30) {
    const speed = s === 300 ? endSpeed : 12;
    add(4590 + s, [ITAMI[0], ITAMI[1] + s * 2e-6], 0, speed, 90);
  }
  return rows.join('\n');
}
