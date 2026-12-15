// Muse スペース用のデータ束を作る（作者が実行する。プレイヤーの Muse には実行させない）
//
//   node muse-space/build-bundle.mjs          束を作り直し、MUSE-SPACE.md のチェックサム欄も更新する
//   node muse-space/build-bundle.mjs --check  コミット済みの束が、いまの資料から作ったものと一致するか確かめる
//
// 出力（muse-space/bundle/）
//   docs.bundle.txt   資料束：manifest・種類の実務メモ・最終弁論のひな形・全資料の本文
//   judge.bundle.txt  判定基準束：裁判官の設定（真相入り）
//   bundle-meta.json  点数・字数・チェックサム（中身に触れない情報だけ）
//
// 束は「JSON → gzip → base64（改行なしの 1 行）」。人や AI が開いても読めない形にしてあり、
// スペースのサーバー側コード（template/server/bundle.mjs）だけが展開する。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { countChars } from './template/server/game.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
export const BUNDLE_DIR = path.join(HERE, 'bundle');
export const GUIDE_FILE = path.join(ROOT, 'MUSE-SPACE.md');
export const DOCS_FORMAT = 'legal-mystery-docs/1';
export const JUDGE_FORMAT = 'legal-mystery-judge/1';

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
// Windows で作業すると改行が CRLF になっていることがある。どの環境で作っても同じ束になるよう LF にそろえる
const lf = (text) => text.replace(/\r\n/g, '\n');
const readText = (file) => lf(fs.readFileSync(file, 'utf8'));

// gzip のヘッダーには作成時刻と OS の種類が入る。どちらも固定して、同じ入力なら同じバイト列にする
export function pack(obj) {
  const plain = Buffer.from(JSON.stringify(obj), 'utf8');
  const gz = zlib.gzipSync(plain, { level: 9 });
  gz.writeUInt32LE(0, 4); // MTIME
  gz[9] = 255; // OS = unknown
  const text = gz.toString('base64') + '\n';
  return { text, bytes: Buffer.byteLength(text), sha256: sha256(text), plainSha256: sha256(plain) };
}

