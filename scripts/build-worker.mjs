import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const transformers = createRequire(require.resolve('@huggingface/transformers'));
const onnxWasm = dirname(transformers.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm'));

const outdir = 'public/workers';
await rm(outdir, { recursive: true, force: true });

const workerBuild = await build({
  entryPoints: {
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
  target: ['es2022', 'safari16.4'],
  minify: true,
  external: ['node:*', 'fs', 'path', 'crypto', '@napi-rs/canvas'],
  define: { 'process.env.NODE_ENV': '"production"' },
  assetNames: '[name]-[hash]',
  chunkNames: '[name]-[hash]',
  plugins: [{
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
    const source = output.text.replace(/\bimport\(("\.\/[\w.-]+-[A-Z0-9]{8}\.js")\)/g,
      (_, path) => `__filekitImport(new URL(${path},import.meta.url).href,url=>import(url))`);
    contents = (entry || source !== output.text ? 'import {importEngine as __filekitImport} from "./engine-runtime.js";\n' : '') +
      source + (entry ? '\npostMessage("filekit-worker-ready");\n' : '');
  }
  await writeFile(output.path, contents);
}
await build({ entryPoints: ['lib/workers/engine-runtime.mjs'], outfile: `${outdir}/engine-runtime.js`,
  bundle: true, format: 'esm', target: ['es2022', 'safari16.4'], minify: true });

const outputs = workerBuild.metafile.outputs;
function dependencies(path, seen) {
  if (seen.has(path) || !outputs[path]) return;
  seen.add(path);
  for (const item of outputs[path].imports) {
    if (!item.external && item.kind === 'import-statement') dependencies(item.path, seen);
  }
}
const coreEngines = Object.fromEntries(['image', 'pdf', 'audio', 'video'].map(category => {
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

await copyFile(require.resolve('@imagemagick/magick-wasm/magick.wasm'), `${outdir}/magick.wasm`);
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
  'import "../engine-runtime.js";\n' + await readFile(resolve(pdf, 'legacy/build/pdf.worker.min.mjs'), 'utf8') +
  '\npostMessage("filekit-worker-ready");\n');
await copyFile(resolve(qpdfDist, 'qpdf.wasm'), resolve(pdfAssets, 'qpdf.wasm'));
const embedWasm = require.resolve('@embedpdf/engine-runtime-wasm32/embedpdf.wasm');
const embedRuntime = dirname(dirname(embedWasm));
const embedFonts = dirname(require.resolve('@embedpdf/default-fallback-fonts/package.json'));
await Promise.all([
  copyFile(embedWasm, resolve(pdfAssets, 'embedpdf-3.4.0.wasm')),
  readFile(require.resolve('@embedpdf/engine/workers/embedpdf-worker.js'), 'utf8').then(source =>
    writeFile(resolve(pdfAssets, 'embedpdf-worker.js'), source + '\npostMessage("filekit-worker-ready");\n')),
  copyFile(require.resolve('@embedpdf/engine/workers/encoder-worker.js'), resolve(pdfAssets, 'encoder-worker.js')),
  copyFile(resolve(embedRuntime, 'LICENSE'), resolve(pdfLicenses, 'EmbedPDF-Apache-2.0.txt')),
  copyFile(resolve(embedRuntime, 'NOTICE.md'), resolve(pdfLicenses, 'EmbedPDF-runtime-NOTICE.md')),
  copyFile(resolve('licenses/pdf/EmbedPDF-runtime-LICENSE.txt'), resolve(pdfLicenses, 'EmbedPDF-runtime-LICENSE.txt')),
  copyFile(resolve('licenses/pdf/EmbedPDF-runtime-upstream-NOTICE.txt'), resolve(pdfLicenses, 'EmbedPDF-runtime-upstream-NOTICE.txt')),
  copyFile(resolve(embedFonts, 'licenses/Noto-Apache-2.0.txt'), resolve(pdfLicenses, 'EmbedPDF-Noto-Apache-2.0.txt')),
  copyFile(resolve(embedFonts, 'NOTICE.md'), resolve(pdfLicenses, 'EmbedPDF-Noto-NOTICE.md')),
]);
await Promise.all(['cmaps', 'iccs', 'standard_fonts', 'wasm'].map(directory =>
  cp(resolve(pdf, directory), resolve(pdfAssets, directory), { recursive: true })));
await Promise.all([
  ['PDF.js-Apache-2.0.txt', resolve(pdf, 'LICENSE')],
  ['pdf-lib-MIT.txt', require.resolve('pdf-lib/LICENSE.md')],
  ['pdf-lib-standard-fonts-MIT.txt', require.resolve('@pdf-lib/standard-fonts/LICENSE.md')],
  ['pdf-lib-upng-MIT.txt', require.resolve('@pdf-lib/upng/LICENSE')],
  ['pdf-lib-fontkit-MIT.txt', resolve('licenses/pdf/Fontkit-MIT.txt')],
  ['xmldom-MIT.txt', resolve(dirname(require.resolve('@xmldom/xmldom/package.json')), 'LICENSE')],
  ['qpdf-wasm-ISC.txt', resolve(qpdfDist, '../LICENSE')],
  ['QPDF-Apache-2.0.txt', resolve('licenses/pdf/QPDF-Apache-2.0.txt')],
  ['QPDF-NOTICE.md', resolve('licenses/pdf/QPDF-NOTICE.md')],
].map(([filename, source]) => copyFile(source, resolve(pdfLicenses, filename))));

await import('./ocr-assets.mjs');
