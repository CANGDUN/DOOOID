// 画面全体のイベントの受け口。ボタンは data-action、入力欄は id や data-* で見分ける
import { findAircraftType } from '../core/aircraft-types.js';
import { findAirportCode } from '../core/airports.js';
import { timeZoneAt } from '../core/flight.js';
import { flightMarks } from '../core/positions.js';
import { toHHMM } from '../core/time.js';
import { locate } from '../core/track.js';
import { restoreBackup } from './actions/backup.js';
import { submitFlightForm } from './actions/edit.js';
import { readTrackFile } from './actions/fr24.js';
import { ACTIONS } from './actions/index.js';
import { updateAirportQuery } from './actions/navigate.js';
import { altitudeOverlay, altitudeProfile, profileCursor } from './charts.js';
import { closeDialog } from './dialogs.js';
import { byId, formatAltitude } from './dom.js';
import { saveFlight } from './flight-edit.js';
import { trackKey } from './flight-store.js';
import { selectMark, updateMapView } from './map-controller.js';
import { draw } from './navigation.js';
import { currentFlight, state } from './state.js';
import { pushFlights, showSyncStatus } from './sync.js';
import { aircraftTypeOptions } from './views/edit.js';
import { relativeTime } from './views/map.js';

function handleClick({ target }) {
  if (target.closest('.maplibregl-ctrl')) return;
  const button = target.closest('[data-action]');
  if (!button) return;
  if (button.closest('dialog')) closeDialog();
  ACTIONS[button.dataset.action]?.(button.dataset);
}

// ---- 入力欄

function handleInput({ target }) {
  if (target.id === 'memo-text') state.memo.text = target.value;
  const { field } = target.dataset;
  if (!field) return;
  state.form[field] = target.value;
  if (field === 'reg') byId('type-options').innerHTML = aircraftTypeOptions(target.value);
  if (field === 'st') byId('actual-arrival').hidden = target.value !== 'div';
}

/** 候補のある欄では、別の書き方（ICAOコード、地名、機種コード）を正式なものに直す */
function normalizeInput(input, findName) {
  const name = findName(input.value);
  if (!name) return;
  input.value = name;
  state.form[input.dataset.field] = name;
}

const CHANGE_HANDLERS_BY_ID = {
  'import-target'(select) {
    state.pendingImport.targetId = select.value;
    draw();
  },
  'airport-select'(select) {
    const { kind } = state.airportQuery;
    updateAirportQuery({
      code: select.value,
      runway: null,
      kind: kind === 'temporary' ? null : kind,
    });
  },
  'runway-select'(select) {
    updateAirportQuery({ runway: select.value === '*' ? null : select.value.slice(1) });
  },
};

const CHANGE_HANDLERS_BY_LIST = {
  'airport-options': (input) => normalizeInput(input, findAirportCode),
  'type-options': (input) => normalizeInput(input, findAircraftType),
};

/** 遅延理由・メモ（data-text）と、Spot・RWY（data-detail）は、入力したらすぐ保存する */
function saveFlightInput(input) {
  const flight = currentFlight();
  const { text, detail } = input.dataset;
  if (!flight || !(text || detail)) return;
  if (text) {
    flight[text] = input.value;
  } else {
    flight.man ||= {};
    flight.man[detail] = { ...flight.man[detail], x: input.value.trim().toUpperCase() };
  }
  saveFlight(flight);
}

function handleChange({ target }) {
  const handler = CHANGE_HANDLERS_BY_ID[target.id] ?? CHANGE_HANDLERS_BY_LIST[target.list?.id];
  if (handler) handler(target);
  else saveFlightInput(target);
}

const handleFile =
  (read) =>
  ({ target }) => {
    const file = target.files[0];
    if (file) read(file);
  };

// ---- グラフ

/** 高度のグラフに触れた位置の、時刻と高度を表示する */
function handlePointerMove({ target, clientX }) {
  const svg = target.closest?.('#altitude-profile');
  const { points } = state.flightTrack;
  if (!svg || state.view !== 'map' || !points) return;
  const flight = currentFlight();
  const { t, path } = profileCursor(svg, clientX, points);
  const position = locate(points, t);
  if (!position) return;
  byId('graph-cursor').setAttribute('d', path);
  byId('graph-readout').textContent = [
    formatAltitude(position.alt),
    toHHMM(t, timeZoneAt(flight, t)),
    relativeTime(flight, t),
  ]
    .filter(Boolean)
    .join('　');
}

let lastWidth = 0;

/** 画面の幅が変わったら、グラフだけ描き直す */
function handleResize() {
  const width = document.documentElement.clientWidth;
  if (width === lastWidth) return;

  const overlay = byId('altitude-overlay');
  const profile = byId('altitude-profile');
  const flight = currentFlight();
  if (overlay) {
    const { records, arrival } = state.airportQuery;
    overlay.outerHTML = altitudeOverlay(records, arrival);
    selectMark(state.selectedMark);
  } else if (profile && flight?.trk && state.flightTrack.key === trackKey(flight)) {
    const { points } = state.flightTrack;
    profile.outerHTML = altitudeProfile(flight, points, flightMarks(flight, points));
    selectMark(state.view === 'map' ? state.selectedMark : -1);
  } else {
    return;
  }
  lastWidth = width;
}

// ---- 通信

function handleOnline() {
  pushFlights();
  showSyncStatus();
  updateMapView();
}

function handleBeforeUnload(event) {
  // アーティファクト版は圏外で開き直せないので、閉じる前に確かめる
  if (!navigator.onLine && window.claude) event.preventDefault();
}

export function startListeners() {
  document.addEventListener('click', handleClick);
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);
  document.addEventListener('submit', (event) => {
    event.preventDefault();
    submitFlightForm();
  });
  document.addEventListener('pointermove', handlePointerMove);
  byId('track-file').addEventListener('change', handleFile(readTrackFile));
  byId('backup-file').addEventListener('change', handleFile(restoreBackup));
  addEventListener('resize', handleResize);
  addEventListener('online', handleOnline);
  addEventListener('offline', showSyncStatus);
  addEventListener('beforeunload', handleBeforeUnload);
}
