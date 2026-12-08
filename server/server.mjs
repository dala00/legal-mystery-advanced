// ローカルサーバー：画面の配信、AIの机（desk/）の同期、最終弁論の判定
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runJudge } from './judge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8787;
const DOCS_DIR = path.join(ROOT, 'case', 'docs');
// 開発中のテストでプレイ中の状態を壊さないよう、机とセーブの置き場所は環境変数で差し替えられる
const DESK_DIR = path.resolve(process.env.DESK_DIR ?? path.join(ROOT, 'desk'));
const DESK_DOCS = path.join(DESK_DIR, 'docs');
const SAVE_DIR = path.resolve(process.env.SAVE_DIR ?? path.join(ROOT, 'save'));
const STATE_FILE = path.join(SAVE_DIR, 'state.json');
const READ_LOG = path.join(SAVE_DIR, 'read-log.jsonl');
const PLEADING_FILE = path.join(DESK_DIR, '最終弁論.md');
const PLEADING_TEMPLATE = path.join(ROOT, 'server', 'pleading-template.md');

if (!fs.existsSync(PLEADING_FILE)) fs.copyFileSync(PLEADING_TEMPLATE, PLEADING_FILE);

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'case', 'manifest.json'), 'utf8'));
// 資料の種類ごとの「実務メモ」（誰が書くか／何のためか／間違いが入りやすい点）。一般論だけでネタバレなし
const docKinds = JSON.parse(fs.readFileSync(path.join(ROOT, 'case', 'doc-kinds.json'), 'utf8'));
const docById = new Map(manifest.docs.map((d) => [d.id, d]));
const docByFile = new Map(manifest.docs.map((d) => [d.file, d]));
const lastPhase = Math.max(...manifest.phases.map((p) => p.id));
// 甲1 / 乙2 / 類-01 / 事-05 / 法-01 / 起訴状
const ID_PATTERN = /(?:甲|乙)\d+|(?:類|事|法)-\d+|起訴状/g;

// ---- 状態 ----

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return { phase: 1, enabled: [], notes: '', result: null };
  }
}

