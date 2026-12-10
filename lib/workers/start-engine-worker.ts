import { versionedAssetPath } from '../pwa/asset-version.mjs';
import { loadEngine } from '../core/engine-loader.mjs';

export function startEngineWorker(path: string, engine: string, signal?: AbortSignal): Promise<Worker> {
  return loadEngine(engine, () => new Promise<Worker>((resolve, reject) => {
    const worker = new Worker(new URL(versionedAssetPath(path), location.origin), { type: 'module' });
    const timeout = setTimeout(() => fail(new Error('Worker initialization timed out.')), 30_000);
    function cleanUp() {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
      worker.removeEventListener('error', fail);
      worker.removeEventListener('message', ready);
    }
    function fail(cause: unknown) {
      cleanUp();
      worker.terminate();
      reject(cause);
    }
    function abort() { fail(signal?.reason); }
    function ready(event: MessageEvent) {
      if (event.data !== 'filekit-worker-ready') return;
      cleanUp();
      resolve(worker);
    }
    signal?.addEventListener('abort', abort, { once: true });
    worker.addEventListener('error', fail);
    worker.addEventListener('message', ready);
  }), { signal });
}
