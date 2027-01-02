// アプリの起動
import airportsUrl from '../airports.json?url';
import { setAirports } from '../core/airports.js';
import { byId } from './dom.js';
import { loadFlights } from './flight-store.js';
import { startListeners } from './listeners.js';
import { updateLiveParts } from './live-update.js';
import { updateMapView } from './map-controller.js';
import { draw, setDrawView } from './navigation.js';
import { connectDownloads } from './output.js';
import { registerServiceWorker } from './pwa.js';
import { currentFlight, restoreSnapshot, saveSnapshot, state } from './state.js';
import { connectSync, showSyncStatus } from './sync.js';
import { startTheme } from './theme.js';
import { showToast } from './toast.js';
import { VIEWS } from './views/index.js';

const LIVE_UPDATE_INTERVAL_MS = 1000;

function drawView() {
  const flight = currentFlight();
  if (state.currentId && (!flight || flight.del)) {
    state.view = 'list';
    state.currentId = null;
  }
  byId('app').innerHTML = VIEWS[state.view]();
  updateMapView();
  showSyncStatus();
  updateLiveParts();
  saveSnapshot();
}

async function loadAirports() {
  try {
    const response = await fetch(airportsUrl);
    setAirports(await response.json());
  } catch {
    showToast('空港データを読み込めません。通信のある場所で開き直してください');
  }
}

async function start(snapshot) {
  restoreSnapshot(snapshot);
  await loadAirports();
  draw();
  connectDownloads();
  connectSync();
}

loadFlights();
setDrawView(drawView);
startTheme();
startListeners();
registerServiceWorker();
setInterval(updateLiveParts, LIVE_UPDATE_INTERVAL_MS);

// アーティファクト版では、ページが更新される前の画面を引き継ぐ
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start);
else start(hot?.data);
