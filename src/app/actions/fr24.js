// FR24のCSV / KMLの取り込みと削除
import { timeZoneOf } from '../../core/airports.js';
import { parseTrackFile } from '../../core/fr24.js';
import { DAY, toLocalIso } from '../../core/time.js';
import { confirmAction, openImportDialog } from '../dialogs.js';
import { byId, scrollToTop } from '../dom.js';
import { changeFlight, saveFlight } from '../flight-edit.js';
import { createId, liveFlights, timeFromSchedule, usedTrackIds } from '../flight-store.js';
import { draw, openView, setFlightView } from '../navigation.js';
import { currentFlight, state } from '../state.js';
import { removeTracks } from '../sync.js';
import { showToast } from '../toast.js';
import { listTracks, writeTrack } from '../track-store.js';

/** 取り込み先の候補。1日以内の便から、便名、区間、時刻の近さの順に選ぶ */
function findTargetFlight({ no, dep, arr, summary }) {
  const matchScore = (flight) => {
    const isSameNumber = flight.no === no || (no && flight.op === no);
    const isSameRoute = flight.dep === dep && flight.arr === arr;
    return (isSameNumber ? 2 : 0) + (isSameRoute ? 1 : 0);
  };
  const candidates = liveFlights()
    .map((flight) => ({
      flight,
      distance: timeFromSchedule(flight, summary.t0),
      score: matchScore(flight),
    }))
    .filter(({ score, distance }) => score && distance < DAY)
    .sort((a, b) => b.score - a.score || a.distance - b.distance);
  return candidates[0]?.flight;
}

export async function readTrackFile(file) {
  try {
    const imported = parseTrackFile(await file.text(), file.name);
    state.pendingImport = {
      ...imported,
      returnTo: state.currentId,
      targetId: state.currentId || findTargetFlight(imported)?.id || '',
    };
    state.view = 'review';
    draw();
    scrollToTop();
  } catch (error) {
    showToast(error.message || '読み取れませんでした');
  }
}

/** 全点の航跡を端末に保存し、そのIDを返す。保存できなければ null */
async function storeFullTrack(fullTrack) {
  const id = createId();
  try {
    await writeTrack(id, fullTrack);
    return id;
  } catch {
    return null;
  }
}

async function applyImport() {
  const imported = state.pendingImport;
  if (!imported || imported.isApplying) return;
  const { dep, arr, no, events, summary, fullTrack } = imported;
  if (!state.flights[imported.targetId] && (!dep || !arr)) {
    showToast('空港を判別できません。先にフライトを追加してください');
    return;
  }

  imported.isApplying = true;
  const trackId = await storeFullTrack(fullTrack);
  if (state.pendingImport !== imported || state.view !== 'review') return; // 待つ間に取りやめた
  const warning = trackId ? '' : '。全点の航跡は端末に保存できませんでした';
  const setImport = (flight) => {
    flight.imp = events;
    flight.trk = trackId ? { ...summary, id: trackId } : summary;
  };

  const target = state.flights[imported.targetId];
  if (target) {
    setFlightView(target.id, 'sum');
    changeFlight(target, setImport, `取り込みました${warning}`);
    scrollToTop();
    return;
  }
  const date = toLocalIso(summary.t0, timeZoneOf(dep)).slice(0, 10);
  const flight = { id: createId(), date, no, dep, arr, std: null, sta: null, man: {} };
  setImport(flight);
  saveFlight(flight);
  openView('show', flight.id);
  showToast(`フライトを追加しました${warning}`);
}

const clearImport = (flight) => {
  delete flight.imp;
  delete flight.trk;
};

async function removeAllTracks(usedIds) {
  const stored = await listTracks().catch(() => []);
  await removeTracks([...new Set([...usedIds, ...stored.map(({ id }) => id)])]);
}

export const fr24Actions = {
  chooseImport: openImportDialog,
  pickTrackFile() {
    byId('track-file').value = '';
    byId('track-file').click();
  },
  applyImport,
  removeImport: () => changeFlight(currentFlight(), clearImport, 'FR24データを削除しました'),

  purgeTracks() {
    const usedIds = usedTrackIds();
    confirmAction({
      title: 'FR24データをすべて削除',
      body: '全フライトから、取り込んだ時刻と航跡を消します。手入力の記録は残ります。',
      button: '削除',
      run() {
        for (const flight of liveFlights().filter((f) => f.trk)) {
          clearImport(flight);
          saveFlight(flight);
        }
        removeAllTracks(usedIds);
        draw();
        showToast('削除しました');
      },
    });
  },
};
