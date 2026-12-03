const mp3DecoderDelay = 529;

/** Mediabunny honors the Xing/LAME leading delay. Apply the complementary end padding. */
export async function readMp3EndPadding(file: File): Promise<number> {
  let start = 0;
  // ID3 tags may be large because they contain cover art. Skip them without reading their contents.
  for (let i = 0; i < 4; i++) {
    const tag = new Uint8Array(await file.slice(start, start + 10).arrayBuffer());
    if (tag.length !== 10 || tag[0] !== 73 || tag[1] !== 68 || tag[2] !== 51) break;
    const size = (tag[6] & 127) << 21 | (tag[7] & 127) << 14 | (tag[8] & 127) << 7 | (tag[9] & 127);
    start += 10 + size + (tag[3] === 4 && (tag[5] & 16) !== 0 ? 10 : 0);
  }
  const bytes = new Uint8Array(await file.slice(start, start + 8192).arrayBuffer());
  const view = new DataView(bytes.buffer);
  for (let i = 0; i + 4 <= bytes.length; i++) {
    const header = view.getUint32(i);
    const version = (header >>> 19) & 3;
    const layer = (header >>> 17) & 3;
    if (header >>> 21 !== 0x7ff || version === 1 || layer !== 1) continue;
    const mono = (header & 0xc0) === 0xc0;
    const crc = (header & 0x10000) ? 0 : 2;
    const sideInfo = version === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17);
    const xing = i + 4 + crc + sideInfo;
    if (xing + 8 > bytes.length) continue;
    const word = view.getUint32(xing);
    if (word !== 0x58696e67 && word !== 0x496e666f) continue; // Xing or Info
    const flags = view.getUint32(xing + 4);
    const lame = xing + 8 + (flags & 1 ? 4 : 0) + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
    if (lame + 24 > bytes.length) continue;
    const encoder = view.getUint32(lame);
    if (encoder !== 0x4c414d45 && encoder !== 0x4c617666 && encoder !== 0x4c617663) return 0; // LAME, Lavf or Lavc
    const padding = (bytes[lame + 22] & 15) << 8 | bytes[lame + 23];
    return Math.max(0, padding - mp3DecoderDelay);
  }
  return 0;
}

const oggCrcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte << 24;
  for (let i = 0; i < 8; i++) crc = (crc << 1) ^ (crc & 0x80000000 ? 0x04c11db7 : 0);
  return crc;
});

/** Ogg Opus presents only the samples between pre-skip and its EOS granule. */
export async function readOpusOggEnd(file: File): Promise<number | undefined> {
  const header = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  if (header.length < 46) return;
  const view = new DataView(header.buffer);
  const packetStart = 27 + header[26];
  if (view.getUint32(0) !== 0x4f676753 || packetStart + 19 > header.length) return;
  if (view.getUint32(packetStart) !== 0x4f707573 || view.getUint32(packetStart + 4) !== 0x48656164) return;
  const preSkip = BigInt(view.getUint16(packetStart + 10, true));
  const serial = view.getUint32(14, true);
  // 65,307 bytes is the maximum size of an Ogg page.
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 65_307)).arrayBuffer());
  const pages = new DataView(tail.buffer);
  for (let i = tail.length - 27; i >= 0; i--) {
    if (tail[i] !== 79 || pages.getUint32(i) !== 0x4f676753 || tail[i + 4] !== 0 || !(tail[i + 5] & 4)
      || pages.getUint32(i + 14, true) !== serial) continue;
    const dataOffset = i + 27 + tail[i + 26];
    if (dataOffset > tail.length) continue;
    let end = dataOffset;
    for (let j = i + 27; j < dataOffset; j++) end += tail[j];
    if (end > tail.length) continue;
    let crc = 0;
    for (let j = i; j < end; j++) {
      const byte = j >= i + 22 && j < i + 26 ? 0 : tail[j];
      crc = (crc << 8) ^ oggCrcTable[(crc >>> 24) ^ byte];
    }
    if ((crc >>> 0) !== pages.getUint32(i + 22, true)) continue;
    const frames = Number(pages.getBigInt64(i + 6, true) - preSkip);
    if (Number.isSafeInteger(frames) && frames > 0) return frames / 48000;
  }
}

/** Preserve the exact presentation length by setting Opus end trimming on the final Ogg page. */
export class OpusOggEnd {
  private preSkip = 0;
  private previous = BigInt(0);
  private end?: { position: number; page: Uint8Array<ArrayBuffer> };

  accept(data: Uint8Array, position: number) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const flags = data[5];
    if (flags & 2) this.preSkip = view.getUint16(27 + data[26] + 10, true);
    if (flags & 4) this.end = { position, page: Uint8Array.from(data) };
    else {
      const granule = view.getBigInt64(6, true);
      if (granule >= BigInt(0)) this.previous = granule;
    }
  }

  finish(frames: number, sampleRate: number) {
    if (!this.end) return;
    const { page, position } = this.end;
    const view = new DataView(page.buffer);
    const granule = BigInt(this.preSkip + Math.round(frames * 48000 / sampleRate));
    if (granule < this.previous || granule >= view.getBigInt64(6, true)) return;
    view.setBigInt64(6, granule, true);
    view.setUint32(22, 0, true);
    let crc = 0;
    for (const byte of page) crc = (crc << 8) ^ oggCrcTable[(crc >>> 24) ^ byte];
    view.setUint32(22, crc, true);
    return { page, position };
  }
}
