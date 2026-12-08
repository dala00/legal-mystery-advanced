// 最終弁論をゲームのサーバーへ提出し、判決を待って表示する。
// 判定はサーバーが別プロセスの判定役（このフォルダからは見えない）に任せる。
//   node .claude/tools/submit.mjs 最終弁論.md   … 提出して判決を待つ
//   node .claude/tools/submit.mjs status         … 判定の状況を確認する
import fs from 'node:fs';

const BASE = process.env.GAME_URL ?? 'http://localhost:8787';
const arg = process.argv[2] ?? '最終弁論.md';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

function print(s) {
  const r = s.result;
  const label = { accepted: '認容', partial: '一部認容', rejected: '排斥' };
  console.log(`# 判決（${r.score}点）\n\n${r.judgment}\n`);
  console.log('## 公訴事実ごとの判断');
  for (const c of r.counts) console.log(`- 公訴事実${c.count}：${c.ruling}（弁護側主張：${label[c.evaluation]}）\n  ${c.reason}`);
  console.log(`\n## 真相の見立てについて（${label[r.culprit.evaluation]}）\n${r.culprit.reason}`);
  console.log(`\n## 講評\n${r.feedback}`);
  if (r.unknownIds?.length) console.log(`\n※ 存在しない証拠番号の引用：${r.unknownIds.join('、')}`);
  console.log('\n（事件の真相の全文は、ゲーム画面の「最終弁論」タブで見られます）');
}

try {
  if (arg !== 'status') {
    const text = fs.readFileSync(arg, 'utf8');
    const { status, data } = await call('POST', '/api/submit', { text });
    if (status !== 200) {
      console.log(`提出できませんでした：${data.error}`);
      process.exit(1);
    }
    console.log('提出しました。判定を待っています（数分かかります）…');
  }
  for (let i = 0; i < 120; i++) {
    const { data: s } = await call('GET', '/api/state');
    if (s.result) {
      print(s);
      process.exit(0);
    }
    if (s.judging?.status === 'error') {
      console.log(`判定に失敗しました：${s.judging.error}`);
      process.exit(1);
    }
    if (!s.judging) {
      console.log('まだ提出されていません。');
      process.exit(1);
    }
    await sleep(5000);
  }
  console.log('まだ判定中です。しばらくしてから `node .claude/tools/submit.mjs status` で確認してください。');
} catch (e) {
  console.log(`ゲームのサーバーに接続できません（${BASE}）。サーバーが起動しているか確認してください。\n${e.message}`);
  process.exit(1);
}
