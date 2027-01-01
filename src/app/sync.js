// Claudeのアーティファクトとして開いたときの、データ領域への同期
// 通常のブラウザ（PWA）では window.claude がなく、端末内の保存だけで動く

import { DAY } from '../core/time.js';
import { isValidTrack } from '../core/track.js';
import { byId } from './dom.js';
import {
  clone,
  fullTrackId,
  isMemoryOnly,
  liveFlights,
  persistFlights,
  usedTrackIds,
} from './flight-store.js';
import { draw } from './navigation.js';
import { state } from './state.js';
import { deleteTracks, listTracks, markTrackSent, readTrack, writeTrack } from './track-store.js';

const REQUEST_TIMEOUT_MS = 20_000;
const RETRY_DELAY_MS = 15_000;

let database = null;
const pendingFlightIds = new Set();

export const isSyncConnected = () => Boolean(database);

const flightDocument = (id) => database.doc(`flights/${id}`);
const trackDocument = (id) => database.doc(`tracks/${id}`);

const withTimeout = (promise) =>
  Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(reject, REQUEST_TIMEOUT_MS, Error('timeout'));
    }),
  ]);

// ---- 状態の表示

/** [CSSのクラス, 文] */
function syncStatus() {
  if (isMemoryOnly()) {
    return ['bad', '端末に保存できません。時刻はメモ帳にも控えてください'];
  }
  if (!navigator.onLine) return ['off', 'オフライン。記録はこの端末に保存しています'];
  if (!window.claude) return ['ok', 'この端末に保存しています'];
  if (!database) return ['off', '記録はこの端末に保存しています（同期は未接続）'];
  if (pendingFlightIds.size) {
    return ['off', `この端末に保存済み。同期待ち ${pendingFlightIds.size}便`];
  }
  return ['ok', '保存・同期済み'];
}

export function showSyncStatus() {
  const element = byId('sync-status');
  if (element) [element.className, element.textContent] = syncStatus();
}

// ---- 便

let isPushingFlights = false;

export function queueFlight(id) {
  pendingFlightIds.add(id);
  pushFlights();
}

export async function pushFlights() {
  if (!database || isPushingFlights) return;
  isPushingFlights = true;
  try {
    while (pendingFlightIds.size) {
      const [id] = pendingFlightIds;
      const sentVersion = state.flights[id].u;
      await withTimeout(flightDocument(id).set(clone(state.flights[id])));
      // 送っている間に書き換えられていたら、もう一度送る
      if (state.flights[id].u === sentVersion) pendingFlightIds.delete(id);
    }
  } catch {
    setTimeout(pushFlights, RETRY_DELAY_MS);
  } finally {
    isPushingFlights = false;
    showSyncStatus();
  }
  if (!pendingFlightIds.size) pushTracks();
}

// ---- 全点の航跡

let isPushingTracks = false;
let shouldPushTracksAgain = false;

async function pushTrack(id) {
  const record = await readTrack(id);
  if (!record) return;
  try {
    await withTimeout(trackDocument(id).set(record.d));
    await markTrackSent(id, record);
  } catch (error) {
    // 大きすぎて受け付けられない航跡は、端末とバックアップにだけ残す
    if (error?.code !== 'invalid_argument') throw error;
  }
}

/** フライトを送り終えてから航跡を送る。失敗した分は次に開いたときに送り直す */
async function pushTracks() {
  if (!database) return;
  if (isPushingTracks) {
    shouldPushTracksAgain = true;
    return;
  }
  isPushingTracks = true;
  try {
    const used = usedTrackIds();
    for (const { id, isSent } of await listTracks()) {
      if (!isSent && used.has(id)) await pushTrack(id);
    }
  } catch {
    // 次に開いたときに送り直す
  } finally {
    isPushingTracks = false;
    if (shouldPushTracksAgain) {
      shouldPushTracksAgain = false;
      pushTracks();
    }
  }
}

/** 全点の航跡。端末になければデータ領域から読む。なければ null */
export async function fetchTrack(id) {
  const local = await readTrack(id).catch(() => null);
  if (local) return local.d;
  if (!database) return null;
  try {
    const snapshot = await withTimeout(trackDocument(id).get());
    if (!snapshot.exists) return null;
    const track = clone(snapshot.data());
    if (!isValidTrack(track)) return null;
    writeTrack(id, track, { sent: true }).catch(() => {});
    return track;
  } catch {
    return null;
  }
}

/** 便の全点の航跡。ない便は null */
export async function fetchFlightTrack(flight) {
  const id = fullTrackId(flight);
  return id ? fetchTrack(id) : null;
}

export async function removeTracks(ids) {
  if (!ids.length) return;
  await deleteTracks(ids).catch(() => {});
  if (!database) return;
  for (const id of ids) await withTimeout(trackDocument(id).delete()).catch(() => {});
}

/**
 * どの便からも使われていない航跡を片づける。
 * 「元に戻す」や別タブの取り込みに備えて1日は残す
 */
async function removeUnusedTracks() {
  if (!liveFlights().length) return;
  try {
    const tracks = await listTracks();
    const used = usedTrackIds();
    const isUnused = ({ id, savedAt }) => !used.has(id) && savedAt < Date.now() - DAY;
    await removeTracks(tracks.filter(isUnused).map(({ id }) => id));
  } catch {
    // 次に開いたときにやり直す
  }
}

// ---- 接続

let hasCleanedUp = false;

function isEditing() {
  const isInputView = ['edit', 'paste', 'review'].includes(state.view);
  const isTyping = /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '');
  return isInputView || byId('dialog').open || isTyping;
}

/** データ領域の変化を受け取る。便ごとに、更新時刻（u）が新しいほうを残す */
function receiveFlights(snapshot) {
  let hasChanged = false;
  const remoteVersions = new Map();
  for (const document of snapshot.docs) {
    const remote = clone(document.data());
    const local = state.flights[document.id];
    remoteVersions.set(document.id, remote.u || 0);
    if (!local || (remote.u || 0) > (local.u || 0)) {
      state.flights[document.id] = remote;
      hasChanged = true;
    }
  }

  if (!snapshot.metadata?.fromCache) {
    for (const [id, flight] of Object.entries(state.flights)) {
      if (!remoteVersions.has(id) || flight.u > remoteVersions.get(id)) pendingFlightIds.add(id);
    }
    pushFlights();
    if (!hasCleanedUp) {
      hasCleanedUp = true;
      removeUnusedTracks();
    }
  }
  if (hasChanged) {
    persistFlights();
    if (!isEditing()) draw();
  }
}

export async function connectSync() {
  if (!window.claude?.use) {
    removeUnusedTracks();
    return;
  }
  try {
    database = await window.claude.use('db');
  } catch {
    // つながらなくても端末内の保存で動く
  }
  if (!database) return;
  database.collection('flights').onSnapshot(receiveFlights, () => {});
  if (state.view === 'list') draw();
  showSyncStatus();
}
