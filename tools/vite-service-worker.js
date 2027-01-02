// Service WorkerをViteのビルドと開発用サーバーに組み込む
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';

const TEMPLATE = 'tools/service-worker.js';
const DEV_SERVICE_WORKER = 'tools/dev-service-worker.js';
const CONFIG_PLACEHOLDER = '/* BUILD_CONFIG */ {}';

// 地図の本体は大きいので、最初に開いたときにキャッシュする（以後は圏外でも開ける）
const isLazy = (file) => file.startsWith('maplibre-gl.');

/** directory の全ファイル。区切りは / にそろえる */
async function listFiles(directory) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(directory.length + 1))
    .map((file) => file.split(sep).join('/'))
    .sort();
}

/** キャッシュ名は中身のハッシュ。どれか1つでも変われば、端末側も自動で更新される */
async function hashFiles(directory, files) {
  const hash = createHash('sha1');
  for (const file of files) {
    hash.update(file);
    hash.update(await readFile(join(directory, file)));
  }
  return hash.digest('hex').slice(0, 8);
}

async function writeServiceWorker(directory) {
  const files = (await listFiles(directory)).filter((file) => !/\.txt$|^sw\.js$/.test(file));
  const lazyFiles = files.filter(isLazy);
  const template = await readFile(TEMPLATE, 'utf8');
  // 気づかずに、圏外で動かないものや最初の読み込みが重いものを公開しないよう止める
  if (!template.includes(CONFIG_PLACEHOLDER)) throw Error(`${TEMPLATE} に埋め込み先がありません`);
  if (!lazyFiles.length) throw Error('地図の本体（maplibre-gl.*）が見つかりません');

  const config = {
    version: `dooid-${await hashFiles(directory, files)}`,
    files: ['./', ...files.filter((file) => !isLazy(file))],
    lazyFiles,
  };
  const code = template.replace(CONFIG_PLACEHOLDER, () => JSON.stringify(config, null, 2));
  await writeFile(
    join(directory, 'sw.js'),
    `// ${TEMPLATE} からビルド時に生成。直接編集しない\n${code}`,
  );
  return `sw.js を作成しました（${config.version}、${files.length}ファイル）`;
}

/** ビルドの最後に、できあがった全ファイルをキャッシュする sw.js を作る */
export function serviceWorkerPlugin() {
  let directory;
  return {
    name: 'dooid:service-worker',
    apply: 'build',
    configResolved(config) {
      directory = join(config.root, config.build.outDir);
    },
    closeBundle: {
      sequential: true,
      async handler(error) {
        if (!error) console.log(await writeServiceWorker(directory));
      },
    },
  };
}

/**
 * 開発用サーバーでは、自分を消すService Workerを配る。
 * npm run serve で入ったものが残っていると、古い画面が出るため。
 */
export function devServiceWorkerPlugin() {
  return {
    name: 'dooid:dev-service-worker',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/sw.js', async (_, response) => {
        response.setHeader('content-type', 'text/javascript; charset=utf-8');
        response.setHeader('cache-control', 'no-store');
        response.end(await readFile(DEV_SERVICE_WORKER));
      });
    },
  };
}
