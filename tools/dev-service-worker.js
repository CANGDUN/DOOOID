// 開発用サーバーが sw.js として配る。以前のキャッシュと、自分自身の登録を消す

async function removeItself() {
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith('dooid-')).map((name) => caches.delete(name)),
  );
  await self.registration.unregister();
  for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(removeItself()));
