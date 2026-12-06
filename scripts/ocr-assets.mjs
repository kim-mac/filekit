import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import models from './ocr-models.json' with { type: 'json' };

const require = createRequire(import.meta.url);
const cache = resolve('.cache/ocr');
const output = resolve('public/workers/pdf/ocr');
const licenses = resolve('public/licenses/pdf');
const tesseract = dirname(require.resolve('tesseract.js/package.json'));
const core = dirname(require.resolve('tesseract.js-core/package.json'));
const docx = resolve(dirname(require.resolve('docx')), '..');
const worker = resolve(tesseract, 'dist/worker.min.js');
const binaries = ['tesseract-core', 'tesseract-core-simd'].flatMap(name =>
  ['js', 'wasm'].map(extension => `${name}.${extension}`));
export const ocrAssets = [worker, ...binaries.map(file => resolve(core, file))];

const valid = (bytes, asset) => bytes?.length === asset.bytes &&
  createHash('sha256').update(bytes).digest('hex') === asset.sha256;

async function stageModel(repo, revision, code, asset) {
  const filename = `${code}.traineddata`;
  const cached = resolve(cache, revision, filename);
  let bytes = await readFile(cached).catch(() => undefined);
  if (!valid(bytes, asset)) {
    const url = `https://raw.githubusercontent.com/tesseract-ocr/${repo}/${revision}/${filename}`;
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`Could not stage OCR model ${repo}/${filename}: HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
    if (!valid(bytes, asset)) throw new Error(`Checksum mismatch for OCR model ${repo}/${filename}`);
    await writeFile(cached, bytes);
  }
  await writeFile(resolve(output, revision, filename), bytes);
}

await mkdir(output, { recursive: true });
await mkdir(licenses, { recursive: true });
for (const { revision } of Object.values(models)) {
  await mkdir(resolve(cache, revision), { recursive: true });
  await mkdir(resolve(output, revision), { recursive: true });
}

// v7's browser worker loads in-memory packs by .code but reads .data when
// initializing the language list. Match the pinned build before correcting it.
const source = await readFile(worker, 'utf8');
const languageNames = 'return"string"==typeof t?t:t.data})).join("+")';
if (source.split(languageNames).length !== 2) throw new Error('Review the Tesseract in-memory language initialization patch.');
await Promise.all([
  writeFile(resolve(output, 'tesseract-worker.js'), source
    .replace(languageNames, languageNames.replace('t.data', 't.code'))
    .replace(/\n\/\/# sourceMappingURL=[^\n]*/u, '')),
  copyFile(resolve(tesseract, 'dist/worker.min.js.LICENSE.txt'), resolve(output, 'worker.min.js.LICENSE.txt')),
  ...binaries.map(file => copyFile(resolve(core, file), resolve(output, file))),
  copyFile(resolve(tesseract, 'LICENSE.md'), resolve(licenses, 'Tesseract.js-Apache-2.0.txt')),
  copyFile(resolve(core, 'LICENSE'), resolve(licenses, 'Tesseract-core-Apache-2.0.txt')),
  copyFile(resolve(dirname(require.resolve('wasm-feature-detect/package.json')), 'LICENSE'),
    resolve(licenses, 'wasm-feature-detect-Apache-2.0.txt')),
  copyFile(resolve(docx, 'LICENSE'), resolve(licenses, 'docx-MIT.txt')),
  cp(resolve('licenses/pdf/ocr'), resolve(licenses, 'ocr'), { recursive: true }),
  ...Object.values(models).flatMap(({ repo, revision, assets }) =>
    Object.entries(assets).map(([code, asset]) => stageModel(repo, revision, code, asset))),
]);
