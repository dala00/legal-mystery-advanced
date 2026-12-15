// render.js の様式表（LAYOUTS）は export されていないので、ソースから種類の名前を読み取る
// （render.js は Claude Code 版と同一に保つため、テストのために書き換えない）
import { MUSE, read } from './helpers.mjs';

const src = read(MUSE, 'template', 'client', 'render.js');
const table = src.match(/const LAYOUTS = \{([\s\S]*?)\};/)[1];

// 種類 → 様式（例：供述調書 → statement）
export const LAYOUTS = Object.fromEntries([...table.matchAll(/^\s*([^\s:]+):\s*'([a-z]+)'/gm)].map((m) => [m[1], m[2]]));
export const LAYOUT_KINDS = Object.keys(LAYOUTS);
