# DOOOID

**Door to door flight log.** 乗客の目線で、ドアクローズからドアオープンまでを記録する個人用のフライトログです。

DOOOIDは、パイロットが使うOOOI（Out・Off・On・In）を、両端のドア（Door Closed・Door Open）で挟んだ名前です。

## できること

- 機内モードでも、大きなボタン1つで各イベントの時刻を記録
- 予定と実績の比較、遅延、Block Time・Flight Time・Taxi Out / Inの計算
- 時差を自動で処理（ダイバート・引き返し・欠航にも対応）
- 時刻つきメモ、ベルトサインの一時点灯
- メモ帳のテキストの読み込み（以前の書き方もそのまま読めます）
- Flightradar24のCSV / KMLを取り込み、記録の抜けを補完し、航跡と高度を表示
- ベルトサインや着陸アナウンスがどこで、どの高度で起きたかを地図とグラフに表示（背景地図だけは通信が必要）
- 空港ごとに、ベルトサインや着陸アナウンスが離陸後・着陸前の何分、どこ、どの高度だったかを過去の便で重ねて表示
- 同じ路線の過去の記録から、着陸やOn-blockの見込みを表示
- 夜間便向けのダークモード

## 構成

```
index.html    画面の枠
src/          アプリ本体
  styles/     スタイル
  core/       時刻変換、CSV / KML / メモの解析、推定、集計（DOMに依存しない）
  app/        画面・操作・保存・地図
  fonts/      書体（B612）
  airports.json  空港のタイムゾーンと滑走路
public/       そのまま配るファイル（アイコン、マニフェスト、ライセンス）
vite.config.js  ビルドと開発用サーバーの設定
tools/
  vite-service-worker.js  ビルドの最後に dist/sw.js を作る
  service-worker.js  dist/sw.js のひな形
  airports.py airports.json を作り直す
  airport-overrides.json  空港データの個別の補正
tests/        core/ のテスト（架空の便と合成データだけを使用）
docs/spec.md  項目・データ形式・計算ルール
```

## 開発

Node 20.19以上か22.12以上が必要です（[mise](https://mise.jdx.dev/) を使っていれば、`mise install` で `mise.toml` のバージョンが入ります）。ビルドにはVite、整形とLintにはBiomeを使います。アプリ本体が使う外部パッケージは、地図のMapLibreだけです。

```sh
npm ci            # 必要なパッケージを入れる（最初の1回）
npm run lint      # 書き方の確認
npm run fix       # 整形と、自動で直せるものの修正
npm test          # テスト
npm run build     # dist/ を作成
npm run dev       # http://localhost:8000 で表示。保存すると自動で反映
npm run serve     # ビルドして http://localhost:8000 で確認（公開時と同じ形。圏外の動作も確認できる）
```

`index.html` をダブルクリックで直接開くことはできません（Viteでの変換が必要なため）。`npm run dev` か `npm run serve` を使ってください。オフライン用のキャッシュは `dist/` にしか入りません。

空港データを更新するときは `npm run airports` を実行します（ネット接続とuvが必要）。元データは随時更新されているため、実行すると差分が出ることがあります。

元データの誤りや抜けは `tools/airport-overrides.json` で空港ごとに補正します。IATAコードをキーに、必要な項目だけを書いて `npm run airports` を実行してください。

```json
"KMQ": {"rw": {"06T": "06", "24T": "24"}, "note": "補正の理由"}
```

- `tz`：タイムゾーン
- `rw`：滑走路名の置き換え（元の名前 → 正しい名前）
- `city`：入力候補に出す都市名（元データが所在地の市町村になっているとき）
- `note`：理由のメモ（処理には使わない）

元データが直って不要になった滑走路の補正は、実行時に知らせます。`airports.json` に反映し忘れた補正は `npm test` で見つかります。

## 公開（GitHub Pages）

1. GitHubにリポジトリを作り、push する
2. Settings → Pages の Source を「GitHub Actions」にする
3. `main` に push すると、書き方の確認とテストのあとに `dist/` が公開される

スマホで公開されたURLを開き、ホーム画面に追加してください。追加したあと一度開いてから機内モードにし、開き直せることを確かめておくと安心です。

GitHubの無料プランでは、Pagesを使うにはリポジトリを公開にする必要があります。コードに個人の記録は含まれませんが、気になる場合はCloudflare Pagesなどに `dist/` を置く方法もあります。

## データについて

- 記録は各端末のブラウザ内にだけ保存されます。サーバーには送りません。
- FR24を取り込んだ便の概要や地図を開くと、表示範囲の背景地図をOpenFreeMapから取得します。記録や航跡は送りませんが、見ている地域とIPアドレスは配信元に伝わります。
- ブラウザのデータを消すと記録も消えるため、アプリの「書き出す」で定期的にバックアップしてください。
- バックアップのJSONや、Flightradar24のCSV / KMLはリポジトリに入れないでください（`.gitignore` で除外しています）。

## ライセンス

このアプリのコードは [MITライセンス](LICENSE) です。同梱しているフォント、地図ライブラリ、データの出典とライセンスは [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) にあります。
