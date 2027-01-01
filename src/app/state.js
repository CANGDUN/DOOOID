// 画面全体で共有する状態

const GRAPH_BASE_KEY = 'dooid.base';

function loadGraphBase() {
  try {
    return localStorage.getItem(GRAPH_BASE_KEY) === 'ldg' ? 'ldg' : 'to';
  } catch {
    return 'to';
  }
}

export const state = {
  /** すべての便。{ [id]: 便 }。削除した便も del: 1 をつけて残す（同期のため） */
  flights: {},

  /** 開いている画面。views/index.js のキー */
  view: 'list',
  /** 便の画面のタブ。'rec'（記録中）/ 'sum'（概要）/ 'det'（詳細） */
  tab: 'sum',
  /** 開いている便のID */
  currentId: null,

  /** 編集画面の入力欄の値 */
  form: {},
  /** メモ帳から入力。text は貼り付けた文字、result は読み取った結果 */
  memo: {},
  /** 取り込みの確認中のFR24データ */
  pendingImport: null,

  /** 地図・グラフ・一覧で選んでいるイベントの番号。なければ -1 */
  selectedMark: -1,
  /** 便の地図に出している航跡。{ key, isFull, points, marks } か、読み込み中の { loadingKey } */
  flightTrack: {},
  /** 空港ごとの記録の条件。{ code, arrival, kind, runway, returnTo, records } */
  airportQuery: {},
  /** 空港ごとの記録で読み込んだ航跡。trackKey(便) → 点の配列 */
  trackCache: new Map(),
  /** 高度グラフと一覧の時間の基準。'to'（離陸から）/ 'ldg'（着陸まで） */
  graphBase: loadGraphBase(),
};

export const currentFlight = () => state.flights[state.currentId];

export function setGraphBase(key) {
  state.graphBase = key;
  try {
    localStorage.setItem(GRAPH_BASE_KEY, key);
  } catch {
    // 保存できなくても、この画面の間は効く
  }
}

/** Claudeのアーティファクトで、ページの更新をまたいで画面を引き継ぐための控え。キーは変えない */
export function saveSnapshot() {
  try {
    window.claude?.hot?.snapshot(() => ({
      view: state.view === 'review' ? 'list' : state.view,
      pst: { txt: state.memo.text },
      tab: state.tab,
      cur: state.currentId,
      form: state.form,
    }));
  } catch {
    // 控えを取れなくても動作には影響しない
  }
}

export function restoreSnapshot(snapshot) {
  if (!snapshot?.view) return;
  state.view = snapshot.view;
  state.currentId = snapshot.cur;
  state.tab = snapshot.tab || 'sum';
  state.form = snapshot.form || {};
  state.memo = { text: snapshot.pst?.txt };
}
