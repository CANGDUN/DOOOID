# CLAUDE.md

DOOOID は、乗客がドアクローズからドアオープンまでの時刻を記録する個人用フライトログ（オフライン対応のPWA）です。作者本人が使うためのもので、画面の文言は日本語、航空用語は英語表記です。

項目・データ形式・計算ルールの詳細は `docs/spec.md` を見てください。

## コマンド

```sh
npm test        # src/core/ のテスト（node:test、外部パッケージなし）
npm run lint    # Biomeで書き方を確認
npm run fix     # Biomeで整形し、直せるものを直す
npm run build   # Viteで dist/ を作る（PWA一式。sw.js もここで生成）
npm run dev     # http://localhost:8000 で表示。保存すると自動で反映（Service Workerなし）
npm run serve   # ビルドして http://localhost:8000 で確認（公開時と同じ形。圏外の動作も確認できる）
npm run airports  # src/airports.json を作り直す（ネット接続とuvが必要）
```

Nodeはmiseで固定（`mise.toml`）。ビルドはVite、整形とLintはBiome。アプリ本体の依存パッケージは地図のMapLibreだけです。ほかのライブラリを足す前に相談してください。

## 構成

Viteでまとめて配るESモジュール。importは相対パスで、拡張子まで書く。`src/core/` はNodeのテストからそのまま読むので、`?url` や `import.meta.env` などVite専用の書き方を使わない。

- `src/core/` 計算と解析。**DOMに依存させない**（テストからimportする）。KMLを読む `DOMParser` だけが例外
  - `flight.js` イベントの定義と1便の記録の読み方、`history.js` 過去の集計と見込み、`memo.js` メモ帳との受け渡し
  - `fr24.js` CSV / KMLの解析と推定、`track.js` 航跡の形式と補間、`positions.js` イベントの位置と空港ごとの記録
  - `time.js` `geo.js` `airports.js` `aircraft-types.js` `airlines.js` 時刻・距離・コードの変換
- `src/app/` 画面・操作・保存。起動は `main.js`
  - `state.js` 画面全体の状態。`navigation.js` の `draw()` で今の状態から描き直す
  - `views/` 画面ごとに本文のHTML文字列を返す関数。値は必ず `escapeHtml()` を通す
  - `actions/` ボタンの操作。`data-action` 属性の名前と、`actions/index.js` の `ACTIONS` のキーで結びつける。入力欄は `listeners.js`
  - `flight-store.js` 便の保存（localStorage）、`flight-edit.js` 変更と「元に戻す」、`sync.js` アーティファクト版の同期
  - `track-store.js` 全点の航跡の保存（IndexedDB）。フライト側は `trk.id` だけを持つ
  - `map-renderer.js` MapLibreで描く部分（地図を出すときだけ読み込む）、`map-controller.js` 画面に合わせた地図の出し分け。使えないときは `charts.js` の `sketch()` が略図を出す
- `index.html` 画面の枠。`public/` そのまま配るファイル（アイコン、マニフェスト、ライセンス）。`src/fonts/` 書体
- `src/styles/` CSS。`base.css` に色の変数と要素の基本を置く
- `vite.config.js` ビルドと開発用サーバーの設定。`build.target` を下げるとCSSの `light-dark()` が変換されてテーマが壊れる
- `tools/vite-service-worker.js` ビルドの最後に、`dist/` の全ファイルを `tools/service-worker.js` に書き込んで `dist/sw.js` を作る。地図の本体（`maplibre-gl.*`）だけは、最初に使ったときにキャッシュする。名前にハッシュをつけない（更新前の画面から読めなくなる）。キャッシュ名は中身のハッシュで決まる。`dist/` と `sw.js` は手で編集しない
- `src/airports.json` `[IATA, ICAO, タイムゾーン, 緯度, 経度, 滑走路[], 地名]` の配列。手で編集せず、誤りは `tools/airport-overrides.json` に補正を書いて `npm run airports` で作り直す

同じ `dist/` が、Claudeのアーティファクト（Web版）としても動きます。`window.claude` があるときだけデータ領域への同期と書き出しを使い、ないときは通常のブラウザとして動きます。どちらでも動くことを保つこと。

## 変えてはいけないもの

