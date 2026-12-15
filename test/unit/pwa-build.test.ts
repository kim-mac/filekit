import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';

test('the offline build precaches categories and core codecs, and leaves models and optional codecs lazy', () => {
  const extraShellPages = ['/data/', '/social/', '/tools/social-media-image-resizer/', '/tools/instagram-grid-maker/',
    '/tools/instagram-carousel-splitter/', '/tools/youtube-thumbnail-resizer/', '/tools/post-screenshot-card/'];
  const temp = mkdtempSync(join(tmpdir(), 'filekit-export-'));
  try {
    function generate(id: string, html = '<html><head></head></html>') {
      const output = join(temp, id);
      for (const path of [
        'index.html', 'images/index.html', 'pdf/index.html', 'audio/index.html', 'video/index.html', 'video/index.txt',
        ...extraShellPages.flatMap(path => [path.slice(1) + 'index.html', path.slice(1) + 'index.txt']),
        'favicon.ico', 'favicon.png', 'manifest.webmanifest', '_next/static/chunks/entry.js', '_next/static/chunks/entry.js.map', '_next/static/media/embedpdf-test.wasm',
        'brand/logo.png', 'fonts/body.woff2', '_next/static/chunks/styles.css', 'workers/data.json',
        'workers/pdf.worker.js', 'workers/render-ABC12345.js', 'workers/mozjpeg_dec-ABC12345.wasm', 'workers/magick.wasm',
        'bg-runtime/onnx/ort-wasm-simd-threaded.wasm', 'face-models/yunet.onnx',
        `bg-models/chunks/${'a'.repeat(64)}/0.bin`, 'workers/pdf/ocr/abc/eng.traineddata',
      ]) {
        const target = join(output, path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, path.startsWith('favicon.') ? readFileSync(join('public', path)) : path.endsWith('.html') ? html : path);
      }
      execFileSync(process.execPath, ['scripts/build-pwa.mjs', output], { stdio: 'pipe', env: { ...process.env, CF_PAGES_COMMIT_SHA: 'a'.repeat(40) } });
      const build = JSON.parse(readFileSync(join(output, 'sw.js'), 'utf8').split('\n')[0].slice('const build = '.length, -1));
      expect(readFileSync(join(output, 'images/index.html'), 'utf8')).toContain(`<meta name="filekit-build" content="${build.version}" data-commit="${'a'.repeat(40)}">`);
      expect(readFileSync(join(output, '_filekit', build.version, 'workers/pdf.worker.js'), 'utf8')).toBe('workers/pdf.worker.js');
      expect(existsSync(join(output, 'workers/pdf.worker.js'))).toBe(false);
      expect(existsSync(join(output, 'workers/pdf/ocr/abc/eng.traineddata'))).toBe(true);
      for (const [root, brand] of [['favicon.ico', 'favicon.ico'], ['favicon.png', 'icon-192.png']]) {
        expect(readFileSync(join(output, root))).toEqual(readFileSync(join('public/brand/light', brand)));
        expect(build.assets['/' + root].hash).toMatch(/^[a-f0-9]{64}$/);
        expect(build.precache).toContain('/' + root);
      }
      return build;
    }

    const build = generate('first');
    for (const path of ['/brand/logo.png', '/fonts/body.woff2', '/_next/static/chunks/styles.css', '/workers/data.json', '/manifest.webmanifest']) {
      expect(build.assets[path].hash).toMatch(/^[a-f0-9]{64}$/);
    }
    expect(build.precache).toEqual(expect.arrayContaining([
      '/', '/images/', '/pdf/', '/audio/', '/video/', '/video/index.txt',
      ...extraShellPages.flatMap(path => [path, path + 'index.txt']),
      '/workers/pdf.worker.js', '/workers/render-ABC12345.js', '/workers/mozjpeg_dec-ABC12345.wasm',
    ]));
    expect(build.precache).not.toContain('/workers/magick.wasm');
    expect(build.precache).not.toContain('/_next/static/media/embedpdf-test.wasm');
    expect(build.assets['/_next/static/media/embedpdf-test.wasm'].hash).toMatch(/^[a-f0-9]{64}$/);
    expect(build.precache.every((path: string) => !/bg-|traineddata|face-models/.test(path))).toBe(true);
    expect(build.assets['/_next/static/chunks/entry.js.map']).toBeUndefined();
    expect(build.assets['/workers/magick.wasm'].hash).toMatch(/^[a-f0-9]{64}$/);
    expect(build.assets['/face-models/yunet.onnx'].verified).toBe(true);
    expect(build.assets['/images/'].hash).toBeUndefined();
    expect(generate('same').version).toBe(build.version);
    expect(generate('updated', '<html><head></head>new build</html>').version).not.toBe(build.version);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
