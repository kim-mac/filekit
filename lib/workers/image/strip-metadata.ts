import { outputFormats, type InputFormat } from '../../tools/image/formats';

type Range = [start: number, end: number];

function jpegMetadata(bytes: Uint8Array, view: DataView): Range[] | undefined {
  const removed: Range[] = [];
  let scan = false;
  for (let offset = 2; offset < bytes.length;) {
    const start = scan ? bytes.indexOf(0xff, offset) : offset;
    if (start < 0 || bytes[start] !== 0xff) return;
    offset = start + 1;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    // Stuffed bytes and restart markers are part of the compressed scan.
    if (scan && (marker === 0 || marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9) {
      if (offset < bytes.length) removed.push([offset, bytes.length]);
      return removed;
    }
    if (marker === 0x01) continue; // Standalone TEM marker.
    if (marker < 0xc0 || marker >= 0xd0 && marker <= 0xd8 || offset + 2 > bytes.length) return;
    const length = view.getUint16(offset);
    const end = offset + length;
    if (length < 2 || end > bytes.length) return;
    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) removed.push([start, end]);
    scan = marker === 0xda || scan && marker === 0xdc; // SOS or DNL inside a scan.
    offset = end;
  }
}

const pngPrivateChunks = new Set([0x65584966, 0x74455874, 0x69545874, 0x7a545874, 0x74494d45]); // eXIf, tEXt, iTXt, zTXt, tIME

function pngMetadata(view: DataView): Range[] | undefined {
  const removed: Range[] = [];
  for (let start = 8; start + 12 <= view.byteLength;) {
    const length = view.getUint32(start);
    const type = view.getUint32(start + 4);
    const end = start + 12 + length;
    if (end > view.byteLength) return;
    if (pngPrivateChunks.has(type)) removed.push([start, end]);
    if (type === 0x49454e44) { // IEND
      if (length !== 0) return;
      if (end < view.byteLength) removed.push([end, view.byteLength]);
      return removed;
    }
    start = end;
  }
}

function webpMetadata(view: DataView, bytes: Uint8Array) {
  if (view.byteLength < 12) return;
  const riffEnd = view.getUint32(4, true) + 8;
  if (riffEnd > view.byteLength || riffEnd < 12) return;
  const removed: Range[] = [];
  const flags: number[] = [];
  for (let start = 12; start < riffEnd;) {
    if (start + 8 > riffEnd) return;
    const type = view.getUint32(start);
    const length = view.getUint32(start + 4, true);
    const end = start + 8 + length + length % 2;
    if (end > riffEnd) return;
    if (type === 0x45584946 || type === 0x584d5020) removed.push([start, end]); // EXIF, XMP
    if (type === 0x56503858) { // VP8X
      if (length !== 10) return;
      if (bytes[start + 8] & 0x0c) flags.push(start + 8);
    }
    start = end;
  }
  if (riffEnd < view.byteLength) removed.push([riffEnd, view.byteLength]);
  return { removed, flags };
}

// A missing result means the caller should re-encode. Slice the container so
// compressed pixels and retained color chunks stay byte-for-byte intact.
export function stripImageMetadata(original: Blob, buffer: ArrayBuffer, format: InputFormat): Blob | undefined {
  if (format !== 'jpeg' && format !== 'png' && format !== 'webp') return;
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const webp = format === 'webp' ? webpMetadata(view, bytes) : undefined;
  const removed = format === 'jpeg' ? jpegMetadata(bytes, view) : format === 'png' ? pngMetadata(view) : webp?.removed;
  if (!removed) return;
  const mime = outputFormats[format].mime;
  if (!removed.length && !webp?.flags.length) return original.slice(0, original.size, mime);

  const parts: BlobPart[] = [];
  let retained = 0;
  if (webp) {
    const header = bytes.slice(0, 12);
    const removedBytes = removed.reduce((total, [start, end]) => total + end - start, 0);
    new DataView(header.buffer).setUint32(4, bytes.length - 8 - removedBytes, true);
    parts.push(header);
    retained = 12;
  }
  const changes = [...removed, ...(webp?.flags.map((offset): Range => [offset, offset + 1]) ?? [])].sort((a, b) => a[0] - b[0]);
  const flagOffsets = new Set(webp?.flags);
  for (const [start, end] of changes) {
    if (start > retained) parts.push(original.slice(retained, start));
    if (flagOffsets.has(start)) parts.push(Uint8Array.of(bytes[start] & ~0x0c));
    retained = end;
  }
  if (retained < bytes.length) parts.push(original.slice(retained));
  return new Blob(parts, { type: mime });
}