- `localStorage` のキー `flightlog.v1`、`dooid.mode`
- IndexedDBのDB名 `dooid`、ストア名 `tracks`、航跡の形（`v: 1`）
- バックアップJSONの形 `{ app: 'flightlog', v: 1, flights: [...], tracks: {...} }`。`tracks` がない以前のバックアップも読めること
- フライトのフィールド名とイベントのキー（`brd` `door` `off` `taxi` `to` `sOff` `sOn` `ann` `ldg` `on` `open`）

改名前から使っている記録を読めなくなるためです。形を変えるときは、読み込み時に古い形を変換する処理を必ず入れてください。

## 守るルール

- **時刻はUTCのミリ秒で保存**し、表示時に空港の現地時刻へ変換する。出発側の項目は出発地、到着側は到着地（ダイバート時は実際の到着地 `act`）の時刻
- **手入力が最優先**。FR24から取り込んだ値（`imp`）が手入力（`man`）を上書きしてはいけない。補完した値は見た目で区別する
- **ベルトサイン点灯（`sOn`）と着陸アナウンス（`ann`）は別の出来事**。揺れで先に点灯し、10,000 ft付近でアナウンスというケースがある。同時のときだけ同じ時刻を入れ、表示を1行にまとめる。一時的な点灯は種別（`k`）つきの時刻つきメモに残す
- 「推定」はFR24の地上の動きから出した値、「見込み」は過去の記録から出した値。言葉を混ぜない
- 見込みは同じ路線・同じ方向の、その便より前の記録だけを使い、ダイバート・引き返し・欠航は除く
- **Flightradar24へ自動でアクセスしない**。ログイン情報を使った取得やスクレイピングは利用規約で禁じられている。本人が手動でダウンロードしたCSV / KMLを読むだけにする
- **取り込んだ航跡は全点を残す**。FR24は期間を過ぎるとダウンロードし直せない。保存した航跡は書き換えず、取り込み直しは新しいIDで保存する
- イベントの位置は保存せず、時刻と航跡から毎回計算する
- 記録・閲覧・集計は通信がなくても動くこと。外部への通信は、地図画面の背景タイルの取得だけを例外とする。背景が出ないとき（圏外、アーティファクト版）も、航跡とイベントは表示する。記録や航跡は外部に送らない（アーティファクト版のデータ領域への同期を除く）

## 書き方

- 整形とLintはBiome（`biome.json`）に任せる。規則を無効にするときは、理由を書いた `biome-ignore` をその行だけにつける
- 名前は省略せず、役割が分かるものにする。1文字の変数は `t`（時刻）、`x` `y`、`a` `b`（並べ替え）、`i`（番号）などの慣用だけ
- 短い名前が残るのは保存形式のフィールド（`man` `imp` `trk` `x` など。`docs/spec.md` 参照）。計算結果や画面の状態には持ち込まず、読める名前にする
- 1つの関数は1つの仕事にする。コメントには、コードから読み取れない理由を書く

## テストとデータ

- 機能を足したら `tests/` の対応するファイルにテストを足す。**架空の便と合成データだけを使う**
- 作者の実際の搭乗記録、FR24のCSV / KML、バックアップJSONはリポジトリに入れない（`.gitignore` で除外済み）
- 例やプレースホルダーに、過去の重大事故を連想させる便名を使わない

## 見た目

- 空港の誘導路標識に倣った黄色（`#ffd200`）と黒。ライトは黄地に黒、ダークは黒地に黄（`--sign-bg` / `--sign-fg`）
- 欧文はB612、時刻の数字はB612 Mono（`src/fonts/` に同梱）
- テーマは `<html data-mode="dark|light">`。アーティファクトの表示側が付ける `data-theme` もあるので、色は `light-dark()` とCSS変数で書き、SVGの色は `currentColor` やクラスで指定する（色を直書きしない）
- 並べる操作は `toolbarButton()`（アイコン＋短い名前）でまとめ、意味が略された名前には `aria-label` をつける。アイコンだけにするのは、文脈で分かる所に限る
- 押せるものは44px以上。機内で片手で使う前提で、記録ボタンは大きく
- 飛行機アイコンは状況で変わる（`flightPhase()`）。記録が完了した便は区間の中央に置く

## コミット

- メッセージは Conventional Commits 形式（`feat: ` `fix: ` `docs: ` `chore: ` など）。説明は日本語で、何を変えたかを1行で書く
- `npm run lint` と `npm test` が通ってからコミットする
