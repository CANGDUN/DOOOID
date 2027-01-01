// 画面の移動と、表示の条件の切り替え
import { timeZoneOf } from '../../core/airports.js';
import { pad2, toLocalClock } from '../../core/time.js';
import { openOfflineGuide } from '../dialogs.js';
import { scrollToTop } from '../dom.js';
import { selectMark } from '../map-controller.js';
import { focusMark } from '../map-renderer.js';
import { draw, openView } from '../navigation.js';
import { currentFlight, setGraphBase, state } from '../state.js';

/** 端末の日付。「YYYY-MM-DD」 */
export function today() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function goBack() {
  const { view, currentId, airportQuery, pendingImport } = state;
  if (view === 'apt' && state.flights[airportQuery.returnTo]) {
    openView('map', airportQuery.returnTo);
  } else if ((view === 'edit' || view === 'paste') && currentId) {
    openView('show', currentId, state.tab);
  } else if (view === 'route' || view === 'map') {
    openView('show', currentId, 'sum');
  } else if (view === 'review' && pendingImport?.returnTo) {
    openView('show', pendingImport.returnTo);
  } else {
    openView('list');
  }
}

function openMap() {
  state.selectedMark = -1;
  // 概要の航跡しかなければ、全点の航跡を読み直してみる
  if (!state.flightTrack.isFull) state.flightTrack = {};
  openView('map', state.currentId);
}

/** 空港ごとの記録の条件を変えて描き直す */
export function updateAirportQuery(changes) {
  state.selectedMark = -1;
  state.airportQuery = { ...state.airportQuery, ...changes };
  draw();
}

export const navigateActions = {
  back: goBack,
  openFlight: ({ id }) => openView('show', id),
  openRoute: () => openView('route', state.currentId),
  openMap,
  openPaste() {
    state.memo = {};
    openView('paste', state.view === 'show' ? state.currentId : null);
  },
  showOfflineGuide: openOfflineGuide,

  newFlight() {
    state.form = { date: today() };
    openView('edit');
  },

  editFlight() {
    const flight = currentFlight();
    const { man, imp, trk, log, ...fields } = flight;
    const clock = (t, airport) => (t != null ? toLocalClock(t, timeZoneOf(airport)) : '');
    state.form = {
      ...fields,
      std: clock(flight.std, flight.dep),
      sta: clock(flight.sta, flight.arr),
    };
    openView('edit', state.currentId);
  },

  selectTab({ key }) {
    state.tab = key;
    draw();
    scrollToTop();
  },

  selectMark({ index }) {
    const selected = Number(index);
    if (state.view === 'show') {
      openMap();
      state.selectedMark = selected;
      draw();
      return;
    }
    selectMark(selected === state.selectedMark ? -1 : selected); // もう一度押すと選択を外す
    focusMark(state.selectedMark);
  },

  selectGraphBase({ key }) {
    setGraphBase(key);
    draw();
  },

  /** 一覧からは前回の条件で、便の地図からはその空港を開く */
  openAirport({ code, side }) {
    state.selectedMark = -1;
    state.airportQuery = code
      ? { code, arrival: side === 'arrival', returnTo: state.currentId }
      : { ...state.airportQuery, returnTo: null };
    openView('apt');
  },

  selectAirportSide: ({ key }) =>
    updateAirportQuery({ arrival: key === 'arrival', runway: null, kind: null }),
  selectAirportKind: ({ key }) => updateAirportQuery({ kind: key }),
};
