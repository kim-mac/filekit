export const convertDescription = 'Same setting as the Export format · applies to all visible files';

export function convertTarget<T extends string>(to: string | null, formats: readonly T[]) {
  const target = to?.toLowerCase();
  return formats.find(format => format === target || (format === 'jpeg' && target === 'jpg'));
}

export function updateExport<T extends { id: string }>(entries: readonly T[], hidden: ReadonlySet<string>,
  selected: string, batch: boolean, change: (entry: T) => T) {
  return entries.map(entry => (batch ? !hidden.has(entry.id) : entry.id === selected) ? change(entry) : entry);
}
