// 開発用サーバー（依存パッケージなし）
//   node tools/dev.mjs [ポート]         src/ をそのまま配り、保存すると画面に反映する
//   node tools/dev.mjs --dist [ポート]  ビルドした dist/ を公開時と同じ形で配る（Service Workerあり、自動反映なし）
// スタイルだけの変更は再読み込みせずに差し替え、それ以外は再読み込みして開いていた画面に戻る。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';

const args = process.argv.slice(2), LIVE = !args.includes('--dist');
const SRC = LIVE ? 'src' : 'dist', PORT = Number(args.find(a => /^\d+$/.test(a))) || 8000;
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8' };

// npm run serve で入ったService Workerが残っていると古い画面が出るので、自分を消すものに置き換える
const SW = `self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('dooid-'))await caches.delete(k);await self.registration.unregister();for(const c of await self.clients.matchAll({type:'window'}))c.navigate(c.url)})()));`;

// ページ側。開いていた画面はクリックの順番で覚えておき、再読み込みのあとにたどり直す
function client() {
  const KEY = 'dooid.dev', get = () => JSON.parse(sessionStorage.getItem(KEY) || '{"p":[],"y":0}'), set = s => sessionStorage.setItem(KEY, JSON.stringify(s));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  addEventListener('click', e => {
    const d = e.isTrusted && e.target.closest?.('[data-a]')?.dataset;
    if (!d) return;
    const s = get();
    if (d.a === 'open') s.p = [`[data-a=open][data-id="${d.id}"]`];
    else if (d.a === 'tab') s.p = [...s.p.slice(0, 1), `[data-a=tab][data-k="${d.k}"]`];
    else if (d.a === 'map' || d.a === 'route' || d.a === 'apt') s.p.push(`button[data-a=${d.a}]`);
    else if (d.a === 'back') s.p = s.p.length > 1 && /=(map|route|apt)\]/.test(s.p.at(-1)) ? s.p.slice(0, -1) : [];
    set(s);
  }, true);
  addEventListener('load', async () => {
    const s = get();
    for (const q of s.p) {
      let b;
      for (let i = 0; i < 20 && !(b = document.querySelector(q)); i++) await wait(50);
      if (!b) break;
      b.click();
    }
    await wait(100);
    scrollTo(0, s.y);
  });
  let html = null;
  const page = async () => new DOMParser().parseFromString(await (await fetch('./', { cache: 'no-store' })).text(), 'text/html');
  const bare = d => { const c = d.cloneNode(true); c.querySelectorAll('style').forEach(x => { x.textContent = ''; }); return c.documentElement.outerHTML; };
  const ready = page().then(d => { html = bare(d); });
  const reload = () => { set({ ...get(), y: scrollY }); location.reload(); };
  const es = new EventSource('/__dev');
  let lost = false;
  es.onerror = () => { lost = true; };
  es.onopen = () => { if (lost) reload(); };
  es.onmessage = async e => {
    if (e.data !== 'index.html') return reload();
    await ready;
    const d = await page(), now = bare(d);
    if (now !== html) return reload();
    const a = [...document.querySelectorAll('style')], b = [...d.querySelectorAll('style')];
    b.forEach((x, i) => { if (a[i] && a[i].textContent !== x.textContent) a[i].textContent = x.textContent; });
  };
}

const open = new Set();
createServer(async (q, r) => {
  const send = (code, type, body) => { r.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); r.end(body); };
  let path;
  try { path = decodeURIComponent(new URL(q.url, 'http://localhost').pathname); } catch { return send(400, TYPE['.txt'], '400'); }
  if (LIVE && path === '/__dev') {
    r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    r.write(':ok\n\n');
    open.add(r);
    q.on('close', () => open.delete(r));
    return;
  }
  if (LIVE && path === '/sw.js') return send(200, TYPE['.js'], SW);
  const file = normalize(join(SRC, path === '/' ? 'index.html' : path));
  if (!file.startsWith(SRC + sep)) return send(404, TYPE['.txt'], '404');
  try {
    let body = await readFile(file);
    if (LIVE && file === join(SRC, 'index.html')) body = String(body).replace('</body>', () => `<script>(${client})()</script></body>`);
    send(200, TYPE[extname(file)] || 'application/octet-stream', body);
  } catch { send(404, TYPE['.txt'], '404'); }
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT} で ${SRC}/ を表示中（${LIVE ? '保存すると反映。' : ''}Ctrl+Cで終了）`));

// 1回の保存で何度も通知が来るので、少し待ってまとめる
let timer, names = new Set();
if (LIVE) watch(SRC, { recursive: true }, (_, f) => {
  if (!f) return;
  names.add(f);
  clearTimeout(timer);
  timer = setTimeout(() => {
    const only = names.size === 1 ? [...names][0] : '*';
    names = new Set();
    for (const r of open) r.write(`data: ${only}\n\n`);
  }, 80);
});
