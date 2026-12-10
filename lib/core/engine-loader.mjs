export const updatedMessage = 'FileKit was updated. Reload to continue.';

export class EngineLoadError extends Error {
  constructor(engine, reason) {
    super(reason === 'updated' ? updatedMessage
      : reason === 'model-offline' ? `${engine} needs a one-time download. Connect to the internet and try again.`
        : reason === 'offline' ? `The ${engine} tools aren't available offline yet. Connect to the internet and try again.`
          : `Couldn't load the ${engine} tools. Check your connection and try again.`);
    this.name = reason === 'updated' ? 'EngineUpdateError' : 'EngineLoadError';
  }
}

// Comlink preserves an error's name and message across worker boundaries.
export const isEngineLoadError = error => error instanceof Error &&
  (error.name === 'EngineLoadError' || error.name === 'EngineUpdateError');

export function isNetworkLoadError(error) {
  return isEngineLoadError(error) || error instanceof Error &&
    /failed to fetch|networkerror|network error|load failed|loading chunk|failed to load chunk|importing a module script|dynamically imported module|fetch event|error loading dynamically|import.*module.*failed/i.test(error.message);
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
}

export async function loadEngine(engine, load, { signal, model = false, shouldRetry = () => true } = {}) {
  let failure;
  for (let attempt = 0; attempt < 3; attempt++) {
    signal?.throwIfAborted();
    try {
      return await load(attempt);
    } catch (error) {
      signal?.throwIfAborted();
      if (error?.name === 'AbortError' || isEngineLoadError(error) || !shouldRetry(error)) throw error;
      failure = error;
      if (globalThis.navigator?.onLine === false) break;
      if (attempt < 2) await delay(200 * 2 ** attempt, signal);
    }
  }
  console.warn(`FileKit could not load ${engine}`, failure);
  throw new EngineLoadError(engine, globalThis.navigator?.onLine === false ? model ? 'model-offline' : 'offline' : undefined);
}

export const hashedWorkerAsset = /^(?:\/_filekit\/[a-f0-9]{20}\/(?:workers|bg-runtime)\/.+\.(?:[cm]?js|wasm)|\/workers\/[^/]+-[A-Z0-9]{8}\.(?:js|wasm))$/;

export function loadStaticAsset(engine, input, init, { fetcher = globalThis.fetch, model = false, read } = {}) {
  const request = new Request(input, { ...init, mode: 'same-origin', redirect: 'error' });
  const url = new URL(request.url);
  if (url.origin !== globalThis.location.origin || request.method !== 'GET' || request.body) {
    return Promise.reject(new Error('FileKit assets must use same-origin GET requests.'));
  }
  return loadEngine(engine, async attempt => {
    const response = await fetcher(attempt ? new Request(request, { cache: 'reload' }) : request);
    if (response.status === 404 && hashedWorkerAsset.test(url.pathname)) {
      console.warn('FileKit worker asset no longer exists', url.pathname);
      throw new EngineLoadError(engine, 'updated');
    }
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url.pathname}`);
    return read ? read(response) : response;
  }, { signal: request.signal, model, shouldRetry: error => !/failed (?:SHA-256|integrity) verification/.test(error?.message ?? '') });
}
