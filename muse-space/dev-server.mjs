// テンプレートを手元で動かして確かめるための小さなサーバー（作者・開発用。Muse スペースでは使わない）
//
//   node muse-space/dev-server.mjs            ダミーの資料（test/fixture）で動かす。ネタバレなし
//   node muse-space/dev-server.mjs --real     コミット済みの本物の束（bundle/）で動かす
//
// 状態はメモリに持つだけで、止めると消える。裁判官は AI を呼ばず、決まった形のダミー判決を返す。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGame, GameError } from './template/server/game.mjs';
import { buildBundles } from './build-bundle.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CLIENT = path.join(HERE, 'template', 'client');
const MARKED = path.join(ROOT, 'node_modules', 'marked', 'lib', 'marked.esm.js');

export function fixtureBundles() {
  const dir = path.join(HERE, 'test', 'fixture');
  return buildBundles({ caseDir: path.join(dir, 'case'), judgeDir: path.join(dir, 'judge'), pleadingTemplateFile: path.join(dir, 'pleading-template.md') });
}

export function memoryStore() {
  let state = null;
  return { load: async () => structuredClone(state), save: async (s) => void (state = structuredClone(s)) };
}

// AI を呼ばないダミーの裁判官
export const stubAi = {
  async generateStructured({ prompt }) {
    const counts = [...prompt.matchAll(/^- 公訴事実(\d+)：/gm)].map((m) => ({ count: Number(m[1]), ruling: '（ダミー）無罪', evaluation: 'partial', reason: 'ダミーの判定です。' }));
    return { counts, culprit: { evaluation: 'partial', reason: 'ダミーの判定です。' }, score: 50, judgment: '（ダミー）主文。被告人は無罪。', feedback: 'これは開発用サーバーのダミー判決です。', truth: '（ダミー）真相はここに表示されます。' };
  },
};

const PAGE = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>事件記録（Muse スペース版・開発用）</title>
  <style>html, body { height: 100%; margin: 0; }</style>
  <link rel="stylesheet" href="/client/style.css">
  <link rel="stylesheet" href="/client/space.css">
  <script type="importmap">{ "imports": { "marked": "/vendor/marked.esm.js" } }</script>
</head>
<body>
  <div id="root"></div>
  <script type="module">
    import { mount } from '/client/app.js';
    const call = async (name, args) => {
      const res = await fetch('/action/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args ?? {}) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    };
    mount(document.getElementById('root'), { call });
  </script>
</body>
</html>`;

const MIME = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

export function createDevServer({ real = false } = {}) {
  const bundles = real
    ? { 'docs.bundle.txt': fs.readFileSync(path.join(HERE, 'bundle', 'docs.bundle.txt'), 'utf8'), 'judge.bundle.txt': fs.readFileSync(path.join(HERE, 'bundle', 'judge.bundle.txt'), 'utf8') }
    : fixtureBundles().files;
  const game = createGame({ docsBundle: bundles['docs.bundle.txt'], judgeBundle: bundles['judge.bundle.txt'], store: memoryStore(), ai: stubAi });

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const send = (status, body, type = 'application/json; charset=utf-8') => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    try {
      if (req.method === 'POST' && url.pathname.startsWith('/action/')) {
        let raw = '';
        for await (const chunk of req) raw += chunk;
        try {
          return send(200, await game.run(url.pathname.slice('/action/'.length), raw ? JSON.parse(raw) : {}));
        } catch (e) {
          if (e instanceof GameError) return send(400, { error: e.message, code: e.code });
          throw e;
        }
      }
      if (req.method !== 'GET') return send(404, { error: 'not found' });
      if (url.pathname === '/') return send(200, PAGE, 'text/html; charset=utf-8');
      // 配るのは client/ の中と marked だけ。束やサーバー側のコードは配らない
      const file = url.pathname === '/vendor/marked.esm.js' ? MARKED : path.join(CLIENT, path.basename(url.pathname));
      if (url.pathname !== '/vendor/marked.esm.js' && url.pathname !== `/client/${path.basename(file)}`) return send(404, 'not found', 'text/plain');
      if (!fs.existsSync(file)) return send(404, 'not found', 'text/plain');
      send(200, fs.readFileSync(file), MIME[path.extname(file)] ?? 'application/octet-stream');
    } catch (e) {
      console.error(e);
      send(500, { error: String(e?.message ?? e) });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const real = process.argv.includes('--real');
  const port = Number(process.env.PORT) || 8788;
  createDevServer({ real }).listen(port, () => console.log(`Muse スペース版テンプレート（${real ? '本物の束' : 'ダミー資料'}）：http://localhost:${port}`));
}
