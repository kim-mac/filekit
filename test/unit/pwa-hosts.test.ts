import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { expect, test, vi } from 'vitest';
import { serviceWorkerHost } from '../../lib/pwa/hosts';

test('only enables offline registration on production, loopback, and FileKit previews', () => {
  for (const host of ['filekit.xyz', 'localhost', '127.0.0.1', '[::1]', 'branch.filekit-2aj.pages.dev']) {
    expect(serviceWorkerHost(host), host).toBe('register');
  }
  for (const host of ['www.filekit.xyz', 'filekit-2aj.pages.dev']) {
    expect(serviceWorkerHost(host), host).toBe('retire');
  }
  for (const host of ['example.com', 'filekit-2aj.pages.dev.example.com', 'another.pages.dev']) {
    expect(serviceWorkerHost(host), host).toBe('ignore');
  }
});

test.each(['www.filekit.xyz', 'filekit-2aj.pages.dev'])('retires the installed worker on %s', async hostname => {
  const source = buildSync({ entryPoints: ['lib/pwa/service-worker.js'], bundle: true, write: false }).outputFiles[0].text;
  type Handler = (event: { waitUntil: (work: Promise<unknown>) => void }) => void;
  const handlers = new Map<string, Handler>();
  const navigate = vi.fn();
  const skipWaiting = vi.fn();
  const unregister = vi.fn();
  const matchAll = vi.fn(async () => [
    { url: `https://${hostname}/about/licenses/?from=old#notices`, navigate },
    { url: `https://${hostname}//tools/?from=old#pdf`, navigate },
  ]);
  const remove = vi.fn();
  runInNewContext(source, {
    URL, build: { version: 'test', precache: [] },
    self: {
      location: new URL(`https://${hostname}`), skipWaiting, registration: { unregister },
      clients: { matchAll },
      addEventListener: (name: string, handler: Handler) => handlers.set(name, handler),
    },
    caches: { keys: async () => ['filekit-shell-old', 'filekit-runtime-v1'], delete: remove },
  });
  for (const event of ['install', 'activate']) {
    const waitUntil = vi.fn();
    handlers.get(event)!({ waitUntil });
    expect(waitUntil).toHaveBeenCalledOnce();
    await waitUntil.mock.calls[0][0];
  }
  expect(skipWaiting).toHaveBeenCalledOnce();
  expect(remove.mock.calls).toEqual([['filekit-shell-old'], ['filekit-runtime-v1']]);
  expect(unregister).toHaveBeenCalledOnce();
  expect(matchAll).toHaveBeenCalledWith({ type: 'window', includeUncontrolled: true });
  expect(navigate.mock.calls).toEqual([
    ['https://filekit.xyz/about/licenses/?from=old#notices'],
    ['https://filekit.xyz//tools/?from=old#pdf'],
  ]);
  expect(handlers.has('fetch')).toBe(false);
  expect(handlers.has('message')).toBe(false);
});
