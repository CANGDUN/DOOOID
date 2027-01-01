// src/ から、オフラインで動くPWAを dist/ に組み立てる。
//   node tools/build.mjs
// 依存パッケージはありません（Node 20以上）。
import { readFile, writeFile, mkdir, copyFile, readdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const SRC = 'src', OUT = 'dist', NAME = 'DOOOID', COLOR = '#ffd200';
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT);

const files = (await readdir(SRC)).filter(f => !f.startsWith('.')).sort();
for (const f of files) if (f !== 'index.html') await copyFile(`${SRC}/${f}`, `${OUT}/${f}`);

// index.html: 検索用メタを外し、PWAのタグとService Workerの登録を足す
let html = await readFile(`${SRC}/index.html`, 'utf8');
html = html.replace(/<meta name="claude:search"[^>]*>\n/, '');
html = html.replace('<!--PWA-->',
  `<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon.png">` +
  `<meta name="theme-color" content="${COLOR}"><meta name="apple-mobile-web-app-title" content="${NAME}">`);
html = html.replace('</body>',
  `<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');navigator.storage?.persist?.()</script></body>`);
await writeFile(`${OUT}/index.html`, html);

await writeFile(`${OUT}/manifest.webmanifest`, JSON.stringify({
  name: NAME, short_name: NAME, start_url: './', scope: './', display: 'standalone',
  background_color: COLOR, theme_color: COLOR,
  icons: [{ src: 'icon.png', sizes: '512x512', type: 'image/png' }],
}, null, 2));

// 地図の本体は大きいので、最初に開いたときにキャッシュする（以後は圏外でも開ける）
const lazy = files.filter(f => f.startsWith('maplibre-gl.'));
// キャッシュ名は中身のハッシュ。ファイルが変われば自動で更新される
const cached = ['./', 'index.html', 'manifest.webmanifest', ...files.filter(f => f !== 'index.html' && !f.endsWith('.txt') && !lazy.includes(f))];
const h = createHash('sha1');
for (const f of [...cached.slice(1), ...lazy]) h.update(await readFile(`${OUT}/${f}`));
const version = 'dooid-' + h.digest('hex').slice(0, 8);
await writeFile(`${OUT}/sw.js`, `// tools/build.mjs が生成。直接編集しない
const VERSION=${JSON.stringify(version)},FILES=${JSON.stringify(cached)},LAZY=${JSON.stringify(lazy)};
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>/^(dooid|flightlog)-/.test(x)&&x!==VERSION).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method==='GET')e.respondWith(caches.open(VERSION).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request).then(x=>{const u=new URL(e.request.url);if(x.ok&&u.origin===location.origin&&LAZY.includes(u.pathname.split('/').pop())){const c=x.clone();e.waitUntil(caches.open(VERSION).then(k=>k.put(e.request,c)))}return x})))});
`);
console.log(`dist/ を作成しました（${version}、${cached.length - 1}ファイル）`);
