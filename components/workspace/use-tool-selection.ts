import { useState, useSyncExternalStore } from 'react';
import type { CategoryRegistry } from '../../lib/core/registry';

function subscribeToHistory(change: () => void) {
  window.addEventListener('popstate', change);
  return () => window.removeEventListener('popstate', change);
}

export function useToolSelection<State, Context>(registry: CategoryRegistry<State, Context>, fallback: string) {
  // Static routes render their default tool and resolve the query after hydration.
  const requested = useSyncExternalStore(subscribeToHistory,
    () => new URLSearchParams(window.location.search).get('tool'), () => null);
  const [selection, setSelection] = useState<{ id: string; requested: string | null }>();
  const linkedTool = registry.list().find(({ id }) => id === requested);
  const id = selection?.requested === requested ? selection.id : linkedTool?.id ?? fallback;
  return [id, (id: string) => setSelection({ id, requested }), requested] as const;
}
