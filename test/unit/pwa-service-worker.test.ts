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
    Response, URL, crypto: globalThis.crypto, fetch, AbortController, setTimeout, clearTimeout,
  });
  async function request(path: string, mode = 'same-origin') {
    const tasks: Promise<unknown>[] = [];
    let result!: Promise<Response>;
    handlers.get('fetch')!({
      request: { url: new URL(path, 'https://filekit.xyz').href, method: 'GET', mode },
      respondWith: (promise: Promise<Response>) => { result = promise; },
      waitUntil: (promise: Promise<unknown>) => tasks.push(promise),
    });
    const response = await result;
    await Promise.all(tasks);
    return response;
  }
  return { handlers, saved, update, warn, request };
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
  expect(fetch.mock.calls.filter(([path]) => path === '/missing.js')).toHaveLength(2);
  expect(fetch.mock.calls.filter(([path]) => path === '/bad.js')).toHaveLength(2);
});

test('accepts stale labels by hash and retries altered bytes without caching the fallback', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response('logo', { headers: { 'X-FileKit-Build': 'old' } }))
    .mockResolvedValueOnce(new Response('altered'))
    .mockResolvedValueOnce(new Response('network'));
  const { request, saved } = worker({
    '/brand/logo.png': { hash: sha256('logo') }, '/styles.css': { hash: sha256('styles') },
  }, fetch);
  expect(await (await request('/brand/logo.png')).text()).toBe('logo');
  expect(saved.has('/brand/logo.png')).toBe(true);
  expect(await (await request('/styles.css')).text()).toBe('network');
  expect(saved.has('/styles.css')).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('navigation refreshes same-build HTML and detects newer HTML even with a stale header', async () => {
  const headers = { 'X-FileKit-Build': version };
  const newer = '<meta name="filekit-build" content="next">';
  const fetch = vi.fn().mockResolvedValueOnce(new Response('fresh', { headers }))
    .mockResolvedValueOnce(new Response(newer, { headers }))
    .mockResolvedValueOnce(new Response('illustration'))
    .mockRejectedValueOnce(new Error('offline'));
  const { request, saved, update } = worker({ '/': { page: true } }, fetch);
  saved.set('/', new Response('old'));
  expect(await (await request('/', 'navigate')).text()).toBe('fresh');
  expect(await (await request('/', 'navigate')).text()).toBe(newer);
  expect(update).toHaveBeenCalledOnce();
  expect(await (await request('/illustrations/new.svg')).text()).toBe('illustration');
  expect(await (await request('/', 'navigate')).text()).toBe('fresh');
});

test('navigation aborts a slow network after three seconds and returns the offline page', async () => {
  vi.useFakeTimers();
  try {
    const fetch = vi.fn((_path: string, options?: RequestInit) => new Promise<Response>((_, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const { request, saved } = worker({ '/': { page: true } }, fetch);
    saved.set('/', new Response('offline'));
    const response = request('/', 'navigate');
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(await (await response).text()).toBe('offline');
  } finally {
    vi.useRealTimers();
  }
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

test('convert links only fetch the static workspace document', async () => {
  const fetch = vi.fn(async () => new Response('workspace', { headers: { 'X-FileKit-Build': version } }));
  const { request } = worker({ '/images/': { page: true } }, fetch);
  expect((await request('/images?tool=convert&to=jpg', 'navigate')).status).toBe(200);
  expect(fetch).toHaveBeenCalledWith('/images/', expect.anything());
  expect((await request('/images?tool=convert&to=private.jpg', 'navigate')).status).toBe(400);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('API requests bypass the service worker including POSTs and navigations', async () => {
  const { handlers, request } = worker({}, vi.fn());
  const respondWith = vi.fn();
  handlers.get('fetch')!({ request: new Request('https://filekit.xyz/api/t', { method: 'POST', body: '{}' }), respondWith });
  expect(respondWith).not.toHaveBeenCalled();
  expect(await request('/api/t')).toBeUndefined();
  expect(await request('/api/other?x=1', 'navigate')).toBeUndefined();
});
