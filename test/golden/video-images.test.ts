import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { beforeAll, expect, it } from 'vitest';
import { initializeExtendedCodecs } from '../../lib/workers/image/extended-codecs';
import { exportVideoImages, type VideoImageReader } from '../../lib/workers/video/image-exports';
import { initializeWasm, readWasm } from './wasm';

function reader(samples: number[], transparent = false): VideoImageReader {
  return {
    width: 16,
    height: 8,
    duration: 1.25,
    async *framesAt(times, width) {
      for (const time of times) {
        samples.push(time);
        const frame = new ImageData(width, width / 2);
        for (let i = 0; i < frame.data.length; i += 4) {
          frame.data.set(time < 0.5 ? [240, 15, 25, 255] : [20, 20, 240, 255], i);
        }
        if (transparent && time >= 0.5) frame.data[3] = 0;
        yield frame;
      }
    },
  };
}

const silent = () => {};

beforeAll(async () => {
  await initializeWasm();
  await initializeExtendedCodecs(await readWasm('@imagemagick/magick-wasm/magick.wasm'));
}, 30_000);

it.each(['gif', 'webp'] as const)('exports independently decodable %s frames with the requested timing', async (format) => {
  const samples: number[] = [];
  const progress: number[] = [];
  const { blob, name } = await exportVideoImages(reader(samples), {
    kind: 'animation', format, start: 0.25, end: 1.15, fps: 4, width: 8, loop: true,
  }, 'clip', (fraction) => progress.push(fraction));

  expect(samples).toEqual([0.25, 0.5, 0.75, 1]);
  expect(progress.at(-1)).toBe(1);
  expect(name).toBe(`clip.${format}`);
  expect(blob.type).toBe(`image/${format}`);
  const image = sharp(Buffer.from(await blob.arrayBuffer()), { animated: true });
  const metadata = await image.metadata();
  expect(metadata).toMatchObject({ width: 8, pageHeight: 4, pages: 4, loop: 0, delay: [250, 250, 250, 150] });
  const raw = await image.removeAlpha().raw().toBuffer();
  expect(raw[0]).toBeGreaterThan(210);
  expect(raw[8 * 4 * 3 + 2]).toBeGreaterThan(210);
});

it.each(['gif', 'webp'] as const)('can export %s for a single play', async (format) => {
  const { blob } = await exportVideoImages(reader([]), {
    kind: 'animation', format, start: 0, end: 1, fps: 2, width: 8, loop: false,
  }, 'clip', silent);
  const bytes = Buffer.from(await blob.arrayBuffer());
  const { loop } = await sharp(bytes, { animated: true }).metadata();
  if (format === 'gif') expect(bytes.includes('NETSCAPE2.0')).toBe(false);
  expect(loop).toBe(1);
});

it.each(['gif', 'webp'] as const)('preserves transparent pixels across %s frames', async (format) => {
  const { blob } = await exportVideoImages(reader([], true), {
    kind: 'animation', format, start: 0, end: 1, fps: 2, width: 8, loop: true,
  }, 'clip', silent);
  const image = sharp(Buffer.from(await blob.arrayBuffer()), { animated: true });
  const raw = await image.ensureAlpha().raw().toBuffer();
  expect(raw[3]).toBe(255);
  expect(raw[8 * 4 * 4 + 3]).toBe(0);
  expect(raw[8 * 4 * 4 + 7]).toBe(255);
});

it('exports a current JPG at full resolution and packages interval PNGs in timeline order', async () => {
  const samples: number[] = [];
  const source = reader(samples);
  const current = await exportVideoImages(source, {
    kind: 'frames', format: 'jpg', mode: 'current', time: 0.75, interval: 0.5,
  }, 'clip', silent);
  expect(samples).toEqual([0.75]);
  expect(current.name).toBe('clip-frame.jpg');
  const jpg = sharp(Buffer.from(await current.blob.arrayBuffer()));
  expect(await jpg.metadata()).toMatchObject({ format: 'jpeg', width: 16, height: 8 });
  expect((await jpg.raw().toBuffer())[2]).toBeGreaterThan(210);

  samples.length = 0;
  const batch = await exportVideoImages(source, {
    kind: 'frames', format: 'png', mode: 'interval', time: 0.75, interval: 0.5,
  }, 'clip', silent);
  expect(samples).toEqual([0, 0.5, 1]);
  expect(batch.name).toBe('clip-frames.zip');
  expect(batch.blob.type).toBe('application/zip');
  const files = unzipSync(new Uint8Array(await batch.blob.arrayBuffer()));
  expect(Object.keys(files)).toEqual(['clip-frame-0001.png', 'clip-frame-0002.png', 'clip-frame-0003.png']);
  const first = sharp(files['clip-frame-0001.png']);
  expect(await first.metadata()).toMatchObject({ format: 'png', width: 16, height: 8 });
  expect((await first.raw().toBuffer())[0]).toBe(240);
});
