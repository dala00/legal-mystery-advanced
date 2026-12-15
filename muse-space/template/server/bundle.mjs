// データ束（base64 → gzip → JSON）をサーバー側で展開する。
// このファイルはサーバー側でだけ読み込むこと。クライアントのバンドルに入れてはいけない。
//
// 使うのは Web 標準 API（DecompressionStream と crypto.subtle）だけ。Node.js なら 20 以上で動く。
// 動的 import（import(...)）を禁止する実行環境があるので、このファイルでは使わない。

function base64ToBytes(text) {
  const clean = text.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(clean, 'base64'));
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function gunzip(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('この実行環境には DecompressionStream がないので、データ束を展開できません。');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function sha256Hex(bytes) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('この実行環境には crypto.subtle がないので、データ束を照合できません。');
  const digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// 束のテキストを展開して { data, plainSha256 } を返す。
// plainSha256 は bundle-meta.json の plainSha256 と一致するはずの値（中身を見ずに照合できる）
export async function unpack(bundleText, expectedFormat) {
  if (typeof bundleText !== 'string' || bundleText.length < 100) throw new Error('データ束が空です。束のファイルをそのままコピーできているか確かめてください。');
  const plain = await gunzip(base64ToBytes(bundleText));
  const data = JSON.parse(new TextDecoder().decode(plain));
  if (data.format !== expectedFormat) throw new Error(`データ束の種類が違います（期待：${expectedFormat}、実際：${data.format}）。資料束と判定基準束を取り違えていないか確かめてください。`);
  return { data, plainSha256: await sha256Hex(plain) };
}
