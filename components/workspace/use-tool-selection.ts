import { useState, useSyncExternalStore } from 'react';
import type { CategoryRegistry } from '../../lib/core/registry';

function subscribeToHistory(change: () => void) {
  window.addEventListener('popstate', change);
  return () => window.removeEventListener('popstate', change);
}

export function toolQuery(search: string) {
  const params = new URLSearchParams(search);
  const requested = params.get('tool');
  return { requested, to: requested === 'convert' ? params.get('to') : null };
}

export function useToolSelection<State, Context>(registry: CategoryRegistry<State, Context>, fallback = registry.list()[0].id) {
  // Static routes render their default tool and resolve the query after hydration.
  const search = useSyncExternalStore(subscribeToHistory, () => window.location.search, () => '');
  const { requested, to } = toolQuery(search);
  const [selection, setSelection] = useState<{ id: string; requested: string | null }>();
  const linkedTool = registry.list().find(({ id }) => id === requested);
  const id = selection?.requested === requested ? selection.id : linkedTool?.id ?? fallback;
  return [id, (id: string) => setSelection({ id, requested }), requested, to] as const;
}
