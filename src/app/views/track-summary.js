// 便の概要に出す、小さな地図と高度のグラフ
import { flightMarks } from '../../core/positions.js';
import { trackPoints } from '../../core/track.js';
import { altitudeProfile, sketch } from '../charts.js';
import { trackKey } from '../flight-store.js';
import { state } from '../state.js';

/** 触れると詳しい地図を開く。地図を読み込むまでは略図を出す */
export const mapPreview = (points, marks, options) =>
  `<div id="map" class="compact" data-action="openMap">${sketch(points, marks, options)}</div>
  <p id="map-note" class="muted" role="status"></p>`;

export function trackSummary(flight) {
  const isLoaded = state.flightTrack.key === trackKey(flight);
  const points = isLoaded ? state.flightTrack.points : trackPoints(flight.trk);
  const marks = flightMarks(flight, points);
  return mapPreview(points, marks) + altitudeProfile(flight, points, marks);
}
