import { fallbackTextFont, maxTextFontBytes, textFonts, type TextFont } from '../../tools/image/text-options';

export function createTextFontLoader<Font>(
  read: (source: string | Blob) => Promise<ArrayBuffer>,
  parse: (bytes: Uint8Array) => Font,
) {
  const bundled = new Map<string, Promise<Font>>();
  const local = new WeakMap<Blob, Promise<Font>>();
  function loadBundled(path: string) {
    const cached = bundled.get(path);
    if (cached) return cached;
    const pending = read(path).then(bytes => parse(new Uint8Array(bytes))).catch(error => {
      bundled.delete(path);
      throw error;
    });
    bundled.set(path, pending);
    return pending;
  }
  return async ({ id, blob }: TextFont) => {
    if (blob) {
      if (!blob.size || blob.size > maxTextFontBytes) throw new Error('Choose a font file under 12 MB.');
      const pending = local.get(blob) ?? read(blob).then(bytes => parse(new Uint8Array(bytes)));
      local.set(blob, pending);
      try {
        return { font: await pending, fallback: false };
      } catch {
        throw new Error('Could not open this font. Choose a valid TTF, OTF, WOFF, or WOFF2 file.');
      }
    }
    const selected = textFonts.find(([key]) => key === id);
    if (selected) {
      try {
        return { font: await loadBundled(selected[3]), fallback: false };
      } catch (error) {
        if (selected === fallbackTextFont) throw new Error('Could not load the default text font. Try again.', { cause: error });
      }
    }
    try {
      return { font: await loadBundled(fallbackTextFont[3]), fallback: true };
    } catch (error) {
      throw new Error('Could not load a text font. Try again.', { cause: error });
    }
  };
}
