import { outputFormats } from '../../tools/image/formats';

export function encodeIco(sizes: readonly number[], images: readonly Blob[]) {
  // ICO stores a directory followed by one image for each selected size.
  const directory = new DataView(new ArrayBuffer(6 + sizes.length * 16));
  directory.setUint16(2, 1, true);
  directory.setUint16(4, sizes.length, true);
  let offset = directory.byteLength;
  for (const [index, size] of sizes.entries()) {
    const entry = 6 + index * 16;
    directory.setUint8(entry, size % 256);
    directory.setUint8(entry + 1, size % 256);
    directory.setUint16(entry + 4, 1, true);
    directory.setUint16(entry + 6, 32, true);
    directory.setUint32(entry + 8, images[index].size, true);
    directory.setUint32(entry + 12, offset, true);
    offset += images[index].size;
  }
  return new Blob([directory.buffer, ...images], { type: outputFormats.ico.mime });
}
