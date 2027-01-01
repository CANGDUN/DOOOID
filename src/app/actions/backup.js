// バックアップの書き出しと読み込み。形は変えない（docs/spec.md）
import { isValidTrack } from '../../core/track.js';
import { byId } from '../dom.js';
import { saveFlight } from '../flight-edit.js';
import { clone, liveFlights, usedTrackIds } from '../flight-store.js';
import { draw } from '../navigation.js';
import { saveJsonFile } from '../output.js';
import { state } from '../state.js';
import { fetchTrack, pushFlights } from '../sync.js';
import { showToast } from '../toast.js';
import { readTrack, writeTrack } from '../track-store.js';
import { today } from './navigate.js';

async function exportBackup() {
  const flights = clone(liveFlights());
  const tracks = {};
  let missing = 0;
  for (const id of usedTrackIds()) {
    const track = await fetchTrack(id);
    if (track) tracks[id] = track;
    else missing++;
  }
  const message = missing
    ? `書き出しました。全点の航跡${missing}件は読み出せず、含まれていません`
    : '書き出しました';
  const data = JSON.stringify({ app: 'flightlog', v: 1, flights, tracks });
  await saveJsonFile(`DOOOID_${today()}.json`, data, message);
}

const isValidFlight = ({ id, date }) => /^[\w-]{1,40}$/.test(id) && /^\d{4}-\d\d-\d\d$/.test(date);

/** 端末にないか、バックアップのほうが新しい便だけを読み込む。読み込んだ件数を返す */
function restoreFlights(flights) {
  let count = 0;
  for (const flight of flights.filter(isValidFlight)) {
    const current = state.flights[flight.id];
    if (current && !current.del && !((flight.u || 0) > current.u)) continue;
    saveFlight(flight);
    count++;
  }
  return count;
}

/** 便が使っている航跡のうち、端末にないものを読み込む */
async function restoreTracks(tracks) {
  let restored = 0;
  let failed = 0;
  for (const id of usedTrackIds()) {
    if (!Object.hasOwn(tracks, id) || !isValidTrack(tracks[id])) continue;
    try {
      if (await readTrack(id)) continue;
      await writeTrack(id, tracks[id]);
      restored++;
    } catch {
      failed++;
    }
  }
  return { restored, failed };
}

export async function restoreBackup(file) {
  try {
    const backup = JSON.parse(await file.text());
    if (backup.app !== 'flightlog' || !Array.isArray(backup.flights)) {
      throw Error('invalid backup');
    }
    const count = restoreFlights(backup.flights);
    // tracks がない以前のバックアップも読む
    const hasTracks = backup.tracks && typeof backup.tracks === 'object';
    const { restored, failed } = await restoreTracks(hasTracks ? backup.tracks : {});
    pushFlights();
    draw();
    const messages = [
      `${count}件を読み込みました`,
      restored && `全点の航跡は${restored}件`,
      failed && `航跡${failed}件は保存できませんでした`,
    ];
    showToast(messages.filter(Boolean).join('。'));
  } catch {
    showToast('このアプリのバックアップではないようです');
  }
}

export const backupActions = {
  exportBackup,
  pickBackupFile() {
    byId('backup-file').value = '';
    byId('backup-file').click();
  },
};
