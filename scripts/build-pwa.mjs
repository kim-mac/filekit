import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as bundle } from 'esbuild';
import { versionedAssetPath } from '../lib/pwa/asset-version.mjs';
import { isShellPage } from './shell-pages.mjs';

const output = resolve(process.argv[2] ?? 'out');
const assets = Object.create(null);
const precache = [];
const rootAssets = ['manifest.webmanifest', 'favicon.ico', 'favicon.png'];
const versionedFiles = [];
const fingerprint = createHash('sha256');
const files = (await readdir(output, { recursive: true, withFileTypes: true }))
  .filter(file => file.isFile())
  .map(file => relative(output, join(file.parentPath, file.name)).split(sep).join('/'))
  .sort();

for (const file of files) {
  // The export is the allowlist. Exclude source maps and server configuration.
  const shellPage = isShellPage(file);
  const publicPage = /^(?:tools|compare)(?:\/[a-z0-9-]+)?\/|^(?:about|formats|privacy)\//.test(file) &&
    /(?:^|\/)(?:index\.(?:html|txt)|__[^/]+\.txt)$/.test(file);
  const page = shellPage || publicPage;
  const discovery = /^(?:robots\.txt|sitemap\.xml|llms(?:-full)?\.txt|share\/[a-z0-9-]+\.png)$/.test(file);
  const staticFile = /^(_next\/static|brand|fonts|licenses|workers|bg-runtime|bg-model-source|bg-models|upscale-models|face-models)\//.test(file);
  if (!page && !discovery && !rootAssets.includes(file) && (!staticFile || file.endsWith('.map'))) continue;
  const path = `/${page ? file.replace(/index\.html$/, '') : file}`;
  const verified = /^(bg-models\/chunks\/|upscale-models\/chunks\/|face-models\/yunet\.onnx$)/.test(file) || file.endsWith('.traineddata');
  const revision = verified ? undefined : await digest(file);
  fingerprint.update(JSON.stringify([file, revision]));
  const hash = page ? undefined : revision;
  assets[path] = { hash, page, verified };
  if (versionedAssetPath(path, 'build') !== path) versionedFiles.push(file);
  const optionalCodec = /^workers\/(?:(?:libheif|lame|ffmpeg-decoder)\.mjs|ffmpeg-aac\.worker\.js)$/.test(file);
  const coreWorker = (!optionalCodec && /^workers\/[^/]+\.(?:js|mjs)$/.test(file)) ||
    /^workers\/(?:mozjpeg|squoosh|webp)_[\w-]+\.wasm$/.test(file) ||
    /^workers\/pdf\/(?:cmaps\/|iccs\/|standard_fonts\/|wasm\/|[^/]+\.(?:mjs|js)$|embedpdf-3\.4\.0\.wasm$)/.test(file);
  const optionalFont = file.startsWith('fonts/image/');
  const shellFile = /^(_next\/static\/(?!flight\/)|_next\/static\/flight\/shell-|brand\/|fonts\/)/.test(file) &&
    !file.endsWith('.wasm') && !optionalFont;
  if (shellPage || rootAssets.includes(file) || shellFile || coreWorker) {
    precache.push(path);
  }
}

const onnx = '/bg-runtime/onnx/ort-wasm-simd-threaded';
const wasmRuntime = { runtime: [`${onnx}.mjs`, `${onnx}.wasm`] };
const gpuMetadata = `${onnx}.asyncify.wasm.json`;
const gpuRuntime = {
  runtime: [`${onnx}.asyncify.mjs`, gpuMetadata],
  paths: files.includes(gpuMetadata.slice(1)) ? await chunkPaths(gpuMetadata.slice(1)) : [],
};
const models = [{ category: 'image', label: 'Face detection', cache: 'filekit-bg-assets-v1',
  paths: ['/face-models/yunet.onnx'], alternatives: [wasmRuntime] }];

async function chunkPaths(metadata) {
  const { sha256, parts } = JSON.parse(await readFile(join(output, metadata), 'utf8'));
  const root = metadata.startsWith('upscale-models/') ? '/upscale-models' : '/bg-models';
  return parts.map((_, index) => `${root}/chunks/${sha256}/${index}.bin`);
}

