// 本物の資料の整合（中身には触れず、点数・番号・種類だけを確かめる）と、案内に書いた数値
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ID_PATTERN, countChars } from '../template/server/game.mjs';
import { LAYOUT_KINDS } from './render-kinds.mjs';
import { MUSE, ROOT, read, unpackText } from './helpers.mjs';

const manifest = JSON.parse(read(ROOT, 'case', 'manifest.json'));
const docKinds = JSON.parse(read(ROOT, 'case', 'doc-kinds.json'));
const meta = JSON.parse(read(MUSE, 'bundle', 'bundle-meta.json'));
const bundle = unpackText(read(MUSE, 'bundle', 'docs.bundle.txt'));

test('manifest の資料と case/docs のファイルが 1 対 1 で対応する', () => {
  const files = fs.readdirSync(path.join(ROOT, 'case', 'docs')).sort();
  assert.deepEqual(manifest.docs.map((d) => d.file).sort(), files);
  assert.equal(new Set(manifest.docs.map((d) => d.id)).size, manifest.docs.length, '証拠番号が重複している');
});

test('証拠番号は、最終弁論から拾える形をしている', () => {
  for (const d of manifest.docs) assert.deepEqual(d.id.match(ID_PATTERN), [d.id]);
});

test('段階：資料の段階は定義済みで、プレイは段階 1 から始まり、最後の段階まで連番', () => {
  const ids = manifest.phases.map((p) => p.id);
  assert.deepEqual(ids, ids.map((_, i) => i));
  for (const d of manifest.docs) assert.ok(ids.includes(d.phase));
  for (const p of manifest.phases) assert.ok(p.name);
});

test('資料の種類（kind）は、すべて doc-kinds.json に実務メモがある', () => {
  for (const d of manifest.docs) {
    const k = docKinds[d.kind];
    assert.ok(k, `doc-kinds.json に無い種類：${d.kind}`);
    for (const key of ['name', 'who', 'purpose', 'pitfalls']) assert.ok(k[key]);
  }
});

test('紙の様式を持つ種類は、render.js が知っている名前だけ', () => {
  // render.js の様式表にある種類のうち、この事件で使っているものが 1 つ以上あること（様式表の名前が変わったら気づく）
  const used = new Set(manifest.docs.map((d) => d.kind));
  assert.ok(LAYOUT_KINDS.some((k) => used.has(k)));
});

test('束の中身が manifest と一致する（点数・段階別点数・字数・上限）', () => {
  assert.equal(bundle.docs.length, manifest.docs.length);
  assert.deepEqual(bundle.docs.map(({ id, phase, category, kind, title }) => ({ id, phase, category, kind, title })), manifest.docs.map(({ id, phase, category, kind, title }) => ({ id, phase, category, kind, title })));
  const byPhase = {};
  for (const d of manifest.docs) byPhase[d.phase] = (byPhase[d.phase] ?? 0) + 1;
  assert.deepEqual(meta.docsByPhase, byPhase);
  assert.equal(meta.docCount, manifest.docs.length);
  assert.equal(meta.deskLimit, manifest.deskLimit);
  assert.equal(bundle.deskLimit, manifest.deskLimit);
  assert.deepEqual(bundle.charges, manifest.charges);
  for (const d of bundle.docs) {
    assert.equal(d.chars, countChars(d.text));
    assert.ok(!d.text.includes('\r'));
    assert.equal(d.text, read(ROOT, 'case', 'docs', manifest.docs.find((m) => m.id === d.id).file));
  }
  assert.equal(bundle.pleadingTemplate, read(ROOT, 'server', 'pleading-template.md'));
});

test('どの資料も 1 点だけなら上限に収まる（渡せない資料が無い）', () => {
  for (const d of bundle.docs) assert.ok(d.chars <= manifest.deskLimit, d.id);
});

test('MUSE-SPACE.md の検証手順に書いた数値が、束と合っている', () => {
  const guide = read(ROOT, 'MUSE-SPACE.md');
  const law = bundle.docs.find((d) => d.id === '法-01');
  assert.equal(law.phase, 0, '検証で使う 法-01 は常設資料であること');
  assert.ok(guide.includes(`\`chars\` が ${law.chars}。`) && guide.includes(`\`memoryChars\` が ${law.chars} |`), '項目 7 の字数');
  const initial = bundle.docs.filter((d) => d.phase <= 1);
  assert.ok(guide.includes(`\`docs\` が ${initial.length} 点（段階 0 と段階 1 の合計）`), '項目 4 の点数');
  assert.ok(guide.includes(`\`deskLimit\` が ${manifest.deskLimit}、`), '項目 4 の上限');
  // 項目 5：甲1 は段階 1 では届いていない
  assert.ok(bundle.docs.find((d) => d.id === '甲1').phase > 1);
  // 項目 8：段階 2 の資料を全部渡すと上限を超える（拒否を確かめられる）
  const stage2 = bundle.docs.filter((d) => d.phase <= 2).reduce((n, d) => n + d.chars, 0);
  assert.ok(stage2 > manifest.deskLimit);
  assert.ok(guide.includes(`資料 ${meta.docCount} 点・${meta.totalChars.toLocaleString('en-US')} 字を確認`), '報告の例の点数と字数');
  assert.ok(guide.includes(`合計 ${manifest.deskLimit.toLocaleString('en-US')} 字まで`), '相棒プロトコルの上限');
});