function saveState(state) {
  fs.mkdirSync(SAVE_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

let state = loadState();

const isUnlocked = (doc) => doc.phase <= state.phase;

function docText(doc) {
  try {
    return fs.readFileSync(path.join(DOCS_DIR, doc.file), 'utf8');
  } catch {
    return null;
  }
}

// AIが Read した資料（desk のフックが書くログ）
function readDocIds() {
  let lines = [];
  try {
    lines = fs.readFileSync(READ_LOG, 'utf8').split('\n').filter(Boolean);
  } catch {
    return [];
  }
  const ids = new Set();
  for (const line of lines) {
    try {
      const doc = docByFile.get(path.basename(JSON.parse(line).file));
      if (doc) ids.add(doc.id);
    } catch {}
  }
  return [...ids];
}

// 資料の字数。メールのインターネットヘッダー（``` で囲んだ部分）は数えない
// （全メールに付いていて量が多く、数えると上限がメール資料だけで埋まってしまうため）
const countChars = (text) => (text == null ? 0 : text.replace(/```[\s\S]*?```\n*/g, '').length);

// AI の記憶に載っている（載りうる）字数：渡している資料 ∪ 既読の資料
function memoryChars(enabledIds = state.enabled) {
  const ids = new Set([...enabledIds, ...readDocIds()]);
  return [...ids].reduce((n, id) => n + countChars(docText(docById.get(id))), 0);
}

// ---- desk の同期 ----

function syncDesk() {
  fs.mkdirSync(DESK_DOCS, { recursive: true });
  const enabled = manifest.docs.filter((d) => state.enabled.includes(d.id) && isUnlocked(d));
  const wanted = new Set(enabled.map((d) => d.file));

  for (const f of fs.readdirSync(DESK_DOCS)) {
    if (!wanted.has(f)) fs.rmSync(path.join(DESK_DOCS, f), { force: true });
  }
  const rows = [];
  for (const doc of enabled) {
    const text = docText(doc);
    if (text == null) continue;
    const dest = path.join(DESK_DOCS, doc.file);
    // 中身が同じなら書き換えない（タイムスタンプを動かさない）
    if (!fs.existsSync(dest) || fs.readFileSync(dest, 'utf8') !== text) fs.writeFileSync(dest, text);
    rows.push(`| ${doc.id} | ${doc.title} | ${doc.category} | docs/${doc.file} | ${countChars(text).toLocaleString()} |`);
  }

  const phase = manifest.phases.find((p) => p.id === state.phase);
  const index = [
    '# 資料目録（自動生成）',
    '',
    `事件：${manifest.title}（${manifest.caseNumber}）`,
    `手続の段階：${phase.name}（${phase.date ?? ''}）`,
    '',
    `弁護人があなたに渡した資料は、次の ${rows.length} 点です。`,
    '',
    '| 証拠番号 | 題名 | 種別 | ファイル | 字数 |',
    '|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(DESK_DIR, 'INDEX.md'), index);
}

// ---- HTTP ----

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const STATIC = {
  '/vendor/marked.esm.js': path.join(ROOT, 'node_modules', 'marked', 'lib', 'marked.esm.js'),
};
// npm install を忘れると、画面が何も表示されないまま止まるので、起動時に知らせる
for (const file of Object.values(STATIC)) {
  if (!fs.existsSync(file)) {
    console.error(`必要なファイルがありません：${file}\n先に npm install を実行してください。`);
    process.exit(1);
  }
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

function publicState() {
  const docs = manifest.docs.filter(isUnlocked).map((d) => {
    const text = docText(d);
    return { ...d, chars: countChars(text), missing: text == null };
  });
  return {
    title: manifest.title,
    caseNumber: manifest.caseNumber,
    phases: manifest.phases,
    charges: manifest.charges,
    lastPhase,
    phase: state.phase,
    docs,
    docKinds,
    enabled: state.enabled,
    read: readDocIds(),
    deskLimit: manifest.deskLimit,
    memoryChars: memoryChars(),
    notes: state.notes,
    result: state.result,
    judging: state.judging ?? null,
  };
}

const routes = {
  'GET /api/state': () => publicState(),

  'GET /api/doc': (req, url) => {
    const doc = docById.get(url.searchParams.get('id'));
    if (!doc || !isUnlocked(doc)) return [404, { error: 'not found' }];
    return { id: doc.id, text: docText(doc) ?? '（この資料はまだ作成されていません）' };
  },

  'POST /api/enable': (req, url, body) => {
    const ids = (body.ids ?? []).filter((id) => docById.has(id) && isUnlocked(docById.get(id)));
    const set = new Set(state.enabled);
    for (const id of ids) body.enabled ? set.add(id) : set.delete(id);
    // 上限は「渡している資料」と「この会話で AI が既に読んだ資料」の合計で数える
    if (body.enabled && memoryChars([...set]) > manifest.deskLimit) {
      return [400, { error: `AIに渡せるのは、既読の資料と合わせて ${manifest.deskLimit.toLocaleString()} 字までです。資料を外すか、AIとの会話をリセットしてください。` }];
    }
    state.enabled = manifest.docs.map((d) => d.id).filter((id) => set.has(id));
    saveState(state);
    syncDesk();
    return publicState();
  },

  'POST /api/phase/next': () => {
    if (state.phase < lastPhase) state.phase += 1;
    saveState(state);
    syncDesk();
    return publicState();
  },

  'POST /api/notes': (req, url, body) => {
    state.notes = String(body.notes ?? '');
    saveState(state);
    return { ok: true };
  },

  // プレイヤーが AI との会話をリセットした（/clear）ときに、既読と AI のメモを消す
  'POST /api/reset-read': () => {
    fs.rmSync(READ_LOG, { force: true });
    fs.rmSync(path.join(DESK_DIR, 'notes'), { recursive: true, force: true });
    return publicState();
  },

  'POST /api/submit': (req, url, body) => {
    if (state.phase < lastPhase) return [400, { error: '最終弁論の段階ではありません' }];
    if (state.judging?.status === 'running' || state.result) return [409, { error: '提出済みです' }];

    const text = String(body.text ?? '').trim();
    if (!text) return [400, { error: '最終弁論が空です' }];
    // 引用された証拠番号を拾い、存在しないもの・未入手のものを判定役に伝える
    const cited = new Set(text.match(ID_PATTERN) ?? []);
    const unknownIds = [...cited].filter((id) => !docById.has(id));
    const lockedIds = [...cited].filter((id) => docById.has(id) && !isUnlocked(docById.get(id)));
    const unlockedIds = manifest.docs.filter(isUnlocked).map((d) => d.id);

    state.judging = { status: 'running', startedAt: new Date().toISOString(), text };
    saveState(state);
    runJudge({ text, charges: manifest.charges, unlockedIds, unknownIds, lockedIds }, (err, data) => {
      if (err) {
        console.error(err.message);
        state.judging = { ...state.judging, status: 'error', error: err.message };
      } else {
        state.result = { ...data, unknownIds, lockedIds, judgedAt: new Date().toISOString() };
        state.judging = { ...state.judging, status: 'done' };
      }
      saveState(state);
    });
    return publicState();
  },

  // 最終弁論の下書きは desk/最終弁論.md（画面とチャットの両方から編集できる）
  'GET /api/pleading': () => ({ text: fs.readFileSync(PLEADING_FILE, 'utf8') }),

  'POST /api/pleading': (req, url, body) => {
    fs.writeFileSync(PLEADING_FILE, String(body.text ?? ''));
    return { ok: true };
  },

  'POST /api/restart': () => {
    state = { phase: 1, enabled: [], notes: '', result: null, judging: null };
    fs.rmSync(READ_LOG, { force: true });
    fs.rmSync(path.join(DESK_DIR, 'notes'), { recursive: true, force: true });
    fs.copyFileSync(PLEADING_TEMPLATE, PLEADING_FILE);
    saveState(state);
    syncDesk();
    return publicState();
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    const route = routes[`${req.method} ${url.pathname}`];
    if (route) {
      const body = req.method === 'POST' ? await readBody(req) : {};
      const out = await route(req, url, body);
      return Array.isArray(out) ? send(res, out[0], out[1]) : send(res, 200, out);
    }
    if (req.method !== 'GET') return send(res, 404, { error: 'not found' });

    const file = STATIC[url.pathname] ?? path.join(ROOT, 'web', url.pathname === '/' ? 'index.html' : url.pathname);
    if (!file.startsWith(path.join(ROOT, 'web')) && !Object.values(STATIC).includes(file)) return send(res, 403, 'forbidden', 'text/plain');
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, 'not found', 'text/plain');
      send(res, 200, data, MIME[path.extname(file)] ?? 'application/octet-stream');
    });
  } catch (err) {
    console.error(err);
    send(res, 500, { error: String(err.message ?? err) });
  }
});

syncDesk();
server.listen(PORT, () => {
  console.log(`法廷ミステリー：http://localhost:${PORT}`);
  console.log(`AIの机：${DESK_DIR}（ここで claude を起動）`);
});
