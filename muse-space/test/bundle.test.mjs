// データ束：同じ入力から同じ束ができること、コミット済みの束と案内の値が最新であること
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { buildBundles, pack, guideBlock, updateGuide, DOCS_FORMAT, JUDGE_FORMAT } from '../build-bundle.mjs';
import { unpack } from '../template/server/bundle.mjs';
import { MUSE, ROOT, FIXTURE, read, walk, buildFixture, buildReal, unpackText } from './helpers.mjs';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

test('同じ入力から、毎回同じ束とチェックサムができる', () => {
  const a = buildFixture();
  const b = buildFixture();
  assert.deepEqual(a.files, b.files);
  assert.deepEqual(a.meta, b.meta);
  const ra = buildReal();
  const rb = buildReal();
  assert.deepEqual(ra.files, rb.files);
});

test('gzip ヘッダーの作成時刻と OS を固定している（環境で変わらない）', () => {
  const gz = Buffer.from(pack({ hello: 'こんにちは' }).text, 'base64');
  assert.equal(gz.readUInt32LE(4), 0);
  assert.equal(gz[9], 255);
});

test('束は改行なしの 1 行（末尾の改行だけ）', () => {
  for (const [name, text] of Object.entries(buildFixture().files)) {
    if (!name.endsWith('.txt')) continue;
    assert.match(text, /^[A-Za-z0-9+/=]+\n$/);
  }
});

test('入力の改行が CRLF でも LF でも同じ束になる', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-crlf-'));
  try {
    fs.cpSync(FIXTURE, tmp, { recursive: true });
    for (const file of walk(tmp)) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'));
    const crlf = buildBundles({ caseDir: path.join(tmp, 'case'), judgeDir: path.join(tmp, 'judge'), pleadingTemplateFile: path.join(tmp, 'pleading-template.md') });
    assert.deepEqual(crlf.files, buildFixture().files);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('サーバー側の unpack で展開でき、plainSha256 がメタデータと一致する', async () => {
  const { files, meta } = buildFixture();
  const docs = await unpack(files['docs.bundle.txt'], DOCS_FORMAT);
  assert.equal(docs.plainSha256, meta.files['docs.bundle.txt'].plainSha256);
  assert.equal(docs.data.docs.length, meta.docCount);
  const judge = await unpack(files['judge.bundle.txt'], JUDGE_FORMAT);
  assert.equal(judge.plainSha256, meta.files['judge.bundle.txt'].plainSha256);
  assert.ok(!judge.data.criteria.startsWith('---'), 'エージェント定義の前書きは外してある');
  // 資料束と判定基準束を取り違えたら気づける
  await assert.rejects(unpack(files['judge.bundle.txt'], DOCS_FORMAT), /種類が違います/);
  await assert.rejects(unpack('', DOCS_FORMAT), /空です/);
});

test('コミット済みの束は、いまの資料・判定基準から作ったものと一致する', () => {
  const { files } = buildReal();
  for (const [name, text] of Object.entries(files)) {
    assert.equal(read(MUSE, 'bundle', name), text, `muse-space/bundle/${name} が古い。node muse-space/build-bundle.mjs を実行する`);
  }
});

test('bundle-meta.json の値が、束の実物と合っている', () => {
  const meta = JSON.parse(read(MUSE, 'bundle', 'bundle-meta.json'));
  let total = 0;
  for (const [name, f] of Object.entries(meta.files)) {
    const text = read(MUSE, 'bundle', name);
    assert.equal(Buffer.byteLength(text), f.bytes);
    assert.equal(sha256(text), f.sha256);
    assert.equal(sha256(zlib.gunzipSync(Buffer.from(text, 'base64'))), f.plainSha256);
  }
  const docs = unpackText(read(MUSE, 'bundle', 'docs.bundle.txt')).docs;
  assert.equal(docs.length, meta.docCount);
  for (const d of docs) total += d.chars;
  assert.equal(total, meta.totalChars);
  assert.equal(Object.values(meta.docsByPhase).reduce((a, b) => a + b, 0), meta.docCount);
});

test('MUSE-SPACE.md の「照合する値」が bundle-meta.json と一致する', () => {
  const meta = JSON.parse(read(MUSE, 'bundle', 'bundle-meta.json'));
  const guide = read(ROOT, 'MUSE-SPACE.md');
  assert.ok(guide.includes(guideBlock(meta)), 'MUSE-SPACE.md の値が古い。node muse-space/build-bundle.mjs を実行する');
  assert.equal(updateGuide(guide, meta), guide);
});
