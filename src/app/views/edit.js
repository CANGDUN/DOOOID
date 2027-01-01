// 便の追加・編集
import { AIRCRAFT_TYPES, findAircraftType } from '../../core/aircraft-types.js';
import { listAirports } from '../../core/airports.js';
import { actualArrival, STATUS_LABELS } from '../../core/flight.js';
import { escapeHtml, setHeader } from '../dom.js';
import { liveFlights } from '../flight-store.js';
import { state } from '../state.js';

const CODE_INPUT = 'autocapitalize="characters" autocorrect="off" spellcheck="false"';
const AIRPORT_INPUT = `${CODE_INPUT} list="airport-options"`;

/** 空港の候補。よく使う空港、国内、その他の順 */
function airportOptions() {
  const counts = {};
  for (const flight of liveFlights()) {
    for (const code of [flight.dep, actualArrival(flight)]) counts[code] = (counts[code] || 0) + 1;
  }
  const groupOf = ({ iata, timeZone }) => {
    if (counts[iata]) return 0;
    return timeZone === 'Asia/Tokyo' ? 1 : 2;
  };
  return listAirports()
    .sort((a, b) => groupOf(a) - groupOf(b) || (counts[b.iata] || 0) - (counts[a.iata] || 0))
    .map(
      ({ iata, icao, name }) =>
        `<option value="${iata}">${escapeHtml(`${icao} / ${name}`)}</option>`,
    )
    .join('');
}

/** 機種の候補。同じ機体記号で前に入れたもの、自分の記録にあるもの（新しい順）、主な現役機種の順 */
export function aircraftTypeOptions(registration) {
  const reg = (registration || '').trim().toUpperCase();
  const flights = liveFlights().filter((flight) => flight.type);
  const sameAircraft = flights.filter((flight) => reg && flight.reg === reg);
  const names = new Set([
    ...[...sameAircraft, ...flights].map(({ type }) => findAircraftType(type) || type),
    ...AIRCRAFT_TYPES.map(({ name }) => name),
  ]);
  const codesOf = (name) => AIRCRAFT_TYPES.find((type) => type.name === name)?.codes ?? [];
  return [...names]
    .map((name) => `<option value="${escapeHtml(name)}">${codesOf(name).join(' / ')}</option>`)
    .join('');
}

const field = (name, label, placeholder = '', attributes = '') =>
  `<label>${label}<input id="field-${name}" data-field="${name}" value="${escapeHtml(state.form[name])}" placeholder="${placeholder}" autocomplete="off" ${attributes}></label>`;

const statusOption = ([status, label]) =>
  `<option value="${status}" ${state.form.st === status ? 'selected' : ''}>${label}</option>`;

export function editView() {
  const { form } = state;
  setHeader(`<button class="link" data-action="back">戻る</button>
    <h1>${state.currentId ? 'フライトを編集' : 'フライトを追加'}</h1>`);
  return `<form id="flight-form" style="padding-top:20px;display:grid;gap:14px">
    <div class="two-columns">
      ${field('date', '出発日（現地）', '', 'type="date" required')}
      ${field('no', '便名', 'XX5678', `${CODE_INPUT} required`)}
      ${field('dep', '出発地', 'HND', `${AIRPORT_INPUT} required`)}
      ${field('arr', '到着地', 'CTS', `${AIRPORT_INPUT} required`)}
      ${field('std', 'STD（出発地の時刻）', '', 'type="time"')}
      ${field('sta', 'STA（到着地の時刻）', '', 'type="time"')}
      ${field('reg', '機体記号', 'JA000J', CODE_INPUT)}
      ${field('type', '機種', 'B787-9', `${CODE_INPUT} list="type-options"`)}
      <datalist id="type-options">${aircraftTypeOptions(form.reg)}</datalist>
      ${field('seat', '座席', '12A', CODE_INPUT)}
      ${field('op', '運航便名（共同運航）', '', CODE_INPUT)}
      <label>運航結果<select id="field-st" data-field="st"><option value="">通常</option>${Object.entries(STATUS_LABELS).map(statusOption).join('')}</select></label>
      <div id="actual-arrival" ${form.st === 'div' ? '' : 'hidden'}>${field('act', '実際の到着地', '', AIRPORT_INPUT)}</div>
    </div>
    <datalist id="airport-options">${airportOptions()}</datalist>
    <p id="form-error" class="alert" role="alert"></p>
    <button class="primary">保存</button>
  </form>`;
}
