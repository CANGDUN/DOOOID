// オフラインで開けるように、Service Workerを登録する

export function registerServiceWorker() {
  // 開発用サーバーでは古い画面が残らないように、アーティファクト版では使えないので登録しない
  if (import.meta.env.DEV || window.claude) return;
  // 更新でキャッシュが入れ替わる前に、今のページを読み込み終えてから登録する
  addEventListener('load', () => {
    navigator.serviceWorker?.register('sw.js');
    navigator.storage?.persist?.();
  });
}
