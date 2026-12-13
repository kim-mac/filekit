import { useMemo, useState } from 'react';

export function visibleFiles<T extends { id: string }>(entries: readonly T[], hidden: ReadonlySet<string>) {
  return entries.filter(entry => !hidden.has(entry.id));
}

export function useFileVisibility<T extends { id: string }>(entries: readonly T[]) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const visible = useMemo(() => visibleFiles(entries, hidden), [entries, hidden]);
  function toggle(id: string) {
    setHidden(current => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
  return { visible, hidden, toggle };
}
