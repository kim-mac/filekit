import { expect, it } from 'vitest';
import { readFramePixels } from '../../lib/workers/video/pixels';

it('reads padded I420 planes on browsers that cannot convert a decoded frame to RGBA', async () => {
  const bytes = new Uint8Array([
    81, 81, 16, 235, 0, 0,
    81, 81, 16, 235, 0, 0,
    90, 128, 0, 240, 128, 0,
  ]);
  const frame = {
    format: 'I420' as const,
    colorSpace: { matrix: 'smpte170m' as const, fullRange: false },
    allocationSize: () => bytes.length,
    async copyTo(destination: AllowSharedBufferSource, options?: VideoFrameCopyToOptions) {
      if (options?.format === 'RGBA') throw new TypeError('Unable to copy data');
      (destination as Uint8Array).set(bytes);
      return [{ offset: 0, stride: 6 }, { offset: 12, stride: 3 }, { offset: 15, stride: 3 }];
    },
  };
  const memory: number[] = [];
  const pixels = await readFramePixels(frame, { x: 0, y: 0, width: 4, height: 2 }, bytes => memory.push(bytes));
  expect([...pixels.subarray(0, 4)]).toEqual([254, 0, 0, 255]);
  expect([...pixels.subarray(8, 16)]).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
  expect(pixels.subarray(16)).toEqual(pixels.subarray(0, 16));
  expect(Math.max(...memory)).toBe(50);
});

it('converts two-plane, full-range NV12 using the source strides', async () => {
  const frame = {
    format: 'NV12' as const,
    colorSpace: { matrix: 'bt709' as const, fullRange: true },
    allocationSize: () => 10,
    async copyTo(destination: AllowSharedBufferSource, options?: VideoFrameCopyToOptions) {
      if (options?.format === 'RGBA') throw new TypeError('Unable to copy data');
      (destination as Uint8Array).set([10, 20, 0, 0, 30, 40, 0, 0, 128, 128]);
      return [{ offset: 0, stride: 4 }, { offset: 8, stride: 2 }];
    },
  };
  const pixels = await readFramePixels(frame, { x: 0, y: 0, width: 2, height: 2 }, () => {});
  expect([...pixels]).toEqual([10, 10, 10, 255, 20, 20, 20, 255, 30, 30, 30, 255, 40, 40, 40, 255]);
});
