export function clipboardFiles(clipboard: DataTransfer | null) {
  const files = Array.from(clipboard?.files ?? []);
  if (files.length) return files;
  return Array.from(clipboard?.items ?? []).flatMap(item => {
    const file = item.kind === 'file' ? item.getAsFile() : null;
    return file ? [file] : [];
  });
}
