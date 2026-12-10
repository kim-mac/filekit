import { versionedAssetPath } from '../pwa/asset-version.mjs';
import type { Category } from '../core/contracts';

const requested = new Set<Category>();
let index: Promise<Partial<Record<Category, string[]>>> | undefined;

export function preloadCategoryEngine(category: Category) {
  if (requested.has(category) || !navigator.onLine) return;
  requested.add(category);
  const start = () => {
    index ??= fetch(versionedAssetPath('/workers/core-engines.json'), { mode: 'same-origin', redirect: 'error' })
      .then(response => {
        if (!response.ok) throw new Error('Engine manifest unavailable.');
        return response.json();
      });
    void index.then(manifest => {
      const paths = manifest[category] ?? [];
      for (const path of ['/workers/engine-runtime.js', ...paths]) {
        if (!/^\/workers\/[\w./-]+\.(?:js|mjs)$/.test(path) || path.includes('..')) continue;
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = versionedAssetPath(path);
        link.setAttribute('fetchpriority', 'low');
        document.head.append(link);
      }
    }).catch(error => {
      index = undefined;
      requested.delete(category);
      console.debug('FileKit could not preload the category engine', error);
    });
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 1_000 });
  else setTimeout(start, 0);
}
