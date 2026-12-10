import { EngineLoadError, hashedWorkerAsset, isNetworkLoadError, loadEngine, loadStaticAsset } from '../core/engine-loader.mjs';
import { versionedAsset } from '../pwa/asset-version.mjs';
import { textFonts } from '../tools/image/text-options.ts';

const workerPath = globalThis.location.pathname;
const workerVersion = versionedAsset.exec(workerPath)?.[1];
const engine = workerPath.includes('/pdf') ? 'PDF'
  : workerPath.includes('/audio') ? 'Audio'
    : workerPath.includes('/video') ? 'Video'
      : workerPath.includes('/background') ? 'background removal'
        : workerPath.includes('/faces') ? 'face detection' : 'image';
const rawFetch = globalThis.fetch.bind(globalThis);
const imageFontPaths = new Set(textFonts.map(([, , , path]) => path));

// Codec vendors, PDF.js, and ONNX call fetch internally. Apply the same
// retry policy to those requests and constrain them to static asset roots.
globalThis.fetch = (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const revision = versionedAsset.exec(url.pathname);
  const path = revision?.[2] ?? url.pathname;
  if (url.origin !== location.origin || request.method !== 'GET' || request.body ||
      (revision && revision[1] !== workerVersion) ||
      (!/^\/(?:workers|fonts\/pdf|bg-runtime|bg-models|bg-model-source|upscale-models|face-models)\//.test(path) &&
        !(engine === 'image' && !url.search && imageFontPaths.has(path)))) {
    return Promise.reject(new Error('FileKit workers can only request bundled assets.'));
  }
  // These transports verify bytes while streaming and perform their own retries.
  if (/^\/(?:bg-models|upscale-models|face-models)\/|\.json$|\.traineddata$/.test(url.pathname)) {
    return rawFetch(request, { redirect: 'error' });
  }
  const model = /\/bg-model-source\//.test(url.pathname);
  return loadStaticAsset(engine, request, undefined, { fetcher: rawFetch, model });
};

let retryId = 0;
const failed = new Set();

// A browser can remember a failed native import for the life of this worker.
// Give subsequent attempts a fresh URL while keeping the static asset path.
export async function importEngine(url, importer) {
  return loadEngine(engine, async attempt => {
    const target = new URL(url);
    if (attempt || failed.has(url)) target.searchParams.set('filekit-retry', String(++retryId));
    try {
      const module = await importer(target.href);
      failed.delete(url);
      return module;
    } catch (error) {
      failed.add(url);
      if (attempt === 2 && hashedWorkerAsset.test(target.pathname) && isNetworkLoadError(error) && navigator.onLine !== false) {
        const probe = await rawFetch(new URL(url), { redirect: 'error', cache: 'no-store' }).catch(() => undefined);
        if (probe?.status === 404) {
          console.warn('FileKit could not find a chunk from the current tab', error);
          throw new EngineLoadError(engine, 'updated');
        }
      }
      throw error;
    }
  }, { shouldRetry: isNetworkLoadError });
}
