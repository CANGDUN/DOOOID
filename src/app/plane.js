// ヘッダーの飛行機。便の状況で位置と姿勢が変わる
import { timeZoneOf } from '../core/airports.js';
import { toHHMM } from '../core/time.js';
import { byId } from './dom.js';
import { flightPhase, flightProgress, nearerAirport } from './flight-progress.js';

const PHASE_LABELS = {
  parked: '駐機中',
  pushback: 'プッシュバック中',
  taxi: '地上走行中',
  climb: '上昇中',
  cruise: '巡航中',
  descent: '降下中',
  landed: '着陸後の地上走行中',
  arrived: '到着',
  done: '記録完了',
  cancelled: '欠航',
};
const AIRBORNE_PHASES = ['climb', 'cruise', 'descent'];
const GROUND_PHASES = ['parked', 'pushback', 'taxi', 'landed', 'arrived', 'cancelled'];

// 位置と傾き。飛行中は左右の範囲の中を、飛んだ割合に応じて進む
const PLACEMENTS = {
  parked: { x: 30, y: 40, rotation: 0 },
  cancelled: { x: 30, y: 40, rotation: 0 },
  pushback: { x: 26, y: 40, rotation: 0 },
  taxi: { x: 44, y: 40, rotation: 0 },
  climb: { range: [40, 62], y: 25, rotation: -16 },
  cruise: { range: [54, 106], y: 18, rotation: 0 },
  descent: { range: [92, 116], y: 25, rotation: 10 },
  landed: { x: 112, y: 40, rotation: 0 },
  arrived: { x: 122, y: 40, rotation: 0 },
  done: { x: 75, y: 18, rotation: 0 },
  route: { x: 75, y: 18, rotation: 0 },
};

function placePlane(flight, phase) {
  const { x, range, y, rotation } = PLACEMENTS[phase];
  if (!range) return { x, y, rotation };
  const [min, max] = range;
  const flown = 40 + flightProgress(flight) * 70;
  return { x: Math.min(max, Math.max(min, flown)), y, rotation };
}

const NIGHT_SKY =
  '<path d="M138 4a7 7 0 1 0 6 11a8 8 0 0 1-6-11z" fill="currentColor"/><circle cx="22" cy="10" r="1.3"/><circle cx="34" cy="5" r="1"/><circle cx="121" cy="7" r="1"/>';
const DAY_SKY =
  '<path d="M10 14a5 5 0 0 1 9-3a4 4 0 0 1 7 3zM128 10a4 4 0 0 1 7-2a3 3 0 0 1 5 2z" fill="#fff"/>';
const TUG =
  '<path d="M50 45v-6h5v-4h6v10z" fill="#c4161c"/><circle cx="53" cy="45" r="2.2"/><circle cx="59" cy="45" r="2.2"/>';
const WHEELS =
  '<path d="M-5 3v2M14 3v2" stroke="currentColor" stroke-width="1.6"/><circle cx="-5" cy="5.4" r="1.9"/><circle cx="14" cy="5.4" r="1.9"/>';

function sky(flight) {
  const hour = Number(toHHMM(Date.now(), timeZoneOf(nearerAirport(flight))).slice(0, 2));
  return hour >= 18 || hour < 5 ? NIGHT_SKY : DAY_SKY;
}

const boardingBridge = (x) =>
  `<path d="M${x + 11} 47V33h-4v-4h9v18z" fill="#fff" stroke="currentColor" stroke-width="1.5"/>`;

function ground(isOnGround) {
  const dash = isOnGround ? '' : 'stroke-dasharray="3 6"';
  return `<path d="M4 47H146" stroke="currentColor" stroke-width="2.5" ${dash} stroke-linecap="round"/>`;
}

function aircraft(phase, { x, y, rotation }) {
  const className = phase === 'cruise' ? 'bobbing' : '';
  const opacity = phase === 'cancelled' ? 'opacity=".35"' : '';
  return `<g id="aircraft" transform="translate(${x} ${y}) rotate(${rotation})"><g class="${className}" ${opacity}>
    <path d="M-22-13h5l6 8h22c6 0 11 2 12 4c-1 3-6 4-12 4h-25c-3 0-5-2-6-6z" fill="currentColor"/>
    <path d="M-3 0h9l-10 8h-5z" fill="currentColor" class="plane-wing" stroke-width="1.2"/>
    <path d="M14-2h4l2 2h-6z" class="plane-window"/>
    ${GROUND_PHASES.includes(phase) ? WHEELS : ''}
  </g></g>`;
}

/** phase を省くと便の状況に合わせる。路線の画面では 'route' を渡す */
export function planeSvg(flight, phase = flightPhase(flight)) {
  const placement = placePlane(flight, phase);
  const isReturning =
    flight.st === 'rtn' && [...AIRBORNE_PHASES, 'landed', 'arrived'].includes(phase);
  const isOnGround = GROUND_PHASES.includes(phase) && phase !== 'cancelled';
  return `<svg id="plane" data-phase="${phase}" viewBox="0 0 150 50" role="img" aria-label="${PHASE_LABELS[phase] || '路線'}">
    <g${isReturning ? ' transform="matrix(-1 0 0 1 150 0)"' : ''}>
      ${AIRBORNE_PHASES.includes(phase) ? sky(flight) : ''}
      ${ground(isOnGround)}
      ${phase === 'pushback' ? TUG : ''}
      ${phase === 'parked' || phase === 'arrived' ? boardingBridge(placement.x) : ''}
      ${aircraft(phase, placement)}
    </g>
  </svg>`;
}

/** 飛行中の飛行機を、時間に合わせて少しずつ進める */
export function advancePlane(flight) {
  const phase = byId('plane')?.dataset.phase;
  if (!flight || !AIRBORNE_PHASES.includes(phase)) return;
  const { x, y, rotation } = placePlane(flight, phase);
  byId('aircraft').setAttribute('transform', `translate(${x.toFixed(1)} ${y}) rotate(${rotation})`);
}
