import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { expect, test, vi } from 'vitest';
import * as assetVersion from '../../lib/pwa/asset-version.mjs';

const source = transformSync(readFileSync('lib/pwa/service-worker.js', 'utf8'), { format: 'cjs' }).code;
const version = '0123456789abcdefabcd';
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

function worker(assets: Record<string, { hash?: string; page?: boolean }>, fetch: (path: string) => Promise<Response>) {
  const handlers = new Map<string, (event: Record<string, unknown>) => void>();
  const saved = new Map<string, Response>();
  const cache = {
    put: async (path: string, response: Response) => { saved.set(path, response); },
    match: async (path: string) => saved.get(path),
  };
  const update = vi.fn(async () => {});
  const warn = vi.fn();
  runInNewContext(source, {
    require: (path: string) => {
      if (path === './hosts') return { serviceWorkerHost: () => 'register' };
      if (path.endsWith('asset-version.mjs')) return assetVersion;
      return {};
    },
    build: { version, assets, precache: Object.keys(assets), models: [] },
    self: {
      location: new URL('https://filekit.xyz/'),
      navigator: { onLine: true },
      registration: { update },
      addEventListener: (name: string, handler: (event: Record<string, unknown>) => void) => handlers.set(name, handler),
    },
    caches: { open: async () => cache, keys: async () => [] },
    console: { warn },
    Response, URL, crypto: globalThis.crypto, fetch,
  });
  return { handlers, saved, update, warn };
}

test('installs with edge-modified HTML and keeps going after a missing asset or bad code hash', async () => {
  const html = '<html>Edge-modified licenses</html>';
  const fetch = vi.fn(async (path: string) => {
    if (path === '/missing.js') throw new Error('Asset unavailable');
    return new Response(path === '/about/licenses/' ? html : 'code', {
      headers: { 'X-FileKit-Build': version },
    });
  });
  const { handlers, saved, warn } = worker({
    '/about/licenses/': { page: true, hash: sha256('original HTML') },
    '/missing.js': { hash: sha256('missing') },
    '/bad.js': { hash: sha256('different code') },
    '/good.js': { hash: sha256('code') },
  }, fetch);
  let installing: Promise<unknown> | undefined;
  handlers.get('install')!({ waitUntil: (promise: Promise<unknown>) => { installing = promise; } });
  await expect(installing).resolves.toBeUndefined();
  expect(await saved.get('/about/licenses/')?.text()).toBe(html);
  expect(await saved.get('/good.js')?.text()).toBe('code');
  expect(saved.has('/bad.js')).toBe(false);
  expect(warn).toHaveBeenCalledTimes(2);
});

test('passes a different build’s worker URL to the network without serving the current cached worker', async () => {
  const asset = '/workers/image.worker.js';
  const target = '/_filekit/aaaaaaaaaaaaaaaaaaaa' + asset;
  const fetch = vi.fn(async () => new Response('requested build'));
  const { handlers, saved } = worker({ [asset]: { hash: sha256('cached worker') } }, fetch);
  saved.set(asset, new Response('cached worker'));
  let response: Promise<Response> | undefined;
  handlers.get('fetch')!({
    request: { url: new URL(target, 'https://filekit.xyz').href, method: 'GET', mode: 'same-origin' },
    respondWith: (promise: Promise<Response>) => { response = promise; },
  });
  expect(await (await response)?.text()).toBe('requested build');
  expect(fetch).toHaveBeenCalledWith(target, expect.objectContaining({ mode: 'same-origin' }));
  expect(saved.has(target)).toBe(false);
});
