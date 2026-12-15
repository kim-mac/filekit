import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { copyFile, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import { createHash } from 'node:crypto';

const sheetJS = await readFile('vendor/xlsx-0.20.3.tgz');
if (createHash('sha256').update(sheetJS).digest('hex') !== '8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8') {
  throw Error('SheetJS archive checksum mismatch');
}

const require = createRequire(import.meta.url);
const transformers = createRequire(require.resolve('@huggingface/transformers'));
const onnxWasm = dirname(transformers.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm'));

const outdir = 'public/workers';
await rm(outdir, { recursive: true, force: true });
const copiedInputs = new Set();
function copyAsset(source, destination, recursive = false) {
  copiedInputs.add(source);
  return recursive ? cp(source, destination, { recursive: true }) : copyFile(source, destination);
}
function readAsset(source) {
  copiedInputs.add(source);
  return readFile(source, 'utf8');
}

const heif = 'libheif-js/libheif-wasm/libheif-bundle.mjs';
const decoder = 'vendor/audio/decoder.mjs';
const codecs = {
  [heif]: { name: 'libheif.mjs', source: require.resolve(heif) },
  '@audio/encode-mp3': { name: 'lame.mjs', source: require.resolve('@audio/encode-mp3') },
  [`../../../${decoder}`]: { name: 'ffmpeg-decoder.mjs', source: decoder },
};
const aacWorker = resolve(dirname(require.resolve('@mediabunny/aac-encoder')), 'mediabunny-aac-encoder.worker.js');
const target = ['es2022', 'safari16.4'];
const workerBuild = await build({
  entryPoints: {
    'data.worker': 'lib/workers/data.worker.ts',
    'image.worker': 'lib/workers/image.worker.ts',
    'size-estimate.worker': 'lib/workers/image/size-estimate.worker.ts',
    'background.worker': 'lib/workers/bg0/background.worker.ts',
    'faces.worker': 'lib/workers/image/faces.worker.ts',
    'pdf.worker': 'lib/workers/pdf.worker.ts',
    'audio.worker': 'lib/workers/audio.worker.ts',
    'video.worker': 'lib/workers/video.worker.ts',
    // AVIF's pthread loader imports this stable sibling URL.
    'avif_enc_mt': require.resolve('@jsquash/avif/codec/enc/avif_enc_mt.js'),
  },
  outdir,
  write: false,
  metafile: true,
  bundle: true,
  splitting: true,
  format: 'esm',
  target,
  minify: true,
  external: ['node:*', 'fs', 'path', 'crypto', '@napi-rs/canvas'],
  define: { 'process.env.NODE_ENV': '"production"' },
  assetNames: '[name]-[hash]',
  chunkNames: '[name]-[hash]',
  plugins: [{
    name: 'replaceable-lgpl-codecs',
    setup(builder) {
      builder.onResolve({ filter: /libheif-bundle\.mjs$|@audio\/encode-mp3$|vendor\/audio\/decoder\.mjs$/ }, ({ path }) => {
        const codec = codecs[path];
        if (codec) return { path: `./${codec.name}`, external: true };
      });
      builder.onLoad({ filter: /[/\\]mediabunny-aac-encoder\.mjs$/ }, async ({ path }) => {
        const source = await readFile(path, 'utf8');
        const start = source.indexOf('// inline-worker:__inline-worker');
        const end = source.indexOf('// packages/aac-encoder/src/encoder.ts', start);
        if (start === -1 || end === -1 || !source.slice(start, end).includes('@mediabunny/aac-encoder:workerUrl')) {
          throw new Error('Review the AAC encoder standalone worker patch.');
        }
        const contents = source.slice(0, start) +
          'var encode_worker_default = () => new Worker(new URL("./ffmpeg-aac.worker.js", import.meta.url));\n' + source.slice(end);
        return { contents, resolveDir: dirname(path) };
      });
    },
  }, {
    name: 'versioned-ios-inference-worker',
    setup(builder) {
      builder.onLoad({ filter: /[/\\]@bg0[/\\]browser[/\\]dist[/\\]ios\.js$/ }, async ({ path }) => {
        const source = await readFile(path, 'utf8');
        const worker = "'/bg-runtime/ios/worker.mjs'";
        if (!source.includes(worker)) throw new Error('Review the iOS inference worker URL.');
        const helper = resolve('lib/pwa/asset-version.mjs');
        return {
          contents: `import { versionedAssetPath } from ${JSON.stringify(helper)};\n` +
            source.replace(worker, `versionedAssetPath(${worker})`),
          resolveDir: dirname(path),
        };
      });
    },
  }, {
    name: 'shared-onnx-runtime',
    setup(builder) {
      // Use the same ORT release as the static background runtime assets.
      // These frontends load their runtime on demand.
      builder.onResolve({ filter: /^onnxruntime-web\/(wasm|webgpu)$/ }, ({ importer, path }) => {
        if (!/[/\\](faces|inference)\.ts$/.test(importer)) return;
        const frontend = path.split('/').at(-1);
        return { path: resolve(onnxWasm, `ort.${frontend}.min.mjs`) };
      });
    },
  }, {
    name: 'wasm-codec-assets',
    setup(builder) {
      // Emscripten and wasm-bindgen locate their binaries relative to the
      // original module. Keep those URLs valid after code splitting.
      builder.onLoad({ namespace: 'file', filter: /node_modules[/\\](@jsquash|@discourse)[/\\][^/\\]+[/\\]codec[/\\].*\.(js|mjs)$/ }, async ({ path }) => {
        let source = await readFile(path, 'utf8');
        const imports = [];
        if (/[/\\]avif_enc_mt\.js$/.test(path)) {
          const threads = resolve('lib/workers/wasm-threads.mjs');
          imports.push(`import { wasmThreads } from ${JSON.stringify(threads)};`);
          source = source.replace(/navigator(?:\.hardwareConcurrency|\["hardwareConcurrency"\])/g, 'wasmThreads()');
        }
        const contents = source.replace(
          /new URL\((['"])([\w.-]+\.(?:wasm|worker\.mjs))\1,\s*import\.meta\.url\)/g,
          (_, _quote, file) => {
            const name = `codecAsset${imports.length}`;
            imports.push(`import ${name} from "codec-asset:${file}";`);
            return `new URL(${name}, import.meta.url)`;
          },
        );
        return { contents: [...imports, contents].join('\n'), resolveDir: dirname(path) };
      });
      builder.onResolve({ filter: /^codec-asset:/ }, ({ path, resolveDir }) => ({
        path: resolve(resolveDir, path.slice('codec-asset:'.length)),
        namespace: 'codec-asset',
      }));
      builder.onLoad({ filter: /.*/, namespace: 'codec-asset' }, async ({ path }) => ({
        contents: await readFile(path),
        loader: 'file',
      }));
    },
  }],
});

await mkdir(outdir, { recursive: true });
// Retry the emitted native imports, including those inside vendored codecs.
// Keeping the first URL unchanged preserves the browser's normal module cache.
for (const output of workerBuild.outputFiles) {
  const filename = output.path.split(/[/\\]/).at(-1);
  const entry = /^\w[\w-]*\.worker\.js$/.test(filename);
  let contents = output.contents;
  if (filename.endsWith('.js')) {
    const source = output.text.replace(/\bimport\(("\.\/(?:[\w.-]+-[A-Z0-9]{8}\.js|(?:libheif|lame|ffmpeg-decoder)\.mjs)")\)/g,
      (_, path) => `__filekitImport(new URL(${path},import.meta.url).href,url=>import(url))`);
    contents = (entry || source !== output.text ? 'import {importEngine as __filekitImport} from "./engine-runtime.js";\n' : '') +
      source + (entry ? '\npostMessage("filekit-worker-ready");\n' : '');
  }
  await writeFile(output.path, contents);
}
const standalone = await build({
  entryPoints: [
    { in: 'lib/workers/engine-runtime.mjs', out: 'engine-runtime' },
    ...Object.values(codecs).map(codec => ({ in: codec.source, out: codec.name.slice(0, -4) })),
  ],
  outdir, outExtension: { '.js': '.mjs' }, metafile: true, write: false,
  bundle: true, format: 'esm', target, minify: true, external: ['node:*', 'fs', 'path'],
});
for (const file of standalone.outputFiles) {
  await writeFile(file.path.replace(/engine-runtime\.mjs$/, 'engine-runtime.js'), file.contents);
}
await copyAsset(aacWorker, `${outdir}/ffmpeg-aac.worker.js`);

const outputs = workerBuild.metafile.outputs;
function dependencies(path, seen) {
  if (seen.has(path) || !outputs[path]) return;
  seen.add(path);
  for (const item of outputs[path].imports) {
    if (!item.external && item.kind === 'import-statement') dependencies(item.path, seen);
  }
}
const coreEngines = Object.fromEntries(['image', 'pdf', 'audio', 'video', 'data'].map(category => {
  const paths = new Set();
  dependencies(`${outdir}/${category}.worker.js`, paths);
  if (category === 'pdf') {
    const renderer = Object.keys(outputs).find(path => outputs[path].entryPoint === 'lib/workers/pdf/render.ts');
    if (renderer) dependencies(renderer, paths);
    paths.add(`${outdir}/pdf/pdf.worker.min.mjs`);
  }
  return [category, [...paths].map(path => path.slice('public'.length))];
}));
await writeFile(`${outdir}/core-engines.json`, JSON.stringify(coreEngines));

await copyAsset(require.resolve('@imagemagick/magick-wasm/magick.wasm'), `${outdir}/magick.wasm`);
await copyAsset(require.resolve('@resvg/resvg-wasm/index_bg.wasm'), `${outdir}/resvg.wasm`);
await cp(resolve('licenses/audio'), resolve('public/licenses/audio'), { recursive: true });

const pdf = dirname(require.resolve('pdfjs-dist/package.json'));
const pdfAssets = resolve(outdir, 'pdf');
const pdfLicenses = resolve('public/licenses/pdf');
const pdfFontLicenses = resolve('public/licenses/pdf-fonts');
const qpdfDist = dirname(require.resolve('@neslinesli93/qpdf-wasm'));
await mkdir(pdfAssets, { recursive: true });
await mkdir(pdfLicenses, { recursive: true });
await mkdir(pdfFontLicenses, { recursive: true });
await cp(resolve('licenses/pdf-fonts'), pdfFontLicenses, { recursive: true });
await writeFile(resolve(pdfAssets, 'pdf.worker.min.mjs'),
  'import "../engine-runtime.js";\n' + await readAsset(resolve(pdf, 'legacy/build/pdf.worker.min.mjs')) +
  '\npostMessage("filekit-worker-ready");\n');
await copyAsset(resolve(qpdfDist, 'qpdf.wasm'), resolve(pdfAssets, 'qpdf.wasm'));
const embedWasm = require.resolve('@embedpdf/engine-runtime-wasm32/embedpdf.wasm');
const embedRuntime = dirname(dirname(embedWasm));
const embedFonts = dirname(require.resolve('@embedpdf/default-fallback-fonts/package.json'));
await Promise.all([
  copyAsset(embedWasm, resolve(pdfAssets, 'embedpdf-3.4.0.wasm')),
  readAsset(require.resolve('@embedpdf/engine/workers/embedpdf-worker.js')).then(source =>
    writeFile(resolve(pdfAssets, 'embedpdf-worker.js'), source + '\npostMessage("filekit-worker-ready");\n')),
  copyAsset(require.resolve('@embedpdf/engine/workers/encoder-worker.js'), resolve(pdfAssets, 'encoder-worker.js')),
  copyFile(resolve(embedRuntime, 'LICENSE'), resolve(pdfLicenses, 'EmbedPDF-Apache-2.0.txt')),
  copyFile(resolve(embedRuntime, 'NOTICE.md'), resolve(pdfLicenses, 'EmbedPDF-runtime-NOTICE.md')),
  copyFile(resolve('licenses/pdf/EmbedPDF-runtime-LICENSE.txt'), resolve(pdfLicenses, 'EmbedPDF-runtime-LICENSE.txt')),
  copyFile(resolve('licenses/pdf/EmbedPDF-runtime-upstream-NOTICE.txt'), resolve(pdfLicenses, 'EmbedPDF-runtime-upstream-NOTICE.txt')),
  copyFile(resolve(embedFonts, 'licenses/Noto-Apache-2.0.txt'), resolve(pdfLicenses, 'EmbedPDF-Noto-Apache-2.0.txt')),
  copyFile(resolve(embedFonts, 'NOTICE.md'), resolve(pdfLicenses, 'EmbedPDF-Noto-NOTICE.md')),
]);
await Promise.all(['cmaps', 'iccs', 'standard_fonts', 'wasm'].map(directory =>
  copyAsset(resolve(pdf, directory), resolve(pdfAssets, directory), true)));
await Promise.all([
  ['PDF.js-Apache-2.0.txt', resolve(pdf, 'LICENSE')],
  ['PDF.js-CMaps.txt', resolve(pdf, 'cmaps/LICENSE')],
  ['PDF.js-ICC.txt', resolve(pdf, 'iccs/LICENSE')],
  ['PDF.js-Foxit.txt', resolve(pdf, 'standard_fonts/LICENSE_FOXIT')],
  ['PDF.js-Liberation.txt', resolve(pdf, 'standard_fonts/LICENSE_LIBERATION')],
  ['pdf-lib-MIT.txt', require.resolve('pdf-lib/LICENSE.md')],
  ['pdf-lib-standard-fonts-MIT.txt', require.resolve('@pdf-lib/standard-fonts/LICENSE.md')],
  ['pdf-lib-upng-MIT.txt', require.resolve('@pdf-lib/upng/LICENSE')],
  ['pdf-lib-fontkit-MIT.txt', resolve('licenses/pdf/Fontkit-MIT.txt')],
  ['xmldom-MIT.txt', resolve(dirname(require.resolve('@xmldom/xmldom/package.json')), 'LICENSE')],
  ['qpdf-wasm-ISC.txt', resolve(qpdfDist, '../LICENSE')],
  ['QPDF-Apache-2.0.txt', resolve('licenses/pdf/QPDF-Apache-2.0.txt')],
  ['QPDF-NOTICE.md', resolve('licenses/pdf/QPDF-NOTICE.md')],
].map(([filename, source]) => copyFile(source, resolve(pdfLicenses, filename))));
const pdfWasmLicenses = (await readdir(resolve(pdf, 'wasm'))).filter(file => file.startsWith('LICENSE_'));
await Promise.all(pdfWasmLicenses.map(file =>
  copyFile(resolve(pdf, 'wasm', file), resolve(pdfLicenses, `PDF.js-${file.slice('LICENSE_'.length)}.txt`))));

const { ocrAssets } = await import('./ocr-assets.mjs');
await mkdir('.cache/browser-build', { recursive: true });
await writeFile('.cache/browser-build/workers.json', JSON.stringify({
  bundles: [workerBuild.metafile, standalone.metafile],
  copiedInputs: [...copiedInputs, ...ocrAssets, embedFonts, embedRuntime],
}));