async function addModel(label, metadata) {
  const paths = metadata ? await chunkPaths(metadata) : [];
  const runtime = metadata ? [`/${metadata}`] : [];
  if (metadata?.startsWith('bg-model-source/')) {
    const config = metadata.split('/onnx/')[0];
    runtime.push(`/${config}/config.json`, `/${config}/preprocessor_config.json`);
  }
  const alternatives = metadata?.startsWith('bg-runtime/ios/') ? [{ runtime: [
    '/bg-runtime/ios/asset-stream.mjs', '/bg-runtime/ios/worker.mjs', '/bg-runtime/ios/wasm-threads.mjs',
    '/bg-runtime/ios/ort.wasm.min.mjs', '/bg-runtime/ios/ort-wasm-simd-threaded.mjs', '/bg-runtime/ios/ort-wasm-simd-threaded.wasm',
  ] }] : [wasmRuntime, gpuRuntime];
  models.push({ category: 'image', label, cache: 'filekit-bg-assets-v1', paths, runtime, alternatives });
}
await addModel('Upscale Photo', files.find(file => file === 'upscale-models/general.json'));
await addModel('Upscale Graphics', files.find(file => file === 'upscale-models/anime.json'));
await addModel('Background removal Fast', files.find(file => file.includes('birefnet-lite-512/') && file.endsWith('.onnx.json')));
await addModel('Background removal Best quality', files.find(file => file.includes('birefnet-512-webgpu/') && file.endsWith('.onnx.json')));
await addModel('Background removal for iOS', files.find(file => file === 'bg-runtime/ios/int8-full-512.ort.json'));
const ocr = JSON.parse(await readFile(new URL('./ocr-models.json', import.meta.url), 'utf8'));
const ocrRoot = '/workers/pdf/ocr';
for (const [quality, { assets: packs, revision }] of Object.entries(ocr)) {
  const labels = { eng: 'English', spa: 'Spanish', fra: 'French', deu: 'German', por: 'Portuguese',
    hin: 'Hindi', chi_sim: 'Chinese', jpn: 'Japanese', ara: 'Arabic' };
  for (const code of Object.keys(packs).filter(code => code !== 'osd')) {
    const model = { label: `${labels[code]} OCR (${quality})`, cache: 'filekit-ocr-models-v1',
      paths: [`${ocrRoot}/${revision}/${code}.traineddata`, `${ocrRoot}/${ocr.fast.revision}/osd.traineddata`],
      runtime: [`${ocrRoot}/tesseract-worker.js`],
      alternatives: ['', '-simd'].map(suffix => ({ runtime: [
        `${ocrRoot}/tesseract-core${suffix}.js`, `${ocrRoot}/tesseract-core${suffix}.wasm`,
      ] })),
    };
    models.push({ category: 'pdf', ...model }, { category: 'image', ...model });
  }
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(join(output, file))) hash.update(chunk);
  return hash.digest('hex');
}

for (const path of ['/', '/images/', '/pdf/', '/audio/', '/video/', '/social/', '/data/', ...rootAssets.map(file => '/' + file)]) {
  if (!assets[path]) throw new Error(`Missing static app asset ${path}`);
}
const worker = await bundle({
  entryPoints: [fileURLToPath(new URL('../lib/pwa/service-worker.js', import.meta.url))],
  bundle: true, write: false, metafile: true, format: 'iife', target: ['es2022', 'safari16.4'],
});
await mkdir('.cache/browser-build', { recursive: true });
await writeFile('.cache/browser-build/service-worker.json', JSON.stringify(worker.metafile));
const source = worker.outputFiles[0].text;
const manifest = JSON.stringify({ assets, precache, models });
const version = fingerprint.update(source).update(manifest).digest('hex').slice(0, 20);
for (const file of versionedFiles) {
  const target = join(output, versionedAssetPath(`/${file}`, version).slice(1));
  await mkdir(dirname(target), { recursive: true });
  await rename(join(output, file), target);
}
// Production and test builds bundle different model assets, so their cache hashes differ.
const commit = process.env.CF_PAGES_COMMIT_SHA;
const revision = /^[a-f0-9]{40}$/.test(commit ?? '') ? ` data-commit="${commit}"` : '';
await Promise.all(files.filter(file => file.endsWith('.html')).map(async file => {
  const target = join(output, file);
  const html = await readFile(target, 'utf8');
  await writeFile(target, html.replace('<head>', `<head><meta name="filekit-build" content="${version}"${revision}>`));
}));
if (!process.argv[2]) {
  for (const target of [join(output, '_headers'), '.next/serve.json']) {
    const headers = await readFile(target, 'utf8');
    await writeFile(target, headers.replaceAll('FILEKIT_BUILD_VERSION', version));
  }
}
await writeFile(join(output, 'sw.js'), `const build = ${JSON.stringify({ version, assets, precache, models })};\n${source}`);
console.log(`Offline build ${version}: ${precache.length} shell and core assets`);
