// 開発用サーバー（依存パッケージなし）
//   node tools/dev.mjs [ポート]         src/ をそのまま配り、保存すると画面に反映する
//   node tools/dev.mjs --dist [ポート]  ビルドした dist/ を公開時と同じ形で配る（Service Workerあり、自動反映なし）
import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

const args = process.argv.slice(2);
const isLive = !args.includes('--dist');
const ROOT = isLive ? 'src' : 'dist';
const PORT = Number(args.find((arg) => /^\d+$/.test(arg))) || 8000;
const RELOAD_DELAY_MS = 80;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

// 自動反映のときだけ配る、開発用のファイル
const DEV_FILES = {
  '/__dev/client.js': 'tools/dev-client.js',
  // npm run serve で入ったService Workerが残っていると古い画面が出るので、自分を消すものに置き換える
  '/sw.js': 'tools/dev-service-worker.js',
};
const CLIENT_SCRIPT = '<script src="/__dev/client.js"></script></body>';

// ---- 配信

const connections = new Set();

function openEventStream(request, response) {
  response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
  response.write(':ok\n\n');
  connections.add(response);
  request.on('close', () => connections.delete(response));
}

/** 配るファイルのパス。ROOT の外は null */
function resolveFile(path) {
  if (isLive && DEV_FILES[path]) return DEV_FILES[path];
  const file = normalize(join(ROOT, path === '/' ? 'index.html' : path));
  return file.startsWith(ROOT + sep) ? file : null;
}

async function readContent(file) {
  const content = await readFile(file);
  const isPage = isLive && file === join(ROOT, 'index.html');
  return isPage ? String(content).replace('</body>', () => CLIENT_SCRIPT) : content;
}

async function handleRequest(request, response) {
  const send = (status, type, body) => {
    response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
    response.end(body);
  };
  let path;
  try {
    path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    send(400, CONTENT_TYPES['.txt'], '400');
    return;
  }
  if (isLive && path === '/__dev/events') {
    openEventStream(request, response);
    return;
  }
  try {
    const file = resolveFile(path);
    const content = await readContent(file);
    send(200, CONTENT_TYPES[extname(file)] || 'application/octet-stream', content);
  } catch {
    send(404, CONTENT_TYPES['.txt'], '404');
  }
}

createServer(handleRequest).listen(PORT, '127.0.0.1', () => {
  const note = isLive ? '保存すると反映。' : '';
  console.log(`http://localhost:${PORT} で ${ROOT}/ を表示中（${note}Ctrl+Cで終了）`);
});

// ---- 変更の通知

/** 1回の保存で何度も通知が来るので、少し待ってまとめる */
function watchSource() {
  const changedFiles = new Set();
  let timer;
  const notify = () => {
    const message = JSON.stringify([...changedFiles]);
    changedFiles.clear();
    for (const response of connections) response.write(`data: ${message}\n\n`);
  };
  watch(ROOT, { recursive: true }, (_, file) => {
    if (!file || !extname(file)) return; // フォルダー自体の変更も通知されるので除く
    changedFiles.add(file.split(sep).join('/'));
    clearTimeout(timer);
    timer = setTimeout(notify, RELOAD_DELAY_MS);
  });
}

if (isLive) watchSource();
