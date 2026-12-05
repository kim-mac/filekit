import { useState } from 'react';

type FileEntry = { id: string };
export type MergeOrigin = { sources: readonly string[]; selected: string };

export function insertMergedFile<T extends FileEntry>(entries: readonly T[], entry: T, sources: readonly string[]) {
  const last = entries.findLastIndex(item => sources.includes(item.id));
  const index = last < 0 ? entries.length : last + 1;
  return [...entries.slice(0, index), entry, ...entries.slice(index)];
}

export function useMergeHistory<T extends FileEntry>(restore: (entry: T, sources: readonly string[]) => void) {
  const [redoStack, setRedoStack] = useState<{ entry: T; origin: MergeOrigin }[]>([]);
  const removed = redoStack.at(-1);
  function rememberRemoved(entry: T, origin: MergeOrigin) {
    setRedoStack(previous => [...previous, { entry, origin }]);
  }
  function clear() {
    setRedoStack(previous => previous.length ? [] : previous);
  }
  function redoMerge() {
    if (!removed) return;
    restore(removed.entry, removed.origin.sources);
    setRedoStack(previous => previous.slice(0, -1));
  }
  function toast(disabled: boolean, beforeRedo?: () => void) {
    return removed && <div className="merge-toast">
      <span role="status">Merged file removed</span> — <button type="button" className="workspace-text-action"
        aria-label="Redo merge" disabled={disabled} onClick={() => { beforeRedo?.(); redoMerge(); }}>Redo</button>
      <button type="button" className="workspace-text-action" aria-label="Dismiss merge undo" onClick={clear}>×</button>
    </div>;
  }
  return { removed, redoStack, rememberRemoved, clear, redoMerge, toast };
}
