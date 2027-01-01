// 開発用サーバーがページに差し込む。保存した変更を画面に反映する
// CSSだけの変更は再読み込みせずに差し替え、それ以外は再読み込みして開いていた画面に戻る
(() => {
  const STORAGE_KEY = 'dooid.dev';
  const RESTORE_ATTEMPTS = 20;
  const RESTORE_INTERVAL_MS = 50;

  // ---- 開いていた画面。押したボタンを順に覚えておき、再読み込みのあとにたどり直す

  const loadPosition = () =>
    JSON.parse(sessionStorage.getItem(STORAGE_KEY)) || { path: [], scrollY: 0 };
  const savePosition = (position) => sessionStorage.setItem(STORAGE_KEY, JSON.stringify(position));
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const DETAIL_ACTIONS = ['openMap', 'openRoute', 'openAirport'];
  const isDetailButton = (selector) =>
    DETAIL_ACTIONS.some((action) => selector.includes(`[data-action=${action}]`));

  function nextPath(path, { action, id, key }) {
    if (action === 'openFlight') return [`[data-action=openFlight][data-id="${id}"]`];
    if (action === 'selectTab') {
      return [...path.slice(0, 1), `[data-action=selectTab][data-key="${key}"]`];
    }
    if (DETAIL_ACTIONS.includes(action)) return [...path, `button[data-action=${action}]`];
    if (action === 'back') {
      return path.length > 1 && isDetailButton(path.at(-1)) ? path.slice(0, -1) : [];
    }
    return path;
  }

  async function findElement(selector) {
    for (let i = 0; i < RESTORE_ATTEMPTS; i++) {
      const element = document.querySelector(selector);
      if (element) return element;
      await wait(RESTORE_INTERVAL_MS);
    }
    return null;
  }

  async function restorePosition() {
    const { path, scrollY } = loadPosition();
    for (const selector of path) {
      const button = await findElement(selector);
      if (!button) break;
      button.click();
    }
    await wait(100);
    scrollTo(0, scrollY);
  }

  addEventListener(
    'click',
    (event) => {
      const button = event.isTrusted && event.target.closest?.('[data-action]');
      if (!button) return;
      const position = loadPosition();
      savePosition({ ...position, path: nextPath(position.path, button.dataset) });
    },
    true,
  );
  addEventListener('load', restorePosition);

  // ---- 変更の反映

  function reload() {
    savePosition({ ...loadPosition(), scrollY });
    location.reload();
  }

  /** 新しいCSSを読み終えてから古いほうを外し、表示がちらつかないようにする */
  function replaceStylesheet(file) {
    for (const link of document.querySelectorAll('link[rel=stylesheet]')) {
      if (new URL(link.href).pathname !== `/${file}`) continue;
      const replacement = link.cloneNode();
      replacement.href = `/${file}?t=${Date.now()}`;
      replacement.onload = () => link.remove();
      link.after(replacement);
    }
  }

  const events = new EventSource('/__dev/events');
  let isDisconnected = false;
  events.onerror = () => {
    isDisconnected = true;
  };
  events.onopen = () => {
    if (isDisconnected) reload();
  };
  events.onmessage = ({ data }) => {
    const files = JSON.parse(data);
    if (files.every((file) => file.endsWith('.css'))) files.forEach(replaceStylesheet);
    else reload();
  };
})();
