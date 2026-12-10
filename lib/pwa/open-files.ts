import { useLayoutEffect } from 'react';

const owners = new Set<symbol>();
const listeners = new Set<() => void>();

export const hasOpenFiles = () => owners.size > 0;

export function observeOpenFiles(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useOpenFiles(open: boolean) {
  useLayoutEffect(() => {
    if (!open) return;
    const owner = Symbol();
    owners.add(owner);
    const notify = () => queueMicrotask(() => listeners.forEach(listener => listener()));
    notify();
    return () => {
      owners.delete(owner);
      notify();
    };
  }, [open]);
}
