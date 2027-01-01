// src/ から、オフラインで動くPWAを dist/ に組み立てる
//   node tools/build.mjs
import { createHash } from 'node:crypto';
import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';

const SOURCE = 'src';
const OUTPUT = 'dist';
const APP_NAME = 'DOOOID';
const THEME_COLOR = '#ffd200';

const HEAD_TAGS = [
  '<link rel="manifest" href="manifest.webmanifest">',
  '<link rel="apple-touch-icon" href="icon.png">',
  `<meta name="theme-color" content="${THEME_COLOR}">`,
  `<meta name="apple-mobile-web-app-title" content="${APP_NAME}">`,
].join('\n    ');

// 更新でキャッシュが入れ替わる前に、今のページを読み込み終えてから登録する
const REGISTER_SERVICE_WORKER = `<script>
      addEventListener('load', () => {
        navigator.serviceWorker?.register('sw.js');
        navigator.storage?.persist?.();
      });
    </script>
  </body>`;

const MANIFEST = {
  name: APP_NAME,
  short_name: APP_NAME,
  start_url: './',
  scope: './',
  display: 'standalone',
  background_color: THEME_COLOR,
  theme_color: THEME_COLOR,
  icons: [{ src: 'icon.png', sizes: '512x512', type: 'image/png' }],
};

/** replace の対象が見つからなければ、気づかずに壊れたものを作らないよう止める */
function replaceOnce(text, target, replacement) {
  if (!text.includes(target)) throw Error(`index.html に ${target} がありません`);
  return text.replace(target, () => replacement);
}

async function buildIndexHtml() {
  let html = await readFile(join(SOURCE, 'index.html'), 'utf8');
  html = html.replace(/\s*<meta name="claude:search"[^>]*>/, ''); // アーティファクト版だけで使う
  html = replaceOnce(html, '<!--PWA-->', HEAD_TAGS);
  html = replaceOnce(html, '</body>', REGISTER_SERVICE_WORKER);
  await writeFile(join(OUTPUT, 'index.html'), html);
}

/** dist/ の全ファイル。区切りは / にそろえる */
async function listOutputFiles() {
  const entries = await readdir(OUTPUT, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).split(sep).slice(1).join('/'))
    .sort();
}

/** キャッシュ名は中身のハッシュ。どれか1つでも変われば、端末側も自動で更新される */
async function hashFiles(files) {
  const hash = createHash('sha1');
  for (const file of files) {
    hash.update(file);
    hash.update(await readFile(join(OUTPUT, file)));
  }
  return hash.digest('hex').slice(0, 8);
}

async function buildServiceWorker() {
  const files = (await listOutputFiles()).filter((file) => !file.endsWith('.txt'));
  // 地図の本体は大きいので、最初に開いたときにキャッシュする（以後は圏外でも開ける）
  const isLazy = (file) => file.startsWith('maplibre-gl.');
  const template = await readFile('tools/service-worker.js', 'utf8');
  const version = `dooid-${await hashFiles(files)}`;
  const config = {
    version,
    files: ['./', ...files.filter((file) => !isLazy(file))],
    lazyFiles: files.filter(isLazy),
  };
  const code = replaceOnce(template, '/* BUILD_CONFIG */ {}', JSON.stringify(config, null, 2));
  await writeFile(
    join(OUTPUT, 'sw.js'),
    `// tools/build.mjs が tools/service-worker.js から生成。直接編集しない\n${code}`,
  );
  return { version, count: files.length };
}

await rm(OUTPUT, { recursive: true, force: true });
await cp(SOURCE, OUTPUT, { recursive: true, filter: (path) => !/[\\/]\./.test(path) });
await buildIndexHtml();
await writeFile(join(OUTPUT, 'manifest.webmanifest'), JSON.stringify(MANIFEST, null, 2));
const { version, count } = await buildServiceWorker();
console.log(`dist/ を作成しました（${version}、${count}ファイル）`);
