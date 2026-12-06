import { loadEngine } from '../core/engine-loader.mjs';

// This worker is bundled after the generated asset list by scripts/build-pwa.mjs.
const shellPrefix = 'filekit-shell-';
const shellName = shellPrefix + build.version;
const runtimeName = 'filekit-runtime-v1';
const shellPaths = new Set(build.precache);
const readyKey = '/.filekit-offline-ready';
const runtimeKey = path => `${path}?revision=${build.assets[path]?.hash}`;

function requestPath(request) {
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET' || request.body) return;
  let path = url.pathname;
  if (!build.assets[path] && !path.endsWith('/') && build.assets[`${path}/`]?.page) path += '/';
  // The tool is selected from the browser URL. Fetch and cache only the verified page path.
  if (request.mode === 'navigate' && /^\/(images|pdf|audio|video)\/$/.test(path) &&
    /^\?tool=[a-z][a-z0-9-]{0,63}$/.test(url.search)) return path;
  // Static App Router navigation adds a generated cache key to its RSC files.
  if (url.search && !(path.endsWith('.txt') && /^\?_rsc(?:=[\w-]{1,64})?$/.test(url.search)) &&
    !(/^\/workers\/(?:[\w.-]+-[A-Z0-9]{8}\.(?:js|mjs)|(?:libheif|lame|ffmpeg-decoder)\.mjs)$/.test(path) &&
      /^\?filekit-retry=\d{1,16}$/.test(url.search))) return;
  return path;
}

async function staticResponse(path) {
  const response = await fetch(path, { cache: 'reload', credentials: 'omit', mode: 'same-origin', redirect: 'error' });
  const hash = build.assets[path]?.hash;
  if (!response.ok || !hash) return response;
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return actual === hash ? response : undefined;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(shellName);
    // Keep the download from competing with an unbounded number of requests.
    for (let index = 0; index < build.precache.length; index += 8) {
      await Promise.all(build.precache.slice(index, index + 8).map(async path => {
        const response = await loadEngine('offline setup', async () => {
          const value = await staticResponse(path);
          if (!value?.ok) throw new Error(`Could not precache ${path}`);
          return value;
        });
        await cache.put(path, response);
      }));
    }
    // Write only after every asset is available so a partial install stays pending.
    await cache.put(readyKey, new Response('ready'));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = (await caches.keys()).filter(name => name.startsWith(shellPrefix) && name !== shellName);
    // Tabs on the preceding build may still need its hashed modules during reload.
    await Promise.all(names.slice(0, -1).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (!event.source?.url || new URL(event.source.url).origin !== self.location.origin) return;
  if (event.data === 'filekit-activate') event.waitUntil(self.skipWaiting());
  if (event.data === 'filekit-offline-status' && event.ports[0]) {
    event.waitUntil((async () => {
      const cache = await caches.open(shellName);
      const cacheNames = new Set(await caches.keys());
      const modelCaches = new Map(await Promise.all([...new Set(build.models.map(model => model.cache))]
        .filter(name => cacheNames.has(name)).map(async name => {
          const modelCache = await caches.open(name);
          const paths = new Set((await modelCache.keys()).map(request => new URL(request.url).pathname));
          return [name, paths];
        })));
      const runtime = cacheNames.has(runtimeName) ? await caches.open(runtimeName) : undefined;
      const runtimePaths = new Set((await runtime?.keys() ?? []).map(request => {
        const url = new URL(request.url);
        return url.pathname + url.search;
      }));
      const hasRuntime = path => shellPaths.has(path) || runtimePaths.has(runtimeKey(path));
      const models = build.models.map(({ category, label, cache: name, ...model }) => {
        const hasFiles = ({ paths = [], runtime: dependencies = [] }) =>
          paths.every(path => modelCaches.get(name)?.has(path)) && dependencies.every(hasRuntime);
        return { category, label, ready: model.paths.length > 0 && hasFiles(model) && model.alternatives.some(hasFiles) };
      });
      event.ports[0].postMessage({ ready: Boolean(await cache.match(readyKey)), models,
        magickReady: hasRuntime('/workers/magick.wasm'), qpdfReady: hasRuntime('/workers/pdf/qpdf.wasm'),
      });
    })());
  }
});

let lastUpdate = 0;
async function revalidatePage(cache, path) {
  try {
    const response = await staticResponse(path);
    if (response?.ok) await cache.put(path, response);
    // Keep the document and its matching scripts together until the user reloads.
    if (!response && Date.now() - lastUpdate > 30_000) {
      lastUpdate = Date.now();
      await self.registration.update();
    }
  } catch {
    // The cached page stays available without a network connection.
  }
}

async function fromShell(cache, path) {
  return await cache.match(path) ?? await staticResponse(path) ?? Response.error();
}

async function fromRuntime(path, asset) {
  const cache = await caches.open(runtimeName);
  const key = runtimeKey(path);
  const cached = await cache.match(key);
  if (cached) return cached;
  const response = await staticResponse(path);
  if (!response) return Response.error();
  if (response.ok) await cache.put(key, response.clone()).catch(() => {});
  return response;
}

async function oldChunk(path) {
  // Accept only generated content-hashed module names from prior builds.
  const flight = /^\/_next\/static\/flight\/(?:shell-)?[a-f\d]{64}\.js$/.test(path);
  if (!flight && !/^\/(?:workers\/[\w.-]+-[A-Z0-9]{8}\.(?:js|mjs|wasm)|_next\/static\/chunks\/[\w.-]+\.(?:js|css))$/.test(path)) {
    return Response.error();
  }
  for (const name of (await caches.keys()).reverse()) {
    if (!name.startsWith(shellPrefix)) continue;
    const cached = await (await caches.open(name)).match(path);
    if (cached) return cached;
  }
  if (flight) {
    const cached = await (await caches.open(runtimeName)).match(path, { ignoreSearch: true });
    if (cached) return cached;
  }
  // Surface a stale chunk as a 404 so the engine loader can offer Reload.
  return new Response(null, { status: 404 });
}

self.addEventListener('fetch', event => {
  if (!event.request.url.startsWith('http')) return;
  const path = requestPath(event.request);
  const asset = path && build.assets[path];
  if (!asset) {
    event.respondWith(path ? oldChunk(path) : Response.error());
    return;
  }
  if (asset.verified) {
    // The model loaders check SHA-256 before writing to their content-addressed caches.
    event.respondWith(fetch(path, { credentials: 'omit', mode: 'same-origin', redirect: 'error' }));
    return;
  }
  if (shellPaths.has(path)) {
    const cache = caches.open(shellName);
    event.respondWith(cache.then(value => fromShell(value, path)));
    if (asset.page) event.waitUntil(cache.then(value => revalidatePage(value, path)));
    return;
  }
  event.respondWith(fromRuntime(path, asset));
});
