import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { buildBundles, defaultInputs } from '../build-bundle.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MUSE = path.resolve(HERE, '..');
export const ROOT = path.resolve(MUSE, '..');
export const FIXTURE = path.join(HERE, 'fixture');

export const lf = (s) => s.replace(/\r\n/g, '\n');
export const read = (...p) => lf(fs.readFileSync(path.join(...p), 'utf8'));

export const fixtureInputs = () => ({
  caseDir: path.join(FIXTURE, 'case'),
  judgeDir: path.join(FIXTURE, 'judge'),
  pleadingTemplateFile: path.join(FIXTURE, 'pleading-template.md'),
});
export const buildFixture = () => buildBundles(fixtureInputs());
export const buildReal = () => buildBundles(defaultInputs());

export const unpackText = (text) => JSON.parse(zlib.gunzipSync(Buffer.from(text, 'base64')).toString('utf8'));

export function memoryStore(initial = null) {
  let state = initial;
  return {
    saves: 0,
    load: async () => structuredClone(state),
    async save(s) {
      this.saves += 1;
      state = structuredClone(s);
    },
    peek: () => state,
  };
}

// ディレクトリ以下のファイルを再帰的に列挙する
export function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}
