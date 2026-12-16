interface AnimationMuxer {
  add(frame: Blob, duration: number): Promise<void>;
  finish(): Blob;
}

const text = new TextEncoder();

function ascii(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

export function gifSubBlocksEnd(bytes: Uint8Array, offset: number) {
  while (offset < bytes.length) {
    const length = bytes[offset++];
    if (!length) return offset;
    offset += length;
  }
  throw new Error('The GIF contains an incomplete frame.');
}

export function gifPaletteLength(packed: number) {
  return 3 * (2 << (packed & 7));
}

// https://www.w3.org/Graphics/GIF/spec-gif89a.txt
function gifFrame(bytes: Uint8Array<ArrayBuffer>, delay: number): BlobPart[] {
  if (!['GIF87a', 'GIF89a'].includes(ascii(bytes, 0, 6)) || bytes.length < 13) {
    throw new Error('The GIF encoder returned an invalid frame.');
  }
  const screenFlags = bytes[10];
  const globalPalette = bytes.subarray(13, 13 + (screenFlags & 0x80 ? gifPaletteLength(screenFlags) : 0));
  let offset = 13 + globalPalette.length;
  // Restore the initial transparent canvas before each frame, including after
  // opaque frames. Each image retains its own palette and transparency index.
  const control = new Uint8Array([0x21, 0xf9, 4, 0x0c, delay & 255, delay >>> 8, 0, 0]);
  while (bytes[offset] === 0x21) {
    if (bytes[offset + 1] === 0xf9 && bytes[offset + 2] === 4) {
      control[3] |= bytes[offset + 3] & 1;
      control[6] = bytes[offset + 6];
    }
    offset = gifSubBlocksEnd(bytes, offset + 2);
  }
  if (bytes[offset] !== 0x2c || offset + 11 > bytes.length) {
    throw new Error('The GIF encoder returned no frame data.');
  }
  const descriptor = bytes.slice(offset, offset + 10);
  const hasLocalPalette = Boolean(descriptor[9] & 0x80);
  offset += 10;
  const palette = hasLocalPalette ? bytes.subarray(offset, offset + gifPaletteLength(descriptor[9])) : globalPalette;
  if (!hasLocalPalette) descriptor[9] = (descriptor[9] & 0x40) | 0x80 | (screenFlags & 7);
  if (!palette.length) throw new Error('The GIF encoder returned no color palette.');
  if (hasLocalPalette) offset += palette.length;
  const end = gifSubBlocksEnd(bytes, offset + 1);
  return [control, descriptor, palette, bytes.subarray(offset, end)];
}

export function gifAnimation(width: number, height: number, loop: boolean): AnimationMuxer {
  const screen = new Uint8Array(13);
  screen.set(text.encode('GIF89a'));
  const view = new DataView(screen.buffer);
  view.setUint16(6, width, true);
  view.setUint16(8, height, true);
  screen[10] = 0x70; // Eight-bit original color resolution and no global palette.
  const parts: BlobPart[] = [screen];
  if (loop) parts.push(Uint8Array.of(0x21, 0xff, 11, ...text.encode('NETSCAPE2.0'), 3, 1, 0, 0, 0));
  let elapsed = 0;
  let written = 0;
  return {
    async add(frame, duration) {
      elapsed += duration * 100;
      // Compensate for centisecond rounding across the sequence. Some viewers
      // map 0–10 ms GIF delays to 100 ms, so use a minimum of 20 ms.
      const delay = Math.min(0xffff, Math.max(2, Math.round(elapsed) - written));
      written += delay;
      parts.push(new Blob(gifFrame(new Uint8Array(await frame.arrayBuffer()), delay)));
    },
    finish() {
      return new Blob([...parts, Uint8Array.of(0x3b)], { type: 'image/gif' });
    },
  };
}

// https://developers.google.com/speed/webp/docs/riff_container
function riffHeader(type: string, size: number, headerSize = 8) {
  const bytes = new Uint8Array(headerSize);
  bytes.set(text.encode(type));
  new DataView(bytes.buffer).setUint32(4, size, true);
  return bytes;
}

function write24(bytes: Uint8Array, offset: number, value: number) {
  bytes[offset] = value & 255;
  bytes[offset + 1] = value >>> 8 & 255;
  bytes[offset + 2] = value >>> 16;
}

function webpFrame(bytes: Uint8Array<ArrayBuffer>) {
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') {
    throw new Error('The WebP encoder returned an invalid frame.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let alpha = false;
  let image = false;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const type = ascii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const end = offset + 8 + size + size % 2;
    if (end > bytes.length) break;
    if (type === 'ALPH' || type === 'VP8 ' || type === 'VP8L') chunks.push(bytes.subarray(offset, end));
    if (type === 'ALPH' || (type === 'VP8L' && size >= 5 && bytes[offset + 12] & 0x10)) alpha = true;
    if (type === 'VP8 ' || type === 'VP8L') image = true;
    offset = end;
  }
  if (!image) throw new Error('The WebP encoder returned no frame data.');
  return { chunks, alpha };
}

export function webpAnimation(width: number, height: number, loop: boolean): AnimationMuxer {
  const features = riffHeader('VP8X', 10, 18);
  features[8] = 2; // Animation flag.
  write24(features, 12, width - 1);
  write24(features, 15, height - 1);
  const animation = riffHeader('ANIM', 6, 14);
  if (!loop) animation[12] = 1;
  let riffSize = 4 + features.length + animation.length;
  const frames: Blob[] = [];
  let elapsed = 0;
  let written = 0;
  return {
    async add(frame, duration) {
      elapsed += duration * 1_000;
      const delay = Math.min(0xffffff, Math.max(11, Math.round(elapsed) - written));
      written += delay;
      const { chunks, alpha } = webpFrame(new Uint8Array(await frame.arrayBuffer()));
      if (alpha) features[8] |= 0x10;
      const frameSize = 16 + chunks.reduce((size, chunk) => size + chunk.length, 0);
      riffSize += 8 + frameSize;
      if (riffSize > 0xfffffff6) throw new Error('This animation is too large for WebP. Choose a shorter range or a smaller width.');
      const header = riffHeader('ANMF', frameSize, 24);
      write24(header, 14, width - 1);
      write24(header, 17, height - 1);
      write24(header, 20, delay);
      header[23] = 2; // Replace every pixel, including transparent ones.
      frames.push(new Blob([header, ...chunks]));
    },
    finish() {
      const header = riffHeader('RIFF', riffSize, 12);
      header.set(text.encode('WEBP'), 8);
      return new Blob([header, features, animation, ...frames], { type: 'image/webp' });
    },
  };
}
