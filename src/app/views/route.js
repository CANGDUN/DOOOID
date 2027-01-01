// 同じ路線の過去の便
import { flightStats, STATUS_LABELS } from '../../core/flight.js';
import { flightOrderTime, sameRouteFlights, summarizeStat } from '../../core/history.js';
import { formatClock, formatDuration } from '../../core/time.js';
import { statFormatter, statTile } from '../components.js';
import { escapeHtml, formatDate, setHeader } from '../dom.js';
import { liveFlights } from '../flight-store.js';
import { planeSvg } from '../plane.js';
import { currentFlight } from '../state.js';

const TILES = [
  ['Block Time', 'blockTime'],
  ['Flight Time', 'flightTime'],
  ['Taxi Out', 'taxiOut'],
  ['Taxi In', 'taxiIn'],
];

function flightItem(flight) {
  const { blockTime, flightTime, taxiOut, taxiIn } = flightStats(flight);
  const times = `Block ${formatClock(blockTime)}　Flight ${formatClock(flightTime)}　Taxi ${formatDuration(taxiOut)} / ${formatDuration(taxiIn)}`;
  const detail = flight.st ? `${STATUS_LABELS[flight.st]}（集計に含めません）` : times;
  return `<button class="flight-item" data-action="openFlight" data-id="${escapeHtml(flight.id)}">
    <span class="row"><b style="font-size:19px">${formatDate(flight.date)}</b><span>${escapeHtml(flight.no)}${flight.type ? ` · ${escapeHtml(flight.type)}` : ''}</span></span>
    <span class="muted">${detail}</span>
  </button>`;
}

export function routeView() {
  const flight = currentFlight();
  const flights = sameRouteFlights(flight, liveFlights()).sort(
    (a, b) => flightOrderTime(b) - flightOrderTime(a),
  );
  setHeader(`<button class="link" data-action="back">概要に戻る</button>
    <div class="route-title"><span>${escapeHtml(flight.dep)}</span>${planeSvg(flight, 'route')}<span>${escapeHtml(flight.arr)}</span></div>
    <p><b>この路線の記録</b>　${flights.length}件</p>`);

  const tiles = TILES.map(([label, statKey]) =>
    statTile(label, summarizeStat(flights, statKey), statFormatter(statKey)),
  );
  return `<div class="stats two">${tiles.join('')}</div>
    <h2>過去の便</h2>
    ${flights.map(flightItem).join('')}
    <p class="muted" style="margin-top:14px">復路は別の路線として集計します。</p>`;
}
