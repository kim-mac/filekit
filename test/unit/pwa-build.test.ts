import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';

test('the offline build precaches categories and core codecs, and leaves models and optional codecs lazy', () => {
  const output = mkdtempSync(join(tmpdir(), 'filekit-export-'));
  try {
    for (const path of [
      'index.html', 'images/index.html', 'pdf/index.html', 'audio/index.html', 'video/index.html', 'video/index.txt',
      'manifest.webmanifest', '_next/static/chunks/entry.js', '_next/static/chunks/entry.js.map', '_next/static/media/embedpdf-test.wasm',
      'workers/pdf.worker.js', 'workers/render-ABC12345.js', 'workers/mozjpeg_dec-ABC12345.wasm', 'workers/magick.wasm',
      'bg-runtime/onnx/ort-wasm-simd-threaded.wasm', 'face-models/yunet.onnx',
      `bg-models/chunks/${'a'.repeat(64)}/0.bin`, 'workers/pdf/ocr/abc/eng.traineddata',
    ]) {
      const target = join(output, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, path);
    }
    function generate() {
      execFileSync(process.execPath, ['scripts/build-pwa.mjs', output], { stdio: 'pipe' });
      return JSON.parse(readFileSync(join(output, 'sw.js'), 'utf8').split('\n')[0].slice('const build = '.length, -1));
    }

    const build = generate();
    expect(build.precache).toEqual(expect.arrayContaining([
      '/', '/images/', '/pdf/', '/audio/', '/video/', '/video/index.txt',
      '/workers/pdf.worker.js', '/workers/render-ABC12345.js', '/workers/mozjpeg_dec-ABC12345.wasm',
    ]));
    expect(build.precache).not.toContain('/workers/magick.wasm');
    expect(build.precache).not.toContain('/_next/static/media/embedpdf-test.wasm');
    expect(build.assets['/_next/static/media/embedpdf-test.wasm'].hash).toMatch(/^[a-f0-9]{64}$/);
    expect(build.precache.every((path: string) => !/bg-|traineddata|face-models/.test(path))).toBe(true);
    expect(build.assets['/_next/static/chunks/entry.js.map']).toBeUndefined();
    expect(build.assets['/workers/magick.wasm'].hash).toMatch(/^[a-f0-9]{64}$/);
    expect(build.assets['/face-models/yunet.onnx'].verified).toBe(true);
    expect(generate().version).toBe(build.version);
    writeFileSync(join(output, 'index.html'), 'new build');
    expect(generate().version).not.toBe(build.version);
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
});