// 判定基準の原文。開発中は judge/.claude/agents/judge.md、公開版は圧縮した judge/agent.dat
export function readJudgeCriteria(judgeDir) {
  const md = path.join(judgeDir, '.claude', 'agents', 'judge.md');
  let text;
  if (fs.existsSync(md)) {
    text = readText(md);
  } else {
    const packed = fs.readFileSync(path.join(judgeDir, 'agent.dat'), 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('');
    text = lf(zlib.gunzipSync(Buffer.from(packed, 'base64')).toString('utf8'));
  }
  // Claude Code のエージェント定義の前書き（name / description）は、スペースの裁判官には要らない
  return text.replace(/^---\n[\s\S]*?\n---\n+/, '');
}

export function buildBundles({ caseDir, judgeDir, pleadingTemplateFile }) {
  const manifest = JSON.parse(readText(path.join(caseDir, 'manifest.json')));
  const docKinds = JSON.parse(readText(path.join(caseDir, 'doc-kinds.json')));

  const docs = manifest.docs.map((d) => {
    const text = readText(path.join(caseDir, 'docs', d.file));
    return { id: d.id, phase: d.phase, category: d.category, kind: d.kind, title: d.title, chars: countChars(text), text };
  });

  const docsBundle = pack({
    format: DOCS_FORMAT,
    title: manifest.title,
    caseNumber: manifest.caseNumber,
    phases: manifest.phases,
    charges: manifest.charges,
    deskLimit: manifest.deskLimit,
    docKinds,
    pleadingTemplate: readText(pleadingTemplateFile),
    docs,
  });
  const judgeBundle = pack({ format: JUDGE_FORMAT, criteria: readJudgeCriteria(judgeDir) });

  const docsByPhase = {};
  for (const d of docs) docsByPhase[d.phase] = (docsByPhase[d.phase] ?? 0) + 1;
  const fileMeta = ({ bytes, sha256, plainSha256 }) => ({ bytes, sha256, plainSha256 });
  const meta = {
    format: 1,
    // 束の版。資料か判定基準が 1 文字でも変わると変わる
    version: sha256(docsBundle.plainSha256 + judgeBundle.plainSha256).slice(0, 12),
    docCount: docs.length,
    docsByPhase,
    // 字数は画面と同じ数え方（メールのインターネットヘッダーを除く）
    totalChars: docs.reduce((n, d) => n + d.chars, 0),
    totalCharsWithHeaders: docs.reduce((n, d) => n + d.text.length, 0),
    deskLimit: manifest.deskLimit,
    files: { 'docs.bundle.txt': fileMeta(docsBundle), 'judge.bundle.txt': fileMeta(judgeBundle) },
  };
  return {
    files: {
      'docs.bundle.txt': docsBundle.text,
      'judge.bundle.txt': judgeBundle.text,
      'bundle-meta.json': JSON.stringify(meta, null, 2) + '\n',
    },
    meta,
  };
}

// MUSE-SPACE.md の「照合する値」の表。束を作り直すたびに書き換える
const GUIDE_BEGIN = '<!-- bundle-meta:begin（muse-space/build-bundle.mjs が書き換える。手で編集しない） -->';
const GUIDE_END = '<!-- bundle-meta:end -->';

export function guideBlock(meta) {
  const phases = Object.entries(meta.docsByPhase).map(([p, n]) => `段階${p}：${n}点`).join('、');
  const f = meta.files;
  return [
    GUIDE_BEGIN,
    '| 項目 | 値 |',
    '|---|---|',
    `| 束の版（version） | \`${meta.version}\` |`,
    `| 資料の点数（docCount） | ${meta.docCount} |`,
    `| 段階別の点数（docsByPhase） | ${phases} |`,
    `| 総字数（totalChars、メールのヘッダーを除く） | ${meta.totalChars} |`,
    `| AIに渡せる上限（deskLimit） | ${meta.deskLimit} |`,
    `| \`docs.bundle.txt\` のバイト数 | ${f['docs.bundle.txt'].bytes} |`,
    `| \`docs.bundle.txt\` の SHA256 | \`${f['docs.bundle.txt'].sha256}\` |`,
    `| \`docs.bundle.txt\` を展開した中身の SHA256（docsPlainSha256） | \`${f['docs.bundle.txt'].plainSha256}\` |`,
    `| \`judge.bundle.txt\` のバイト数 | ${f['judge.bundle.txt'].bytes} |`,
    `| \`judge.bundle.txt\` の SHA256 | \`${f['judge.bundle.txt'].sha256}\` |`,
    `| \`judge.bundle.txt\` を展開した中身の SHA256（judgePlainSha256） | \`${f['judge.bundle.txt'].plainSha256}\` |`,
    GUIDE_END,
  ].join('\n');
}

export function updateGuide(guideText, meta) {
  const a = guideText.indexOf(GUIDE_BEGIN);
  const b = guideText.indexOf(GUIDE_END);
  if (a < 0 || b < 0) throw new Error('MUSE-SPACE.md に bundle-meta の目印がありません');
  return guideText.slice(0, a) + guideBlock(meta) + guideText.slice(b + GUIDE_END.length);
}

export const defaultInputs = () => ({
  caseDir: path.join(ROOT, 'case'),
  judgeDir: path.join(ROOT, 'judge'),
  pleadingTemplateFile: path.join(ROOT, 'server', 'pleading-template.md'),
});

function main() {
  const check = process.argv.includes('--check');
  const { files, meta } = buildBundles(defaultInputs());
  const guide = fs.existsSync(GUIDE_FILE) ? readText(GUIDE_FILE) : null;
  const nextGuide = guide == null ? null : updateGuide(guide, meta);

  if (check) {
    const stale = Object.entries(files).filter(([name, text]) => {
      const file = path.join(BUNDLE_DIR, name);
      return !fs.existsSync(file) || readText(file) !== text;
    }).map(([name]) => `muse-space/bundle/${name}`);
    if (guide != null && guide !== nextGuide) stale.push('MUSE-SPACE.md');
    if (stale.length) {
      console.error(`束が古くなっています：${stale.join('、')}\nnode muse-space/build-bundle.mjs を実行してください。`);
      process.exit(1);
    }
    console.log(`束は最新です（version ${meta.version}）`);
    return;
  }

  fs.mkdirSync(BUNDLE_DIR, { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(BUNDLE_DIR, name), text);
  if (nextGuide != null && nextGuide !== guide) fs.writeFileSync(GUIDE_FILE, nextGuide);
  console.log(`束を作りました：version ${meta.version}、資料 ${meta.docCount} 点、${meta.totalChars.toLocaleString()} 字`);
  for (const [name, f] of Object.entries(meta.files)) console.log(`  ${name}  ${f.bytes.toLocaleString()} バイト  sha256 ${f.sha256}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
