// 全点の航跡の保存（IndexedDB）。キーは便の trk.id
// 取り込みのたびに新しいIDで書き、あとから中身を変えない
// 1件の形は { d: 航跡, at: 保存時刻, s: 1ならデータ領域へ送信済み }

const DATABASE = 'dooid';
const STORE = 'tracks';
const TIMEOUT_MS = 8000;

let connection = null;

function openDatabase() {
  connection ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        connection = null;
      };
      database.onclose = () => {
        connection = null;
      };
      resolve(database);
    };
  });
  return connection;
}

/** operation(store) を実行し、書き込みの完了（oncomplete）まで待つ */
async function runTransaction(mode, operation) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    const request = operation(transaction.objectStore(STORE));
    const fail = () => reject(transaction.error || Error('abort'));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = fail;
    transaction.onabort = fail;
  });
}

/** 応答がないまま画面を止めないよう、時間を区切る */
async function run(mode, operation) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('timeout')), TIMEOUT_MS);
  });
  try {
    return await Promise.race([runTransaction(mode, operation), timeout]);
  } catch (error) {
    connection = null;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export const readTrack = (id) => run('readonly', (store) => store.get(id));

export const writeTrack = (id, track, { sent = false } = {}) =>
  run('readwrite', (store) => store.put({ d: track, at: Date.now(), s: sent ? 1 : 0 }, id));

export const markTrackSent = (id, record) =>
  run('readwrite', (store) => store.put({ ...record, s: 1 }, id));

export const deleteTracks = (ids) =>
  run('readwrite', (store) => {
    for (const id of ids) store.delete(id);
  });

/** 保存している航跡の一覧（中身は含めない） */
export async function listTracks() {
  const tracks = [];
  await run('readonly', (store) => {
    store.openCursor().onsuccess = (event) => {
      const cursor = event.target.result;
      if (!cursor) return;
      const { at, s } = cursor.value;
      tracks.push({ id: cursor.key, savedAt: at, isSent: Boolean(s) });
      cursor.continue();
    };
  });
  return tracks;
}
