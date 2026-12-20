# 仕様メモ

## 記録する項目

時刻はすべてUTCのミリ秒で保存し、表示するときに空港の現地時刻へ変換します。出発側の項目は出発地、到着側の項目は到着地（ダイバート時は実際の到着地）の時刻で表示します。

| キー | 表示名 | 側 | 補足 |
|---|---|---|---|
| `brd` | Boarding | 出発 | |
| `door` | Door Closed | 出発 | |
| `off` | Off-block | 出発 | Spot |
| `taxi` | Taxi Start | 出発 | |
| `to` | Takeoff | 出発 | RWY |
| `sOff` | Seat Belt Sign Off | 出発 | |
| `sOn` | Seat Belt Sign On | 到着 | 着陸まで続く点灯。揺れで先に点いた場合も含む |
| `ann` | Landing Announcement | 到着 | 10,000 ft付近の着陸準備アナウンス |
| `ldg` | Landing | 到着 | RWY |
| `on` | On-block | 到着 | Spot |
| `open` | Door Open | 到着 | |

- 一時的に点いて消えたベルトサインは、時刻つきメモ（`log`）に残します。
- `sOn` と `ann` が同じ時刻なら、コピー用テキストでは1行にまとめます。
- 記録しなかった項目は `skip` に入れます。

## フライトのデータ

```js
{
  id, date,            // date は出発地の現地日付 YYYY-MM-DD
  no, op,              // 便名、運航便名（共同運航）
  dep, arr, act,       // IATA。act はダイバート先
  st,                  // '' | 'div' | 'rtn' | 'cnl'
  std, sta,            // 予定時刻（UTCミリ秒）
  reg, type, seat, why, note,
  man: { [キー]: { t, x } },   // 手入力。x は Spot / RWY
  imp: { [キー]: { t, x, e } },// FR24から。e=1 は地上の動きからの推定
  trk,                 // 間引いた航跡
  log: [{ id, t, s }], // 時刻つきメモ
  skip: [キー],
  u                    // 最終更新（同期用）
}
```

## 優先順位

1. 手入力（`man`）
2. FR24のCSV / KMLから取り込んだ値（`imp`）
3. 未記録

取り込みで手入力を上書きすることはありません。

## 見込み

同じ出発地・到着地（方向も同じ）の、その便より前の記録だけを使います。ダイバート、引き返し、欠航は除きます。

| 記録済み | 足すもの | 出すもの |
|---|---|---|
| Landing | Taxi In | On-block |
| Takeoff | Flight Time | Landing |
| Off-block | Block Time | On-block |

1件なら前回の値、2件なら2回分の幅、3件以上なら中央値で出します。

## 保存

- ブラウザの `localStorage`（キー `flightlog.v1`）。改名前からのキーなので変えないこと。
- バックアップは `{ app: 'flightlog', v: 1, flights: [...] }` のJSON。読み込みもこの形を前提にしています。
- Claudeのアーティファクトとして開いたときは、`window.claude` 経由でデータ領域にも同期します。通常のPWAでは使いません。

## Flightradar24

利用規約上、ログイン情報を使った自動取得はしません。本人が手動でダウンロードしたCSV / KMLだけを読み込みます。
