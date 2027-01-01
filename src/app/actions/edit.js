// 便の追加・編集・削除
import { findAircraftType } from '../../core/aircraft-types.js';
import { findAirportCode } from '../../core/airports.js';
import { resolveSchedule } from '../../core/flight.js';
import { byId } from '../dom.js';
import { changeFlight, saveFlight } from '../flight-edit.js';
import { createId } from '../flight-store.js';
import { openView } from '../navigation.js';
import { currentFlight, state } from '../state.js';

const FORM_FIELDS = [
  'date',
  'no',
  'dep',
  'arr',
  'std',
  'sta',
  'reg',
  'type',
  'seat',
  'op',
  'st',
  'act',
];

const toAirportCode = (input) => (findAirportCode(input) || input).toUpperCase();
const toFlightNumber = (input) => input.toUpperCase().replace(/\s/g, '');

function readForm() {
  const values = Object.fromEntries(
    FORM_FIELDS.map((name) => [name, (byId(`field-${name}`).value || '').trim()]),
  );
  return {
    ...values,
    no: toFlightNumber(values.no),
    op: toFlightNumber(values.op),
    dep: toAirportCode(values.dep),
    arr: toAirportCode(values.arr),
    act: values.st === 'div' ? toAirportCode(values.act) : '',
    reg: values.reg.toUpperCase(),
    type: findAircraftType(values.type) || values.type,
  };
}

export function submitFlightForm() {
  const values = readForm();
  const airports = [values.dep, values.arr];
  if (values.st === 'div') airports.push(values.act);
  if (!airports.every((code) => /^[A-Z]{3}$/.test(code))) {
    byId('form-error').textContent =
      '空港を特定できません。候補から選ぶか、3文字のIATAコードで入力してください。';
    return;
  }

  const { date, dep, arr } = values;
  const [std, sta] = resolveSchedule(date, values.std, values.sta, dep, arr);
  const existing = currentFlight() || { id: createId(), man: {} };
  const flight = { ...existing, ...values, std, sta };
  saveFlight(flight);
  state.form = {};
  openView('show', flight.id);
}

export const editActions = {
  deleteFlight: () =>
    changeFlight(
      currentFlight(),
      (flight) => {
        flight.del = 1;
      },
      'フライトを削除しました',
    ),
};
