// クリップボードへのコピーと、ファイルの書き出し
import { openCopyDialog } from './dialogs.js';
import { showToast } from './toast.js';

const REVOKE_DELAY_MS = 9000;

/** アーティファクト版のファイル保存機能。通常のブラウザでは null のまま */
let artifactDownloads = null;

export async function connectDownloads() {
  if (!window.claude?.use) return;
  artifactDownloads = await window.claude.use('downloads').catch(() => null);
}

export async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch {
    openCopyDialog(text);
  }
}

export async function saveJsonFile(filename, data, message) {
  if (artifactDownloads) {
    try {
      await artifactDownloads.save({ filename, data });
      showToast(message);
    } catch {
      showToast('書き出しは完了しませんでした');
    }
    return;
  }
  if (window.claude) {
    showToast('この画面では書き出せません');
    return;
  }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
  showToast(message);
}
