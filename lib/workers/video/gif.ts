import { VideoSample } from 'mediabunny';
import type { VideoSegment } from '../../video/model';
import type { VideoInfo } from '../../video/types';
import { flatten } from '../image/pixels';
import { gifPaletteLength, gifSubBlocksEnd } from './animation-mux';
import type { FrameMemory } from './frames';
import { readFramePixels } from './pixels';

const tooLarge = 'This GIF is too large. Choose a shorter or smaller GIF with at most 16 million pixels per frame, 48 million pixels total and 4,000 frames.';
const invalid = 'This GIF is incomplete or damaged. Try another GIF.';

// Preflight before either decoder allocates pixels. The WASM fallback retains
// every composited RGBA frame, so cap that allocation at 192 MB.
export function gifTimeline(bytes: Uint8Array) {
  const word = (i: number) => bytes[i] | bytes[i + 1] << 8;
  const palette = (flags: number) => flags & 128 ? gifPaletteLength(flags) : 0;
  const width = word(6), height = word(8);
  if (!width || !height || !/^GIF8[79]a$/.test(String.fromCharCode(...bytes.subarray(0, 6)))) throw Error(invalid);
  let offset = 13 + palette(bytes[10]);
  const delays: number[] = [];
  let delay = 0;
  while (offset < bytes.length && bytes[offset] !== 0x3b) {
    if (bytes[offset] === 0x21) {
      if (bytes[offset + 1] === 0xf9) {
        if (bytes[offset + 2] !== 4 || bytes[offset + 7] !== 0) throw Error(invalid);
        delay = word(offset + 4);
      }
      offset = gifSubBlocksEnd(bytes, offset + 2);
      continue;
    }
    if (bytes[offset] !== 0x2c || !word(offset + 5) || !word(offset + 7) ||
      word(offset + 1) + word(offset + 5) > width || word(offset + 3) + word(offset + 7) > height) throw Error(invalid);
    delays.push(delay <= 1 ? 10 : delay);
    if (delays.length > 4000 || width * height * delays.length > 48_000_000 || width * height > 16_000_000) throw Error(tooLarge);
    delay = 0;
    offset = gifSubBlocksEnd(bytes, offset + 11 + palette(bytes[offset + 9]));
  }
  if (!delays.length || bytes[offset] !== 0x3b) throw Error(invalid);
  return { width, height, delays, duration: delays.reduce((a, b) => a + b, 0) / 100 };
}

async function readGif(file: File) {
  if (file.size > 64 * 1024 * 1024) throw Error('Choose a GIF smaller than 64 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { bytes, ...gifTimeline(bytes) };
}

export async function inspectGif(file: File): Promise<VideoInfo> {
  const { width, height, duration, delays } = await readGif(file);
  globalThis.postMessage({ gif: 'inspect', decoder: typeof ImageDecoder, supportsGif: typeof ImageDecoder !== 'undefined' && await ImageDecoder.isTypeSupported('image/gif'), encoder: typeof VideoEncoder });
  if (typeof VideoEncoder === 'undefined') throw Error('This browser cannot encode GIFs as video. Try a current desktop browser with WebCodecs.');
  return {
    container: 'GIF', codec: 'gif', format: 'mp4', width, height, duration, rotation: 0,
    fps: delays.length / duration, variableFrameRate: new Set(delays).size > 1,
    bitrate: file.size * 8 / duration, size: file.size, metadata: {}, gps: false, decodable: true,
  };
}

// Both decoders apply disposal and transparency before returning full frames.
// Flatten only the composited result, never an intermediate GIF rectangle.
export async function* gifFrames(file: File, memory: FrameMemory) {
  const { bytes, width, height, delays } = await readGif(file);
  globalThis.postMessage({ gif: 'frames', decoder: typeof ImageDecoder });
  let decoder: ImageDecoder | undefined;
  let index = 0;
  let ticks = 0;
  function timed(image: ImageData) {
    const timestamp = ticks / 100;
    const delay = delays[index++];
    ticks += delay;
    return { image: flatten(image, '#ffffff'), timestamp, duration: delay / 100 };
  }
  try {
    if (typeof ImageDecoder !== 'undefined' && await ImageDecoder.isTypeSupported('image/gif')) {
      decoder = new ImageDecoder({ data: bytes, type: 'image/gif', preferAnimation: true });
      while (index < delays.length) {
        const { image } = await decoder.decode({ frameIndex: index });
        let pixels;
        try {
          pixels = await readFramePixels(image, { x: 0, y: 0, width, height }, memory);
        } finally {
          image.close();
        }
        memory(pixels.byteLength);
        yield timed(new ImageData(pixels, width, height));
      }
    }
  } catch {
    // Some engines expose the API but cannot decode or read back GIF frames.
  } finally {
    decoder?.close();
  }
  if (index === delays.length) return;
  globalThis.postMessage({ gif: 'fallback' });
  const { decodeAnimated } = await import('@discourse/gif/decode.js');
  const frames = await decodeAnimated(bytes.buffer).catch(() => { throw Error(invalid); });
  try {
    globalThis.postMessage({ gif: 'decoded', count: frames.length });
    if (frames.length !== delays.length) throw Error(invalid);
    memory(width * height * 4 * frames.length);
    while (index < frames.length) yield timed(frames[index].imageData);
  } finally {
    for (const frame of frames) frame.free();
  }
}

export async function* gifSamples(segment: VideoSegment, memory: FrameMemory) {
  for await (const { image, timestamp, duration } of gifFrames(segment.file, memory)) {
    if (timestamp >= segment.end) break;
    if (timestamp + duration <= segment.start) continue;
    globalThis.postMessage({ gif: 'sample', timestamp });
    yield new VideoSample(image.data, {
      codedWidth: image.width, codedHeight: image.height, timestamp, duration, format: 'RGBA',
      colorSpace: { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'rgb', fullRange: true },
    });
  }
}
