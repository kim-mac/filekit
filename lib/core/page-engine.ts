import { EngineLoadError, isNetworkLoadError, loadEngine } from './engine-loader.mjs';

export function loadPageEngine<T>(name: string, importer: () => Promise<T>) {
  return loadEngine(name, async attempt => {
    try {
      return await importer();
    } catch (error) {
      if (attempt === 2 && error instanceof Error && navigator.onLine) {
        const path = error.message.match(/\/_next\/static\/chunks\/[\w.-]+\.js\b/)?.[0];
        if (path) {
          const response = await fetch(path, { mode: 'same-origin', redirect: 'error', cache: 'no-store' }).catch(() => undefined);
          if (response?.status === 404) {
            console.warn('FileKit could not find a page chunk from the current tab', error);
            throw new EngineLoadError(name, 'updated');
          }
        }
      }
      throw error;
    }
  }, { shouldRetry: isNetworkLoadError });
}
