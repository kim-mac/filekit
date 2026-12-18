import { versionedAsset, versionedAssetPath } from './asset-version.mjs';
import { serviceWorkerHost } from './hosts';
import { SITE_URL } from '../site-config';
import { socialPresets } from '../social/presets';

// This worker is bundled after the generated asset list by scripts/build-pwa.mjs.
const shellPrefix = 'filekit-shell-';
const shellName = shellPrefix + build.version;
const runtimePrefix = 'filekit-runtime-';
const runtimeName = runtimePrefix + build.version;
const shellPaths = new Set(build.precache);
const assetPath = path => versionedAssetPath(path, build.version);
const network = (path, cache = 'reload') => fetch(path, {
  cache, credentials: 'omit', mode: 'same-origin', redirect: 'error',
});

function requestPath(request) {
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET' || request.body) return;
  let path = url.pathname;
  const canonical = versionedAsset.exec(path)?.[2] ?? path;
  if (!build.assets[path] && !path.endsWith('/') && build.assets[`${path}/`]?.page) path += '/';
  // The tool is selected from the browser URL. Fetch and cache only the verified page path.
  if (request.mode === 'navigate' && /^\/(images|pdf|audio|video|data)\/$/.test(path) &&
    /^\?tool=[a-z][a-z0-9-]{0,63}$/.test(url.search)) return path;
  if (request.mode === 'navigate' && /^\/(images|audio|video)\/$/.test(path) &&
    /^\?tool=convert&to=(?:jpe?g|png|webp|avif|gif|bmp|tiff|ico|mp3|wav|m4a|ogg|opus|webm|flac|mp4)$/i.test(url.search)) return path;
  if (request.mode === 'navigate' && path === '/social/' && url.search) {
    const params = url.searchParams;
    const platform = params.get('platform');
    const tool = params.get('tool');
    if (Object.hasOwn(socialPresets, platform) && (params.size === 1 || params.size === 2 &&
      socialPresets[platform].some(preset => preset.id === tool))) return path;
  }
  // Static App Router navigation adds a generated cache key to its RSC files.
  if (url.search && !(path.endsWith('.txt') && /^\?_rsc(?:=[\w-]{1,64})?$/.test(url.search)) &&
    !(/^\/workers\/(?:[\w.-]+-[A-Z0-9]{8}\.(?:js|mjs)|(?:libheif|lame|ffmpeg-decoder)\.mjs)$/.test(canonical) &&
      /^\?filekit-retry=\d{1,16}$/.test(url.search))) return;
  return path;
}

async function staticResponse(path) {
  const response = await network(assetPath(path));
  if (!response.ok) return response;
  if (build.assets[path].page) return await sameBuildPage(path, response) ? response : undefined;
  const { hash } = build.assets[path];
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return actual === hash ? response : undefined;
}

function install(event) {
  event.waitUntil((async () => {
    const cache = await caches.open(shellName).catch(error => {
      console.warn('FileKit could not open the offline cache.', error);
    });
    if (!cache) return;
    // Keep the download from competing with an unbounded number of requests.
    for (let index = 0; index < build.precache.length; index += 8) {
      await Promise.all(build.precache.slice(index, index + 8).map(async path => {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const response = await staticResponse(path);
            if (!response?.ok) throw new Error(response ? `HTTP ${response.status}` : 'Unexpected build or asset bytes');
            await cache.put(path, response);
            return;
          } catch (error) {
            if (attempt) console.warn(`FileKit could not precache ${path}.`, error);
          }
        }
      }));
    }
  })());
}

