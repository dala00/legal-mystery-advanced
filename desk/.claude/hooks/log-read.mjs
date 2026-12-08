// AI が読んだ資料を記録する（ゲーム画面の「AI既読」表示と、渡せる字数の上限の計算に使う）
// Read はそのファイルを、Grep は検索結果に出てきたファイルを既読とみなす。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SAVE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'save');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));

const files = new Set();
if (input.tool_name === 'Read') {
  const f = input.tool_input?.file_path;
  if (f && /[\\/]docs[\\/][^\\/]+\.md$/i.test(f)) files.add(path.basename(f));
} else {
  for (const m of JSON.stringify(input.tool_response ?? '').matchAll(/(?:ho|ji|ko|otsu|rui)-\d+\.md|kiso\.md/g)) files.add(m[0]);
}

if (files.size) {
  fs.mkdirSync(SAVE, { recursive: true });
  const time = new Date().toISOString();
  const lines = [...files].map((file) => JSON.stringify({ time, tool: input.tool_name, file }) + '\n').join('');
  fs.appendFileSync(path.join(SAVE, 'read-log.jsonl'), lines);
}
