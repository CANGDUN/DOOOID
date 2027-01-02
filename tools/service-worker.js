// オフラインで動かすためのService Workerのひな形
// tools/vite-service-worker.js が CONFIG を埋めて dist/sw.js を作る

/** version: キャッシュ名、files: 最初に保存するもの、lazyFiles: 使ったときに保存するもの */
const CONFIG = /* BUILD_CONFIG */ {};

const scopeUrl = (path) => new URL(path, self.registration.scope).href;
const lazyUrls = new Set(CONFIG.lazyFiles.map(scopeUrl));

async function install() {
  const cache = await caches.open(CONFIG.version);
  // ブラウザのキャッシュに残った古いファイルを混ぜない
  await cache.addAll(CONFIG.files.map((file) => new Request(file, { cache: 'reload' })));
  await self.skipWaiting();
}

async function activate() {
  const names = await caches.keys();
  const isOld = (name) => /^(dooid|flightlog)-/.test(name) && name !== CONFIG.version;
  await Promise.all(names.filter(isOld).map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function respond(event) {
  const { request } = event;
  const cache = await caches.open(CONFIG.version);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;

  const response = await fetch(request);
  const { origin, pathname } = new URL(request.url);
  if (response.ok && lazyUrls.has(origin + pathname)) {
    event.waitUntil(cache.put(request, response.clone()));
  }
  return response;
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));
self.addEventListener('fetch', (event) => {
  if (event.request.method === 'GET') event.respondWith(respond(event));
});
