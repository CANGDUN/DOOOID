import { defineConfig } from 'vite';
import { devServiceWorkerPlugin, serviceWorkerPlugin } from './tools/vite-service-worker.js';

const PORT = 8000;

/**
 * 地図の本体は使うときに読み込むので、名前を固定する。
 * ハッシュをつけると、画面を開いている間に更新が入ったとき、古い名前のファイルがなくなって地図を出せない。
 */
const assetFileNames = ({ names }) =>
  names.some((name) => name.startsWith('maplibre-gl.'))
    ? '[name][extname]'
    : 'assets/[name]-[hash][extname]';

export default defineConfig({
  // GitHub Pagesのサブフォルダーとアーティファクト版のどちらでも動くよう、相対パスで参照する
  base: './',
  build: {
    // CSSの light-dark() が動く最初のバージョン。これより古い向けに変換すると、テーマの切り替えが壊れる
    target: ['safari17.5', 'chrome123', 'firefox120'],
    rolldownOptions: { output: { assetFileNames } },
  },
  server: { port: PORT, strictPort: true },
  preview: { port: PORT, strictPort: true },
  plugins: [serviceWorkerPlugin(), devServiceWorkerPlugin()],
});
