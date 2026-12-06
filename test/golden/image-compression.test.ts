import { readFile } from 'node:fs/promises';
import { beforeAll, expect, it } from 'vitest';
import { defaultBackground } from '../../lib/tools/image/background-options';
import { defaultCompression } from '../../lib/tools/image/compress-options';
import { decodeImage, encodeImage } from '../../lib/workers/image/codecs';
import { compressImage, compressionReference } from '../../lib/workers/image/pipeline';
import { initializeWasm } from './wasm';

beforeAll(initializeWasm, 30_000);

async function fixture(name: string) {
  return new File([new Uint8Array(await readFile(new URL(`../fixtures/${name}`, import.meta.url)))], name);
}

function meanPixelError(before: ImageData, after: ImageData) {
  expect([after.width, after.height]).toEqual([before.width, before.height]);
  let squaredError = 0;
  for (let i = 0; i < before.data.length; i++) squaredError += (before.data[i] - after.data[i]) ** 2;
  return Math.sqrt(squaredError / before.data.length);
}

it.each([
  ['bg/teapot-clutter.jpg', 'jpeg', 6],
  ['transparent.png', 'png', 0],
  ['bg/teapot-clutter.jpg', 'webp', 5],
] as const)('keeps Balanced output for %s within the size and quality bounds', async (name, format, maxError) => {
  const sample = await fixture(name);
  const { frame } = await decodeImage(sample);
  const encoded = await encodeImage(frame, { format, quality: 100, background: '#ffffff' });
  const original = new File([encoded], `sample.${format}`, { type: encoded.type });
  const result = await compressImage({ id: name, original, commands: [], options: defaultCompression, mobile: false }, () => {});
  expect(result).toMatchObject({ format, targetMissed: false });
  expect(result.blob!.size).toBeGreaterThan(0);
  expect(result.blob!.size).toBeLessThanOrEqual(original.size);
  if (format !== 'png') expect(result.blob!.size).toBeLessThan(original.size);
  const before = (await decodeImage(original)).frame;
  const after = (await decodeImage(result.blob!)).frame;
  expect(meanPixelError(before, after)).toBeLessThanOrEqual(maxError);
});

it('preserves PNG alpha in Smallest mode', async () => {
  const original = await fixture('transparent.png');
  const result = await compressImage({ id: 'alpha', original, commands: [],
    options: { ...defaultCompression, preset: 'smallest' }, mobile: false }, () => {});
  const before = (await decodeImage(original)).frame;
  const after = (await decodeImage(result.blob!)).frame;
  expect(before.data.some((channel, index) => index % 4 === 3 && channel < 255)).toBe(true);
  expect(after.data.filter((_, index) => index % 4 === 3)).toEqual(before.data.filter((_, index) => index % 4 === 3));
});

it('keeps full 24 MP dimensions on desktop', async () => {
  const original = await fixture('large-6000x4000.jpg');
  const result = await compressImage({ id: 'large', original, commands: [], options: defaultCompression, mobile: false }, () => {});
  expect(result).toMatchObject({ width: 6000, height: 4000 });
  expect(result.blob!.size).toBeLessThanOrEqual(original.size);
}, 30_000);

it.each(['crop', 'maximum width'] as const)('honors %s when the requested encoding exceeds the original size', async constraint => {
  const original = await fixture('reference.webp');
  const { frame } = await decodeImage(original);
  const width = Math.floor(frame.width / 2);
  const commands = constraint === 'crop' ? [{ toolId: 'crop', options: {
    orientation: 1, bounds: { left: 0, top: 0, right: 0.5, bottom: 1 },
  } }] : [];
  const result = await compressImage({ id: constraint, original, commands, mobile: false, options: {
    ...defaultCompression, format: 'avif', limitDimensions: constraint === 'maximum width', width: String(width),
  } }, () => {});
  expect(result).toMatchObject({ width, format: 'avif', alreadyOptimized: false });
  expect(result.blob?.size).toBeGreaterThan(original.size);
  expect(result.blob.size).toBeLessThanOrEqual(result.baseline!.bytes);
});

it('compares a background-removed JPEG with the edited PNG and downloads it', async () => {
  const original = await fixture('bg/teapot-clutter.jpg');
  const commands = [{ toolId: 'remove-background', options: {
    ...defaultBackground, mask: { id: 'split', width: 2, height: 1, tier: 'Lite', provider: 'wasm',
      alpha: new Blob([Uint8Array.of(0, 255)]) },
  } }];
  const request = { id: 'alpha-edit', original, commands };
  const { frame } = await decodeImage(original);
  const baseline = await compressionReference({ ...request, size: frame }, () => {});
  const result = await compressImage({ ...request, mobile: false, options: defaultCompression }, () => {});
  expect(result).toMatchObject({ format: 'png', baseline: { bytes: baseline.size, edited: true }, alreadyOptimized: false });
  expect(result.blob.size).toBeGreaterThan(original.size);
  expect(result.blob.size).toBeLessThan(baseline.size);
  const { frame: output } = await decodeImage(result.blob);
  expect(output.data[3]).toBe(0);
  expect(output.data.at(-1)).toBe(255);
});

it('uses an encoded baseline when Max dimensions are larger than the input', async () => {
  const original = await fixture('reference.webp');
  const { frame } = await decodeImage(original);
  const baseline = await encodeImage(frame, { format: 'webp', quality: 96, background: '#ffffff' });
  const result = await compressImage({ id: 'large-max', original, commands: [], mobile: false, options: {
    ...defaultCompression, limitDimensions: true,
    width: String(frame.width + 100), height: String(frame.height + 100),
  } }, () => {});
  expect(result).toMatchObject({ format: 'webp', width: frame.width, height: frame.height,
    baseline: { bytes: baseline.size, edited: false }, alreadyOptimized: false });
  expect(result.blob.size).toBeGreaterThan(original.size);
});

it('returns the smallest edited output when the target is below the upload size', async () => {
  const original = await fixture('reference.webp');
  const result = await compressImage({ id: 'missed-target', original, commands: [], mobile: false, options: {
    ...defaultCompression, format: 'avif', mode: 'target', target: '0.001',
  } }, () => {});
  expect(result).toMatchObject({ format: 'avif', targetMissed: true, alreadyOptimized: false });
  const { frame } = await decodeImage(original);
  const minimum = await encodeImage(frame, { format: 'avif', quality: 30, background: '#ffffff' });
  expect(result.blob?.size).toBe(minimum.size);
  expect(minimum.size).toBeGreaterThan(original.size);
});

it.each([false, true])('handles embedded JPEG metadata with retention set to %s', async keepMetadata => {
  const sample = await fixture('bg/teapot-clutter.jpg');
  const { frame } = await decodeImage(sample);
  const jpg = await encodeImage(frame, { format: 'jpeg', quality: 100, background: '#ffffff' });
  const comment = Uint8Array.of(0xff, 0xfe, 0, 6, 70, 75, 51, 51);
  const original = new File([jpg.slice(0, 2), comment, jpg.slice(2)], 'comment.jpg', { type: 'image/jpeg' });
  const result = await compressImage({ id: 'metadata', original, commands: [], mobile: false,
    options: { ...defaultCompression, keepMetadata },
  }, () => {});
  expect(result.blob?.size).toBeLessThan(original.size);
  expect((await result.blob!.text()).includes('FK33')).toBe(keepMetadata);
});