function activate(event) {
  event.waitUntil((async () => {
    const names = await caches.keys();
    const previous = names.filter(name => name.startsWith(shellPrefix) && name !== shellName);
    // Tabs on the preceding build may still need its hashed modules during reload.
    const remove = previous.slice(0, -1).flatMap(name => [name, runtimePrefix + name.slice(shellPrefix.length)]);
    if (names.includes('filekit-runtime-v1') && previous.length === 0) remove.push('filekit-runtime-v1');
    await Promise.allSettled(remove.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
}

function message(event) {
  if (!event.source?.url || new URL(event.source.url).origin !== self.location.origin) return;
  if (event.data === 'filekit-activate') event.waitUntil(self.skipWaiting());
  if (event.data === 'filekit-offline-status' && event.ports[0]) {
    event.waitUntil((async () => {
      const shell = await caches.open(shellName);
      const savedShell = new Set((await shell.keys()).map(request => new URL(request.url).pathname));
      const cacheNames = new Set(await caches.keys());
      const modelCaches = new Map(await Promise.all([...new Set(build.models.map(model => model.cache))]
        .filter(name => cacheNames.has(name)).map(async name => {
          const modelCache = await caches.open(name);
          const paths = new Set((await modelCache.keys()).map(request => new URL(request.url).pathname));
          return [name, paths];
        })));
      const runtime = cacheNames.has(runtimeName) ? await caches.open(runtimeName) : undefined;
      const runtimePaths = new Set((await runtime?.keys() ?? []).map(request => new URL(request.url).pathname));
      const hasRuntime = path => savedShell.has(path) || runtimePaths.has(path);
      const models = build.models.map(({ category, label, cache: name, ...model }) => {
        const hasFiles = ({ paths = [], runtime: dependencies = [] }) =>
          paths.every(path => modelCaches.get(name)?.has(path)) && dependencies.every(hasRuntime);
        return { category, label, ready: model.paths.length > 0 && hasFiles(model) && model.alternatives.some(hasFiles) };
      });
      event.ports[0].postMessage({ version: build.version, ready: build.precache.every(path => savedShell.has(path)), models,
        magickReady: hasRuntime('/workers/magick.wasm'), qpdfReady: hasRuntime('/workers/pdf/qpdf.wasm'),
      });
    })());
  }
}

let lastUpdate = 0;
async function checkForUpdate() {
  if (Date.now() - lastUpdate <= 30_000) return;
  lastUpdate = Date.now();
  await self.registration.update().catch(() => {});
}

async function sameBuildPage(path, response) {
  const header = response.headers.get('X-FileKit-Build');
  if (path.endsWith('.txt')) return header === build.version;
  const html = await response.clone().text();
  const meta = /<meta name="filekit-build" content="([^"]+)"/.exec(html);
  return (meta?.[1] ?? header) === build.version;
}

async function cachedAsset(path) {
  const name = shellPaths.has(path) ? shellName : runtimeName;
  const cache = await caches.open(name).catch(() => undefined);
  const saved = await cache?.match(path).catch(() => undefined);
  if (saved) return saved;
  const response = await staticResponse(path).catch(() => undefined);
  // A newer deploy may have replaced this URL. Never cache unchecked bytes.
  if (!response?.ok) return network(assetPath(path), 'no-cache');
  await cache?.put(path, response.clone()).catch(() => {});
  return response;
}

async function unknownAsset(path, destination) {
  // Accept only generated content-hashed module names from prior builds.
  const flight = /^\/_next\/static\/flight\/(?:shell-)?[a-f\d]{64}\.js$/.test(path);
  const nextChunk = /^\/_next\/static\/chunks\/(?:turbopack-)?[a-z\d_-]{10,20}\.(?:js|css)$/.test(path);
  const nextMedia = /^\/_next\/static\/media\/[\w-]+\.[a-z\d_-]{8,}\.(?:wasm|woff2)$/.test(path);
  if (!flight && !nextChunk && !nextMedia) {
    // Allow new public assets while keeping arbitrary user file paths off the network.
    const publicAsset = /^\/(?:brand|fonts|illustrations|_next\/static|assets|share|licenses)\/[\w./-]+$/.test(path);
    const resource = ['image', 'font', 'script', 'style', 'manifest', 'worker'].includes(destination);
    const module = /^\/[\w./-]+\.(?:[cm]?js|css|wasm|woff2?|webmanifest|json)$/.test(path);
    return publicAsset || resource || module ? network(path, 'default') : Response.error();
  }
  for (const name of (await caches.keys().catch(() => [])).reverse()) {
    if (!name.startsWith(shellPrefix) && !name.startsWith(runtimePrefix)) continue;
    const cached = await caches.match(path, { cacheName: name, ignoreSearch: flight }).catch(() => undefined);
    if (cached) return cached;
  }
  // A document from a newer deployment may refer to Next.js assets outside this worker's manifest.
  try { return await network(path, 'default'); }
  catch { /* Surface a stale chunk as a 404 so the engine loader can offer Reload. */ }
  return new Response(null, { status: 404 });
}

function navigationPage(message, status = 503) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>FileKit</title><main><h1>${message}</h1><p><a href="/">Open FileKit home</a></p></main></html>`, {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function usableNavigation(response) {
  return response && !response.redirected && !['error', 'opaque', 'opaqueredirect'].includes(response.type);
}

async function navigate(event, path) {
  const name = shellPaths.has(path) ? shellName : runtimeName;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  let response;
  try {
    response = await fetch(path, {
      cache: 'no-cache', credentials: 'omit', mode: 'same-origin', signal: controller.signal,
    });
  } catch {
    // Network failure or timeout. navigator.onLine may still be true.
  } finally {
    clearTimeout(timeout);
  }
  if (response?.redirected) return Response.redirect(response.url);
  if (!response?.ok || !usableNavigation(response)) {
    const cache = await caches.open(name).catch(() => undefined);
    const cached = await cache?.match(path).catch(() => undefined);
    if (usableNavigation(cached)) return cached;
    if (usableNavigation(response)) return response;
    return navigationPage(self.navigator.onLine ? 'FileKit could not load this page' : 'This page is unavailable offline');
  }

  const copy = response.clone();
  event.waitUntil((async () => {
    if (await sameBuildPage(path, copy)) await (await caches.open(name)).put(path, copy);
    else await checkForUpdate();
  })().catch(() => {}));
  return response;
}

function handleFetch(event) {
  if (!event.request.url.startsWith('http')) return;
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    const { pathname, search, origin } = url;
    if (origin === self.location.origin && event.request.method === 'GET' && !event.request.body) {
      const allowed = requestPath(event.request);
      const path = pathname.endsWith('/') ? pathname : allowed;
      const asset = path && build.assets[path];
      if (path?.endsWith('/') && asset?.page && (path === pathname || shellPaths.has(path))) {
        // Slashless shell links can use the same precache entry without a network redirect.
        // URL parameters are available to the page. Only request the static document.
        event.respondWith(navigate(event, path));
        return;
      }
      // Leave direct asset links, slash redirects, and routes from a newer deployment to the browser.
      if ((allowed && build.assets[allowed]) ||
        (!search && /^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$/.test(pathname))) return;
    }
    event.respondWith(navigationPage('FileKit could not open this address', 400));
    return;
  }
  const requested = requestPath(event.request);
  const revision = requested && versionedAsset.exec(requested);
  const path = revision ? revision[2] : requested;
  const asset = path && build.assets[path];
  if (path && (revision ? revision[1] !== build.version || !asset : asset && assetPath(path) !== path)) {
    // Never map another deployment's URL to this build's cache or current assets.
    event.respondWith(network(requested));
    return;
  }
  if (!asset) {
    event.respondWith(path ? unknownAsset(path, event.request.destination) : Response.error());
    return;
  }
  if (asset.verified) {
    // The model loaders check SHA-256 before writing to their content-addressed caches.
    event.respondWith(fetch(path, { credentials: 'omit', mode: 'same-origin', redirect: 'error' }));
    return;
  }
  event.respondWith(cachedAsset(path));
}

if (serviceWorkerHost(self.location.hostname) === 'retire') {
  self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
  self.addEventListener('activate', event => event.waitUntil((async () => {
    await Promise.all((await caches.keys()).map(name => caches.delete(name)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    await Promise.allSettled(clients.map(client => {
      const current = new URL(client.url);
      const target = new URL(SITE_URL);
      target.pathname = current.pathname;
      target.search = current.search;
      target.hash = current.hash;
      return client.navigate(target.href);
    }));
  })()));
} else {
  self.addEventListener('install', install);
  self.addEventListener('activate', activate);
  self.addEventListener('message', message);
  self.addEventListener('fetch', handleFetch);
}
