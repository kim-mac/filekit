import { expect, it } from 'vitest';
import { chooseCompression, searchImageQuality } from '../../lib/workers/image/compression-search';
import { paletteLooksClose } from '../../lib/workers/image/compress';

it('finds the highest tested quality at or under the target', async () => {
  const result = await searchImageQuality(713, 30, 96, async quality => ({ size: quality * 10, quality }));
  expect(result).toMatchObject({ size: 710, quality: 71 });
});

it('returns the smallest candidate when the target is impossible', async () => {
  const result = await searchImageQuality(299, 30, 96, async quality => ({ size: quality * 10, quality }));
  expect(result).toMatchObject({ size: 300, quality: 30 });
});

it('keeps a losslessly stripped original when the encoded candidate is no smaller', () => {
  const original = { size: 90 };
  expect(chooseCompression({ size: 101 }, original, 100)).toBe(original);
  expect(chooseCompression({ size: 90 }, original, 100)).toBe(original);
});

it('rejects oversized candidates even when no reusable original is available', () => {
  expect(chooseCompression({ size: 101 }, undefined, 100)).toBeUndefined();
});

it('rejects palette candidates that change alpha even when RGB is identical', () => {
  const pixel = (alpha: number) => ({ width: 1, height: 1, data: Uint8ClampedArray.of(18, 30, 48, alpha) }) as ImageData;
  expect(paletteLooksClose(pixel(127), pixel(127))).toBe(true);
  expect(paletteLooksClose(pixel(127), pixel(128))).toBe(false);
});
