// 机（desk/）の外を読ませない。ゲームの仕組みとして、渡していない資料は AI から見えてはいけない。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DESK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..').toLowerCase();
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const ti = input.tool_input ?? {};
const cwd = input.cwd ?? DESK;

function block(reason) {
  console.error(`ブロック：${reason}。この机（desk/）の中の資料だけを使ってください。`);
  process.exit(2);
}

const inside = (p) => {
  const abs = path.resolve(cwd, p).toLowerCase();
  return abs === DESK || abs.startsWith(DESK + path.sep);
};

for (const p of [ti.file_path, ti.path, ti.notebook_path].filter(Boolean)) {
  if (!inside(p)) block(`${p} は机の外です`);
}
// Grep の pattern は検索語（正規表現）なので調べない
const globs = input.tool_name === 'Glob' ? [ti.pattern, ti.glob] : [ti.glob];
for (const p of globs.filter((v) => typeof v === 'string')) {
  // 絶対パス（C:\…、/Users/…、~/…）と親ディレクトリを指すパターンは止める
  if (/(^|[\\/])\.\.([\\/]|$)/.test(p) || /^([a-z]:|[\\/]|~)/i.test(p)) block(`${p} は机の外を指しています`);
}
// 書き込めるのは自分用のメモ（notes/）と最終弁論の下書きだけ。資料や、この見張り役（.claude/）は書き換えさせない
if (['Edit', 'Write', 'NotebookEdit'].includes(input.tool_name)) {
  const rel = path.relative(DESK, path.resolve(cwd, ti.file_path ?? ti.notebook_path ?? '').toLowerCase());
  if (!(rel === '最終弁論.md' || rel.startsWith('notes' + path.sep))) block(`${rel} は書き換えられません（notes/ と 最終弁論.md だけ書けます）`);
}
// コマンドは最終弁論の提出だけを許す。ほかを許すと、ゲームのサーバーに直接問い合わせて
// 渡していない資料や判定結果を見たり、既読の記録をすり抜けて資料を読んだりできてしまう
if (typeof ti.command === 'string' && !/^node \.claude\/tools\/submit\.mjs( 最終弁論\.md| status)?\s*$/.test(ti.command.trim())) {
  block('コマンドは使えません。資料は Read か Grep で読み、提出は /judge を使ってください');
}
process.exit(0);
