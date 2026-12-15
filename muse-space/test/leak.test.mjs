// ネタバレの混入チェック：案内・テンプレート・テスト・README などの「誰でも読むファイル」に、
// 資料の本文・未解放資料の題名・判定基準の断片が平文で入っていないこと。
//
// 断片は、コミット済みの束を展開してその場で作る。このテスト自体には、事件の語句を書かない。
// 見つかったときも、断片そのものは表示せず、ファイル名と位置だけを表示する。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MUSE, ROOT, read, walk, unpackText } from './helpers.mjs';

const MIN = 12; // これより短い断片は、ありふれた言い回しと区別できないので見ない
const docsBundle = unpackText(read(MUSE, 'bundle', 'docs.bundle.txt'));
const judgeBundle = unpackText(read(MUSE, 'bundle', 'judge.bundle.txt'));

// 文や表のセルの単位に切る
const pieces = (text) =>
  text
    .split(/[\n。|]/)
    .map((s) => s.replace(/^[\s　#>*\-・]+|[\s　]+$/g, ''))
    .filter((s) => [...s].length >= MIN);

const fragments = new Set();
for (const d of docsBundle.docs) for (const p of pieces(d.text)) fragments.add(p);
for (const p of pieces(judgeBundle.criteria)) fragments.add(p);
// 最初の段階ではまだ届いていない資料の題名と、公訴事実の要旨
for (const d of docsBundle.docs) if (d.phase >= 2 && [...d.title].length >= 6) fragments.add(d.title);
for (const c of docsBundle.charges) for (const p of pieces(String(c.summary ?? ''))) fragments.add(p);
// 画面や README に元から出ている文言（最終弁論のひな形、段階の名前と説明）は、ネタバレではない
for (const p of pieces(docsBundle.pleadingTemplate)) fragments.delete(p);
for (const ph of docsBundle.phases) for (const p of pieces(`${ph.name}\n${ph.description ?? ''}`)) fragments.delete(p);

// この作業で追加・変更した、誰でも読むファイル
const publicFiles = [
  path.join(ROOT, 'MUSE-SPACE.md'),
  path.join(ROOT, 'README.md'),
  path.join(ROOT, 'AGENTS.md'),
  path.join(ROOT, 'LICENSE'),
  ...walk(MUSE).filter((f) => !/[\\/]bundle[\\/][^\\/]+\.bundle\.txt$/.test(f)),
]
  .filter((f) => fs.existsSync(f))
  // render.js と style.css は、公開済みの web/ の無改変コピー（同一であることは render.test.mjs が確かめる）なので対象外
  .filter((f) => !/[\\/]template[\\/]client[\\/](render\.js|style\.css)$/.test(f));

test('断片の用意ができている', () => {
  assert.ok(fragments.size > 1000, `断片が少なすぎる（${fragments.size}）`);
  assert.ok(publicFiles.length > 15);
  assert.ok(publicFiles.some((f) => f.endsWith('app.js')) && publicFiles.some((f) => f.endsWith('MUSE-SPACE.md')));
});

test('誰でも読むファイルに、資料・判定基準の断片が入っていない', () => {
  const hits = [];
  for (const file of publicFiles) {
    const content = fs.readFileSync(file, 'utf8');
    for (const frag of fragments) {
      const at = content.indexOf(frag);
      if (at >= 0) hits.push(`${path.relative(ROOT, file)} の ${content.slice(0, at).split('\n').length} 行目（${[...frag].length} 字）`);
    }
  }
  assert.deepEqual(hits, []);
});

test('束のファイルは base64 の 1 行だけで、平文を含まない', () => {
  for (const name of ['docs.bundle.txt', 'judge.bundle.txt']) {
    assert.match(fs.readFileSync(path.join(MUSE, 'bundle', name), 'utf8'), /^[A-Za-z0-9+/=]+\n$/);
  }
});

test('bundle-meta.json は、数とチェックサムだけ（題名や本文を持たない）', () => {
  const meta = JSON.parse(read(MUSE, 'bundle', 'bundle-meta.json'));
  const strings = [];
  JSON.stringify(meta, (k, v) => (typeof v === 'string' && strings.push(v), v));
  for (const s of strings) assert.match(s, /^[0-9a-f]+$/);
  assert.deepEqual(Object.keys(meta).sort(), ['deskLimit', 'docCount', 'docsByPhase', 'files', 'format', 'totalChars', 'totalCharsWithHeaders', 'version']);
});
